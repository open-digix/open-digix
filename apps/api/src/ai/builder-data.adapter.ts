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
import type { CatalogFeature } from '../catalog/catalog.types';
import type { CatalogService } from '../catalog/catalog.service';
import type { AiScope } from './ai.types';

export const BUILDER_RUNTIME_DATA_PERMISSION = 'ai.runtime_data.read';
export const BUILDER_RUNTIME_DATA_READ_ALL_PERMISSION =
  'ai.runtime_data.read_all';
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
  total_count: number;
}

interface PublishedVersion {
  readonly version: number;
  readonly definition?: unknown;
}

interface BuilderMetadata {
  readonly features: readonly CatalogFeature[];
  readonly bindings: readonly string[];
  readonly fields: readonly string[];
  readonly relations: readonly string[];
  readonly allowedFields: ReadonlySet<string>;
}

type QueryKind = 'list' | 'count' | 'sum';

interface QueryPlan {
  readonly kind: QueryKind;
  readonly status?: string;
  readonly field?: string;
}

const MAX_ROWS = 25;
const MAX_CONTENT_CHARS = 7000;
const MAX_METADATA_ITEMS = 40;
const SENSITIVE_KEY =
  /(password|secret|token|api[_-]?key|authorization|cookie|prompt|answer)/i;
const SAFE_FIELD = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

const BUILDER_DATA_HINT =
  /(dữ liệu tùy biến|du lieu tuy bien|bản ghi dữ liệu|ban ghi du lieu|hồ sơ dữ liệu|ho so du lieu|giao dịch dữ liệu|giao dich du lieu|bản ghi|ban ghi|hồ sơ|ho so|danh sách|danh sach|liệt kê|liet ke|số lượng|so luong|bao nhiêu|bao nhieu|đếm|dem|tổng|tong|record|records|data)/i;
const CONFIG_REQUEST_HINT =
  /(chức năng|chuc nang|vai trò|vai tro|quyền|quyen|menu|trang|component|thành phần|thanh phan|workflow|quy trình|quy trinh|quy chế|quy che|cấu hình|cau hinh)/i;
const COUNT_HINT = /(bao nhiêu|bao nhieu|đếm|dem|số lượng|so luong|count)/i;
const SUM_HINT = /(tổng|tong|sum|cộng|cong)/i;
const STATUS_HINT =
  /(?:trạng thái|trang thai|status)\s*(?:là|la|=|:)?\s*(draft|submitted|in_progress|changes_requested|approved|rejected|cancelled|reconciliation_required)/i;

/** Reads Builder-owned records through published metadata and a bounded data query. */
export class BuilderDataAdapter {
  constructor(
    private readonly pool: Pool,
    private readonly authorization: AppAuthorizationService,
    private readonly catalog?: CatalogService,
  ) {}

