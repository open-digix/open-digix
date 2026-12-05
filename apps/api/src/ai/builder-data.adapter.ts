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

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Pool, QueryResultRow } from 'pg';
import type { AppAuthorizationService } from '../identity/app-authorization.service';
import type { AiScope } from './ai.types';

export const BUILDER_RUNTIME_DATA_PERMISSION = 'ai.runtime_data.read';
export const BUILDER_RUNTIME_DATA_DOMAIN = 'builder_records' as const;

export interface BuilderDataEvidence {
  readonly id: string;
  readonly sourceId: string;
  readonly sourceVersion: number;
  readonly content: string;
  readonly score: number;
  readonly title: string;
  readonly domain: typeof BUILDER_RUNTIME_DATA_DOMAIN;
  readonly requiredPermissions: readonly string[];
}

interface BuilderRecordRow extends QueryResultRow {
  record_id: string;
  application_version_id: string;
  status: string;
  data: unknown;
  created_at: Date;
  updated_at: Date;
}

interface PublishedVersion {
  readonly version: number;
}

const MAX_ROWS = 25;
const MAX_RECORD_CHARS = 800;
const MAX_CONTENT_CHARS = 5000;
const SENSITIVE_KEY =
  /(password|secret|token|api[_-]?key|authorization|cookie|prompt|answer)/i;

const BUILDER_DATA_HINT =
  /(dữ liệu|du lieu|bản ghi|ban ghi|hồ sơ|ho so|giao dịch|giao dich|danh sách|danh sach|liệt kê|liet ke|record|records|data)/i;

/** Reads Builder-owned business records without discovering arbitrary tables. */
export class BuilderDataAdapter {
  constructor(
    private readonly pool: Pool,
    private readonly authorization: AppAuthorizationService,
  ) {}

  async resolve(
    scope: AiScope,
    published: PublishedVersion,
    question: string,
  ): Promise<readonly BuilderDataEvidence[]> {
    if (!isBuilderDataQuestion(question)) return [];
    if (!(await this.canReadPermission(scope))) return [];

    const result = await this.pool.query<BuilderRecordRow>(
      `
        SELECT r.id::text AS record_id,
               r.application_version_id::text AS application_version_id,
               r.status,
               r.data,
               r.created_at,
               r.updated_at
        FROM business_records r
        INNER JOIN application_versions av
          ON av.tenant_id = r.tenant_id
         AND av.application_id = r.application_id
         AND av.id = r.application_version_id
        WHERE r.tenant_id = $1
          AND r.application_id = $2
          AND av.status IN ('published', 'retired')
        ORDER BY r.updated_at DESC, r.id DESC
        LIMIT ${MAX_ROWS}
      `,
      [scope.tenantId, scope.applicationId],
    );

    if (!result.rows.length) return [];

    return [
      {
        id: `runtime-builder-records-${scope.applicationVersionId}`,
        sourceId: scope.applicationVersionId,
        sourceVersion: published.version,
        content: renderRecords(result.rows),
        score: 0.72,
        title: 'Dữ liệu tùy biến của ứng dụng',
        domain: BUILDER_RUNTIME_DATA_DOMAIN,
        requiredPermissions: [BUILDER_RUNTIME_DATA_PERMISSION],
      },
    ];
  }

  async canRead(
    scope: AiScope,
    evidence: Pick<BuilderDataEvidence, 'sourceVersion'>,
    published: PublishedVersion | null,
  ): Promise<boolean> {
    return (
      published !== null &&
      published.version === evidence.sourceVersion &&
      (await this.canReadPermission(scope))
    );
  }

  private async canReadPermission(scope: AiScope): Promise<boolean> {
    try {
      await this.authorization.requirePermission(
        {
          tenantId: scope.tenantId,
          applicationId: scope.applicationId,
          membershipId: scope.membershipId,
        },
        BUILDER_RUNTIME_DATA_PERMISSION,
      );
      return true;
    } catch (error) {
      if (
        error instanceof ForbiddenException ||
        error instanceof NotFoundException
      ) {
        return false;
      }
      throw error;
    }
  }
}

export function isBuilderDataQuestion(question: string): boolean {
  return BUILDER_DATA_HINT.test(question);
}

function renderRecords(rows: readonly BuilderRecordRow[]): string {
  const lines = [
    `Dữ liệu tùy biến hiện tại của ứng dụng (${rows.length} bản ghi gần nhất, gồm các phiên bản đã xuất bản):`,
  ];
  for (const row of rows) {
    lines.push(
      `- Bản ghi ${safe(row.record_id)}; trạng thái ${safe(row.status)}; cập nhật ${row.updated_at.toISOString()}; dữ liệu ${safeJson(row.data)}`,
    );
  }
  return lines.join('\n').slice(0, MAX_CONTENT_CHARS);
}

function safeJson(value: unknown): string {
  if (value === null || value === undefined) return 'không có';
  if (typeof value !== 'object' || Array.isArray(value)) {
    return safe(typeof value === 'string' ? value : JSON.stringify(value));
  }
  const filtered = Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !SENSITIVE_KEY.test(key))
      .slice(0, 30)
      .map(([key, item]) => [key, compactValue(item)]),
  );
  return safe(JSON.stringify(filtered));
}

function compactValue(value: unknown): unknown {
  if (typeof value === 'string') return value.slice(0, 240);
  if (Array.isArray(value)) return value.slice(0, 10).map(compactValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !SENSITIVE_KEY.test(key))
        .slice(0, 20)
        .map(([key, item]) => [key, compactValue(item)]),
    );
  }
  return value;
}

function safe(value: string): string {
  return value.replace(/[\r\n]/g, ' ').slice(0, MAX_RECORD_CHARS);
}
