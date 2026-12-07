/*
 * Copyright 2026 DigiX Lab
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Pool } from 'pg';
import { DATABASE_POOL } from '../database/database.module';
import { StoredFileService } from '../storage/stored-file.service';
import { EmployeesRepository } from './employees.repository';
import { EmployeesService } from './employees.service';
import {
  parseEmployeeImport,
  type ImportPreviewRow,
} from './employee-import.parser';

interface ImportRecord {
  id: string;
  file_id: string;
  status: 'preview' | 'processing' | 'completed';
  mapping: Record<string, string>;
  rows: ImportPreviewRow[];
  result: { created: number; skipped: number; errors: number } | null;
  created_at: Date;
  expires_at: Date;
  processing_token?: string;
}

@Injectable()
export class EmployeeImportService {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: Pool,
    private readonly files: StoredFileService,
    private readonly employees: EmployeesService,
    private readonly repository: EmployeesRepository,
  ) {}

  async list(tenantId: string, appId: string) {
    const result = await this.pool.query<{
      id: string;
      status: string;
      created_at: Date;
    }>(
      `SELECT id, status, created_at FROM employee_imports
       WHERE tenant_id = $1 AND application_id = $2 AND expires_at > now()
       ORDER BY created_at DESC LIMIT 10`,
      [tenantId, appId],
    );
    return {
      items: result.rows.map((row) => ({
        id: row.id,
        status: row.status,
        createdAt: row.created_at,
      })),
    };
  }

  async upload(input: {
    tenantId: string;
    appId: string;
    actorId: string;
    file: { originalname: string; mimetype: string; buffer: Buffer };
    conversationId?: string;
  }) {
    const { tenantId, appId, actorId, file } = input;
    const feature = await this.repository.getPublishedFeatureStatus(
      tenantId,
      appId,
      'hr.employees',
    );
    if (feature !== 'enabled')
      throw new ConflictException({
        error: {
          code:
            feature === 'missing'
              ? 'APP_VERSION_NOT_PUBLISHED'
              : 'FEATURE_NOT_ENABLED',
          message: 'Ứng dụng chưa bật tính năng nhân sự.',
        },
      });
    if (!/\.(csv|xlsx)$/i.test(file.originalname))
      throw new BadRequestException({
        error: {
          code: 'EMPLOYEE_IMPORT_INVALID_FILE',
          message: 'Chỉ hỗ trợ tệp CSV hoặc XLSX.',
        },
      });
    const parsed = await parseEmployeeImport(file.buffer, file.originalname);
    const codes = new Set<string>();
    const existing = await this.pool.query<{ employee_code: string }>(
      'SELECT employee_code FROM employee_records WHERE tenant_id = $1 AND application_id = $2 AND employee_code = ANY($3::text[])',
      [
        tenantId,
        appId,
        parsed.rows.flatMap((row) =>
          row.normalized ? [row.normalized.employeeCode] : [],
        ),
      ],
    );
    const existingCodes = new Set(
      existing.rows.map((row) => row.employee_code.toLowerCase()),
    );
    for (const row of parsed.rows) {
      if (!row.normalized) continue;
      const code = row.normalized.employeeCode.toLowerCase();
      if (codes.has(code) || existingCodes.has(code)) {
        row.status = 'duplicate';
        row.issues.push('Mã nhân viên đã tồn tại trong tệp hoặc ứng dụng này.');
      }
      codes.add(code);
    }
    if (input.conversationId) {
      const conversation = await this.pool.query(
        `SELECT 1 FROM ai_conversations WHERE tenant_id = $1 AND application_id = $2
         AND membership_id = $3 AND id = $4`,
        [tenantId, appId, actorId, input.conversationId],
      );
      if (!conversation.rowCount)
        throw new NotFoundException({
          error: {
            code: 'AI_CONVERSATION_NOT_FOUND',
            message: 'Không tìm thấy cuộc trò chuyện.',
          },
        });
    }
    const stored = await this.files.uploadPending({
      tenantId,
      applicationId: appId,
      originalName: file.originalname,
      contentType: /\.csv$/i.test(file.originalname)
        ? 'text/plain'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      body: file.buffer,
      createdByMembershipId: actorId,
    });
    if (stored.scanStatus !== 'clean')
      throw new BadRequestException({
        error: {
          code: 'EMPLOYEE_IMPORT_FILE_NOT_CLEAN',
          message: 'Tệp chưa qua kiểm tra an toàn. Vui lòng thử lại sau.',
        },
      });
    const insertSql = `INSERT INTO employee_imports (tenant_id, application_id, file_id, created_by_membership_id, file_hash, mapping, rows)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb)
       RETURNING id, file_id, status, mapping, rows, result, created_at, expires_at`;
    const insertParams = [
      tenantId,
      appId,
      stored.id,
      actorId,
      stored.checksumSha256,
      JSON.stringify(parsed.mapping),
      JSON.stringify(parsed.rows),
    ];
    if (!input.conversationId) {
      const saved = await this.pool.query<ImportRecord>(
        insertSql,
        insertParams,
      );
      return this.response(saved.rows[0]);
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const conversation = await client.query(
        `SELECT id FROM ai_conversations WHERE tenant_id = $1 AND application_id = $2
         AND membership_id = $3 AND id = $4 FOR UPDATE`,
        [tenantId, appId, actorId, input.conversationId],
      );
      if (!conversation.rowCount)
        throw new NotFoundException({
          error: {
            code: 'AI_CONVERSATION_NOT_FOUND',
            message: 'Không tìm thấy cuộc trò chuyện.',
          },
        });
      const saved = await client.query<ImportRecord>(insertSql, insertParams);
      const preview = this.response(saved.rows[0]);
      const userContent = `Tệp nhân sự: ${file.originalname}`;
      const assistantContent = `Đã đối soát ${preview.rows.length} dòng: ${preview.summary.valid} hợp lệ, ${preview.summary.duplicate} trùng, ${preview.summary.error} lỗi.`;
      await client.query(
        `INSERT INTO ai_conversation_messages
         (tenant_id, application_id, conversation_id, membership_id, role, status, content, response, created_at)
         VALUES ($1, $2, $3, $4, 'user', NULL, $5, NULL, now()),
                ($1, $2, $3, $4, 'assistant', 'answered', $6, $7::jsonb, now() + interval '1 microsecond')`,
        [
          tenantId,
          appId,
          input.conversationId,
          actorId,
          userContent,
          assistantContent,
          JSON.stringify({
            status: 'employee_import',
            importId: preview.id,
            fileName: file.originalname,
            summary: preview.summary,
          }),
        ],
      );
      await client.query(
        `UPDATE ai_conversations SET updated_at = now()
         WHERE tenant_id = $1 AND application_id = $2 AND membership_id = $3 AND id = $4`,
        [tenantId, appId, actorId, input.conversationId],
      );
      await client.query('COMMIT');
      return preview;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async get(tenantId: string, appId: string, importId: string) {
    const result = await this.pool.query<ImportRecord>(
      'SELECT id, file_id, status, mapping, rows, result, created_at, expires_at FROM employee_imports WHERE tenant_id = $1 AND application_id = $2 AND id = $3',
      [tenantId, appId, importId],
    );
    if (!result.rows[0])
      throw new NotFoundException({
        error: {
          code: 'EMPLOYEE_IMPORT_NOT_FOUND',
          message: 'Không tìm thấy bản đối soát.',
        },
      });
    return this.response(result.rows[0]);
  }

  async confirm(
    tenantId: string,
    appId: string,
    actorId: string,
    importId: string,
  ) {
    const claim = await this.pool.query<ImportRecord>(
      `UPDATE employee_imports SET status = 'processing', processing_started_at = now(), processing_token = gen_random_uuid()
       WHERE tenant_id = $1 AND application_id = $2 AND id = $3
         AND (status = 'preview' OR (status = 'processing' AND processing_started_at < now() - interval '5 minutes'))
         AND expires_at > now()
       RETURNING id, file_id, status, mapping, rows, result, created_at, expires_at, processing_token`,
      [tenantId, appId, importId],
    );
    if (!claim.rows[0]) {
      const current = await this.get(tenantId, appId, importId);
      if (current.status === 'completed') return current;
      throw new ConflictException({
        error: {
          code: 'EMPLOYEE_IMPORT_NOT_READY',
          message: 'Bản đối soát đang xử lý hoặc đã hết hạn.',
        },
      });
    }
    const rows = claim.rows[0].rows;
    let created = 0;
    let skipped = 0;
    let errors = 0;
    for (const row of rows) {
      if (row.status !== 'valid' || !row.normalized) {
        skipped++;
        continue;
      }
      try {
        await this.employees.create({
          tenantId,
          applicationId: appId,
          actorMembershipId: actorId,
          idempotencyKey: `employee-import-${importId}-${row.rowNumber}`,
          body: row.normalized,
        });
        created++;
      } catch (error) {
        const code =
          error instanceof ConflictException
            ? (error.getResponse() as { error?: { code?: string } }).error?.code
            : undefined;
        row.status = code === 'EMPLOYEE_CODE_TAKEN' ? 'duplicate' : 'error';
        row.issues.push(
          code === 'EMPLOYEE_CODE_TAKEN'
            ? 'Mã nhân viên đã tồn tại trong ứng dụng này.'
            : 'Không thể tạo nhân viên từ dòng này.',
        );
        errors++;
      }
    }
    const result = { created, skipped, errors };
    const saved = await this.pool.query<ImportRecord>(
      `UPDATE employee_imports SET status = 'completed', rows = $4::jsonb, result = $5::jsonb, confirmed_at = now()
       WHERE tenant_id = $1 AND application_id = $2 AND id = $3 AND processing_token = $6
       RETURNING id, file_id, status, mapping, rows, result, created_at, expires_at`,
      [
        tenantId,
        appId,
        importId,
        JSON.stringify(rows),
        JSON.stringify(result),
        claim.rows[0].processing_token,
      ],
    );
    return saved.rows[0]
      ? this.response(saved.rows[0])
      : this.get(tenantId, appId, importId);
  }

  private response(row: ImportRecord) {
    return {
      id: row.id,
      fileId: row.file_id,
      status: row.status,
      mapping: row.mapping,
      rows: row.rows,
      result: row.result,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      summary: {
        valid: row.rows.filter((item) => item.status === 'valid').length,
        duplicate: row.rows.filter((item) => item.status === 'duplicate')
          .length,
        error: row.rows.filter((item) => item.status === 'error').length,
      },
    };
  }
}