  async resolve(
    scope: AiScope,
    published: PublishedVersion,
    question: string,
  ): Promise<readonly BuilderDataEvidence[]> {
    if (!isBuilderDataQuestion(question)) return [];
    if (!(await this.canReadPermission(scope))) return [];
    if (!hasPublishedBuilderDataBinding(published.definition)) return [];
    const allowedFields = readAllowedFields(published.definition);
    if (!allowedFields.size) return [];

    const plan = planBuilderQuery(question);
    const readAll = await this.canReadAllPermission(scope);
    const rows = await this.readRows(scope, plan, readAll);
    const metadata = this.readMetadata(published.definition, rows);
    const content = await this.renderResult(scope, plan, rows, metadata);
    if (!content) return [];

    return [
      {
        id: `runtime-builder-records-${scope.applicationVersionId}`,
        sourceId: scope.applicationVersionId,
        sourceVersion: published.version,
        content,
        score: 0.9,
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
      hasPublishedBuilderDataBinding(published.definition) &&
      readAllowedFields(published.definition).size > 0 &&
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

  private async canReadAllPermission(scope: AiScope): Promise<boolean> {
    try {
      await this.authorization.requirePermission(
        {
          tenantId: scope.tenantId,
          applicationId: scope.applicationId,
          membershipId: scope.membershipId,
        },
        BUILDER_RUNTIME_DATA_READ_ALL_PERMISSION,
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

  private async readRows(
    scope: AiScope,
    plan: QueryPlan,
    readAll: boolean,
  ): Promise<readonly BuilderRecordRow[]> {
    const params: unknown[] = [scope.tenantId, scope.applicationId];
    const statusClause = plan.status
      ? `AND r.status = $${params.push(plan.status)}`
      : '';
    const rowScopeClause = readAll
      ? ''
      : `AND r.requester_membership_id = $${params.push(scope.membershipId)}`;
    const result = await this.pool.query<BuilderRecordRow>(
      `
        SELECT r.id::text AS record_id,
               r.application_version_id::text AS application_version_id,
               r.status,
               r.data,
               r.created_at,
               r.updated_at,
               COUNT(*) OVER()::integer AS total_count
        FROM business_records r
        WHERE r.tenant_id = $1
          AND r.application_id = $2
          ${rowScopeClause}
          ${statusClause}
        ORDER BY r.updated_at DESC, r.id DESC
        LIMIT ${MAX_ROWS}
      `,
      params,
    );
    return result.rows;
  }

  private readMetadata(
    definition: unknown,
    rows: readonly BuilderRecordRow[],
  ): BuilderMetadata {
    const featureIds = readFeatureIds(definition);
    const features = featureIds
      .map((id) => this.catalog?.getFeature(id))
      .filter((feature): feature is CatalogFeature => feature !== undefined);
    const bindings = readBindings(definition, features);
    const allowedFields = readAllowedFields(definition);
    const fields = [
      ...new Set(
        rows.flatMap((row) =>
          isObject(row.data)
            ? Object.keys(row.data).filter(
                (key) =>
                  !SENSITIVE_KEY.test(key) &&
                  (allowedFields.size === 0 || allowedFields.has(key)),
              )
            : [],
        ),
      ),
    ].slice(0, MAX_METADATA_ITEMS);
    const relations = [
      ...new Set(features.flatMap((feature) => feature.dependencies)),
    ].slice(0, MAX_METADATA_ITEMS);
    return { features, bindings, fields, relations, allowedFields };
  }

  private async renderResult(
    scope: AiScope,
    plan: QueryPlan,
    rows: readonly BuilderRecordRow[],
    metadata: BuilderMetadata,
  ): Promise<string | null> {
    if (!rows.length && plan.kind === 'list') return null;
    const total = rows[0]?.total_count ?? 0;
    const lines = renderMetadata(metadata);

    if (plan.kind === 'count') {
      lines.push(`Kết quả: có ${total} bản ghi phù hợp.`);
    } else if (plan.kind === 'sum' && plan.field) {
      const totalValue = await this.sumField(
        scope,
        plan,
        plan.field,
        metadata.allowedFields,
        await this.canReadAllPermission(scope),
      );
      lines.push(
        `Kết quả: tổng trường dữ liệu ${safe(plan.field)} là ${totalValue}.`,
      );
    } else {
      lines.push(
        `Các bản ghi dữ liệu tùy biến gần đây (${rows.length}/${total} bản ghi):`,
      );
      for (const row of rows) {
        lines.push(
          `- Bản ghi ${safe(row.record_id)}; trạng thái ${safe(row.status)}; cập nhật ${row.updated_at.toISOString()}; dữ liệu ${safeJson(row.data, metadata.allowedFields)}`,
        );
      }
    }
    return lines.join('\n').slice(0, MAX_CONTENT_CHARS);
  }

  private async sumField(
    scope: AiScope,
    plan: QueryPlan,
    field: string,
    allowedFields: ReadonlySet<string>,
    readAll: boolean,
  ): Promise<string> {
    if (
      !SAFE_FIELD.test(field) ||
      (allowedFields.size > 0 && !allowedFields.has(field))
    )
      return '0';
    const params: unknown[] = [scope.tenantId, scope.applicationId, field];
    const statusClause = plan.status
      ? `AND r.status = $${params.push(plan.status)}`
      : '';
    const rowScopeClause = readAll
      ? ''
      : `AND r.requester_membership_id = $${params.push(scope.membershipId)}`;
    const result = await this.pool.query<{ total: string }>(
      `
        SELECT COALESCE(SUM(
          CASE WHEN jsonb_typeof(r.data -> $3) = 'number'
            THEN (r.data ->> $3)::numeric
            ELSE 0
          END
        ), 0)::text AS total
        FROM business_records r
        WHERE r.tenant_id = $1
          AND r.application_id = $2
          ${rowScopeClause}
          ${statusClause}
      `,
      params,
    );
    return result.rows[0]?.total ?? '0';
  }
}

export function isBuilderDataQuestion(question: string): boolean {
  return (
    BUILDER_DATA_HINT.test(question) && !CONFIG_REQUEST_HINT.test(question)
  );
}

function hasPublishedBuilderDataBinding(definition: unknown): boolean {
  if (!readFeatureIds(definition).length || !isObject(definition)) return false;
  if (Array.isArray(definition.pages)) {
    const hasDataComponent = definition.pages.some((page) => {
      if (!isObject(page) || !Array.isArray(page.components)) return false;
      return page.components.some((component) => {
        if (!isObject(component)) return false;
        const type = component.type;
        return (
          (type === 'form' ||
            type === 'table' ||
            type === 'detail' ||
            type === 'metric') &&
          typeof component.featureId === 'string' &&
          typeof component.resource === 'string' &&
          component.resource.length > 0
        );
      });
    });
    if (hasDataComponent) return true;
  }
  // Legacy workflow definitions have no pages, but their validated fields and
  // steps are still an explicit registration of a business data shape.
  return Array.isArray(definition.steps);
}

function planBuilderQuery(question: string): QueryPlan {
  const kind: QueryKind = SUM_HINT.test(question)
    ? 'sum'
    : COUNT_HINT.test(question)
      ? 'count'
      : 'list';
  const status = question.match(STATUS_HINT)?.[1];
  const field = kind === 'sum' ? findSumField(question) : undefined;
  return { kind, status, field };
}

function findSumField(question: string): string | undefined {
  const normalized = question.toLocaleLowerCase('vi-VN');
  if (/(số lượng|so luong|quantity|qty)/i.test(normalized)) return 'quantity';
  if (/(giá trị|gia tri|amount|total|tổng tiền|tong tien)/i.test(normalized)) {
    return 'amount';
  }
  return undefined;
}

function renderMetadata(metadata: BuilderMetadata): string[] {
  const lines = ['Metadata dữ liệu Builder đã đăng ký:'];
  if (metadata.features.length) {
    lines.push(
      `- Chức năng: ${metadata.features.map((feature) => `${feature.id} (${feature.resources.join(', ')})`).join('; ')}`,
    );
    lines.push(
      `- Quyền đọc: ${metadata.features.flatMap((feature) => feature.permissions).join(', ')}`,
    );
  }
  if (metadata.bindings.length) {
    lines.push(`- Thành phần dữ liệu: ${metadata.bindings.join('; ')}`);
  }
  lines.push(
    `- Trường dữ liệu tùy biến đã nhận diện: ${metadata.fields.length ? metadata.fields.join(', ') : 'chưa có'}`,
  );
  lines.push(
    `- Quan hệ catalog: ${metadata.relations.length ? metadata.relations.join(', ') : 'không có phụ thuộc feature'}.`,
  );
  lines.push('- Phạm vi dữ liệu: cùng tenant và ứng dụng.');
  return lines;
}

function readAllowedFields(definition: unknown): ReadonlySet<string> {
  const candidates: unknown[] = [];
  if (isObject(definition)) {
    candidates.push(definition.fields);
    if (isObject(definition.schema)) candidates.push(definition.schema.fields);
    if (isObject(definition.dataSchema)) {
      candidates.push(definition.dataSchema.fields);
    }
  }
  const ids = candidates.flatMap((candidate) => {
    if (!Array.isArray(candidate)) return [];
    return candidate.flatMap((field) => {
      const id =
        typeof field === 'string'
          ? field
          : isObject(field) && typeof field.id === 'string'
            ? field.id
            : null;
      return id && SAFE_FIELD.test(id) ? [id] : [];
    });
  });
  return new Set(ids);
}

function readBindings(
  definition: unknown,
  features: readonly CatalogFeature[],
): readonly string[] {
  const enabled = new Set(features.map((feature) => feature.id));
  if (!isObject(definition) || !Array.isArray(definition.pages)) return [];
  return definition.pages
    .flatMap((page) => {
      if (!isObject(page) || !Array.isArray(page.components)) return [];
      return page.components.flatMap((component) => {
        if (!isObject(component)) return [];
        const featureId =
          typeof component.featureId === 'string' ? component.featureId : '';
        const resource =
          typeof component.resource === 'string' ? component.resource : '';
        const action =
          typeof component.action === 'string' ? component.action : 'read';
        return enabled.has(featureId) && resource
          ? [`${featureId}.${resource}.${action}`]
          : [];
      });
    })
    .slice(0, MAX_METADATA_ITEMS);
}

function readFeatureIds(definition: unknown): readonly string[] {
  if (!isObject(definition) || !Array.isArray(definition.features)) return [];
  return definition.features.flatMap((feature) => {
    if (!isObject(feature) || typeof feature.id !== 'string') return [];
    return [feature.id];
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function safeJson(
  value: unknown,
  allowedFields: ReadonlySet<string> = new Set(),
): string {
  if (value === null || value === undefined) return 'không có';
  if (typeof value === 'string') return safe(value);
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return safe(value.toString());
  }
  if (!isObject(value)) return safe(JSON.stringify(value) ?? 'không có');
  const filtered = Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !SENSITIVE_KEY.test(key))
      .filter(([key]) => allowedFields.size === 0 || allowedFields.has(key))
      .slice(0, MAX_METADATA_ITEMS)
      .map(([key, item]) => [key, compactValue(item)]),
  );
  return safe(JSON.stringify(filtered));
}

function compactValue(value: unknown): unknown {
  if (typeof value === 'string') return value.slice(0, 240);
  if (Array.isArray(value)) return value.slice(0, 10).map(compactValue);
  if (isObject(value)) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !SENSITIVE_KEY.test(key))
        .slice(0, 20)
        .map(([key, item]) => [key, compactValue(item)]),
    );
  }
  return value;
}

function safe(value: string): string {
  return value.replace(/[\r\n]/g, ' ').slice(0, 300);
}
