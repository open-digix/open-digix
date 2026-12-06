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

import { Inject, Injectable } from '@nestjs/common';
import type { Pool, QueryResultRow } from 'pg';
import { DATABASE_POOL } from '../database/database.module';

export type BuilderAiSourceStatus = 'active' | 'revoked';
export type BuilderAiFileScanStatus =
  'pending' | 'clean' | 'rejected' | 'failed';

export interface BuilderAiSourceRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly applicationId: string;
  readonly fileId: string;
  readonly originalName: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly checksumSha256: string;
  readonly scanStatus: BuilderAiFileScanStatus;
  readonly status: BuilderAiSourceStatus;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

interface BuilderAiSourceRow extends QueryResultRow {
  id: string;
  tenant_id: string;
  application_id: string;
  file_id: string;
  original_name: string;
  content_type: string;
  size_bytes: string;
  checksum_sha256: string;
  scan_status: BuilderAiFileScanStatus;
  status: BuilderAiSourceStatus;
  created_at: Date;
  updated_at: Date;
}

@Injectable()
export class BuilderAiSourceRepository {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  async list(
    tenantId: string,
    applicationId: string,
  ): Promise<BuilderAiSourceRecord[]> {
    const result = await this.pool.query<BuilderAiSourceRow>(
      `SELECT s.id, s.tenant_id, s.application_id, s.file_id,
              f.original_name, f.content_type, f.size_bytes::text AS size_bytes,
              f.checksum_sha256, f.scan_status, s.status,
              s.created_at, s.updated_at
       FROM builder_ai_sources s
       JOIN stored_files f
         ON f.tenant_id = s.tenant_id AND f.id = s.file_id
       WHERE s.tenant_id = $1 AND s.application_id = $2
       ORDER BY s.created_at DESC, s.id DESC`,
      [tenantId, applicationId],
    );
    return result.rows.map(mapRow);
  }

  async add(
    tenantId: string,
    applicationId: string,
    fileId: string,
    selectedByMembershipId: string,
  ): Promise<BuilderAiSourceRecord | null> {
    const result = await this.pool.query<BuilderAiSourceRow>(
      `INSERT INTO builder_ai_sources (
         tenant_id, application_id, file_id, selected_by_membership_id
       )
       SELECT $1, $2, f.id, $4
       FROM stored_files f
       WHERE f.tenant_id = $1 AND f.id = $3
         AND f.application_id = $2 AND f.record_id IS NULL
       ON CONFLICT (tenant_id, application_id, file_id)
       DO UPDATE SET status = 'active',
                     selected_by_membership_id = EXCLUDED.selected_by_membership_id,
                     updated_at = now()
       RETURNING id, tenant_id, application_id, file_id,
                 (SELECT original_name FROM stored_files WHERE tenant_id = $1 AND id = file_id) AS original_name,
                 (SELECT content_type FROM stored_files WHERE tenant_id = $1 AND id = file_id) AS content_type,
                 (SELECT size_bytes::text FROM stored_files WHERE tenant_id = $1 AND id = file_id) AS size_bytes,
                 (SELECT checksum_sha256 FROM stored_files WHERE tenant_id = $1 AND id = file_id) AS checksum_sha256,
                 (SELECT scan_status FROM stored_files WHERE tenant_id = $1 AND id = file_id) AS scan_status,
                 status, created_at, updated_at`,
      [tenantId, applicationId, fileId, selectedByMembershipId],
    );
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  }

  async revoke(
    tenantId: string,
    applicationId: string,
    sourceId: string,
  ): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE builder_ai_sources
       SET status = 'revoked', updated_at = now()
       WHERE tenant_id = $1 AND application_id = $2 AND id = $3
         AND status <> 'revoked'`,
      [tenantId, applicationId, sourceId],
    );
    return result.rowCount === 1;
  }

  async listReadable(
    tenantId: string,
    applicationId: string,
  ): Promise<Array<BuilderAiSourceRecord & { storageKey: string }>> {
    const result = await this.pool.query<
      BuilderAiSourceRow & { storage_key: string }
    >(
      `SELECT s.id, s.tenant_id, s.application_id, s.file_id,
              f.original_name, f.content_type, f.size_bytes::text AS size_bytes,
              f.checksum_sha256, f.scan_status, s.status,
              s.created_at, s.updated_at, f.storage_key
       FROM builder_ai_sources s
       JOIN stored_files f
         ON f.tenant_id = s.tenant_id AND f.id = s.file_id
       WHERE s.tenant_id = $1 AND s.application_id = $2
         AND s.status = 'active' AND f.scan_status = 'clean'
         AND f.content_type = 'text/plain'
       ORDER BY s.created_at ASC, s.id ASC`,
      [tenantId, applicationId],
    );
    return result.rows.map((row) => ({
      ...mapRow(row),
      storageKey: row.storage_key,
    }));
  }
}

function mapRow(row: BuilderAiSourceRow): BuilderAiSourceRecord {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    applicationId: row.application_id,
    fileId: row.file_id,
    originalName: row.original_name,
    contentType: row.content_type,
    sizeBytes: Number(row.size_bytes),
    checksumSha256: row.checksum_sha256,
    scanStatus: row.scan_status,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
