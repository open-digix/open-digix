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
import type { CatalogService } from '../catalog/catalog.service';
import type { AiScope } from './ai.types';
import { BuilderDataAdapter } from './builder-data.adapter';

export type RuntimeAiDomain =
  | 'materials'
  | 'inventory'
  | 'purchase_requests'
  | 'receipts'
  | 'customers'
  | 'contacts'
  | 'opportunities'
  | 'employees'
  | 'builder_records';

export interface RuntimeAiEvidence {
  readonly id: string;
  readonly sourceId: string;
  readonly sourceVersion: number;
  readonly content: string;
  readonly score: number;
  readonly title: string;
  readonly domain: RuntimeAiDomain;
  readonly requiredPermissions: readonly string[];
}

interface VersionRow extends QueryResultRow {
  version: number;
  definition: unknown;
}

interface MaterialRow extends QueryResultRow {
  sku: string;
  name: string;
  unit: string;
  note: string | null;
}

interface StockRow extends QueryResultRow {
  sku: string;
  name: string;
  unit: string;
  quantity: number;
}

interface PurchaseRequestRow extends QueryResultRow {
  request_id: string;
  status: string;
  sku: string;
  name: string;
  quantity: number;
  created_at: Date;
}

interface ReceiptRow extends QueryResultRow {
  receipt_id: string;
  purchase_request_id: string;
  sku: string;
  name: string;
  quantity: number;
  created_at: Date;
}

interface CustomerRow extends QueryResultRow {
  customer_code: string;
  name: string;
}

interface ContactRow extends QueryResultRow {
  name: string;
  email: string | null;
  customer_name: string | null;
}

interface OpportunityRow extends QueryResultRow {
  id: string;
  name: string;
  stage: string;
  lock_version: number;
  customer_name: string | null;
}

interface EmployeeRow extends QueryResultRow {
  employee_code: string;
  full_name: string;
  work_email: string | null;
  department_ref: string | null;
  position_ref: string | null;
  employment_status: string;
  account_membership_id: string | null;
  effective_from: Date;
  effective_to: Date | null;
}

const MAX_ROWS = 25;

const PERMISSIONS = {
  materials: 'erp.materials.materials.read',
  inventory: 'erp.inventory.stock.read',
  purchase_requests: 'erp.purchase_requests.requests.read',
  receipts: 'erp.inventory.receipts.read',
  customers: 'crm.customers.customers.read',
  contacts: 'crm.customers.contacts.read',
  opportunities: 'crm.opportunities.opportunities.read',
  employees: 'hr.employees.employees.read',
} as const;
export const RUNTIME_DATA_READ_ALL_PERMISSION = 'ai.runtime_data.read_all';

const FEATURES = {
  materials: 'erp.materials',
  inventory: 'erp.inventory',
  purchase_requests: 'erp.purchase_requests',
  receipts: 'erp.inventory',
  customers: 'crm.customers',
  contacts: 'crm.customers',
  opportunities: 'crm.opportunities',
  employees: 'hr.employees',
} as const;

interface PublishedVersion {
  version: number;
  definition: unknown;
  featureIds: ReadonlySet<string>;
}

/** Reads a bounded, read-only ERP snapshot for the current published version. */
export class RuntimeAiContextProvider {
  private readonly builderData: BuilderDataAdapter;

  constructor(
    private readonly pool: Pool,
    private readonly authorization: AppAuthorizationService,
    builderData?: BuilderDataAdapter,
    catalog?: CatalogService,
  ) {
    this.builderData =
      builderData ?? new BuilderDataAdapter(pool, authorization, catalog);
  }

  async resolve(
    scope: AiScope,
    question: string,
  ): Promise<readonly RuntimeAiEvidence[]> {
    const domains = classifyRuntimeDomains(question);
    const published = await this.publishedVersion(scope);
    if (published === null) return [];

    const evidence: RuntimeAiEvidence[] = [];
    for (const domain of domains) {
      if (domain === 'builder_records') continue;
      if (!published.featureIds.has(FEATURES[domain])) continue;
      if (!(await this.canReadPermissions(scope, [PERMISSIONS[domain]]))) {
        continue;
      }
      const readAll = await this.canReadPermissions(scope, [
        RUNTIME_DATA_READ_ALL_PERMISSION,
      ]);
      const content = await this.readDomain(
        scope,
        domain,
        readAll,
        domain === 'employees' && isUnlinkedEmployeeQuestion(question),
      );
      if (!content) continue;
      evidence.push({
        id: `runtime-${domain}-${scope.applicationVersionId}`,
        sourceId: scope.applicationVersionId,
        sourceVersion: published.version,
        content,
        score: 0.95,
        title: `${runtimeDomainAppLabel(domain)} · ${runtimeDomainLabel(domain)}`,
        domain,
        requiredPermissions: [PERMISSIONS[domain]],
      });
    }
    const builderEvidence = domains.length
      ? []
      : await this.builderData.resolve(scope, published, question);
    return [
      ...evidence,
      ...builderEvidence.map((item): RuntimeAiEvidence => ({
        ...item,
        domain: item.domain,
      })),
    ];
  }

  async canRead(scope: AiScope, evidence: RuntimeAiEvidence): Promise<boolean> {
    const published = await this.publishedVersion(scope);
    if (evidence.domain === 'builder_records') {
      return this.builderData.canRead(scope, evidence, published);
    }
    if (
      published === null ||
      published.version !== evidence.sourceVersion ||
      !published.featureIds.has(FEATURES[evidence.domain])
    )
      return false;
    return this.canReadPermissions(scope, evidence.requiredPermissions);
  }

  private async canReadPermissions(
    scope: AiScope,
    permissions: readonly string[],
  ): Promise<boolean> {
    try {
      for (const permission of permissions) {
        await this.authorization.requirePermission(
          {
            tenantId: scope.tenantId,
            applicationId: scope.applicationId,
            membershipId: scope.membershipId,
          },
          permission,
        );
      }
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

  private async publishedVersion(
    scope: AiScope,
  ): Promise<PublishedVersion | null> {
    const result = await this.pool.query<VersionRow>(
      `
        SELECT version, definition
        FROM application_versions
        WHERE tenant_id = $1
          AND application_id = $2
          AND id = $3
          AND status = 'published'
      `,
      [scope.tenantId, scope.applicationId, scope.applicationVersionId],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      version: row.version,
      definition: row.definition,
      featureIds: readFeatureIds(row.definition),
    };
  }

  private async readDomain(
    scope: AiScope,
    domain: RuntimeAiDomain,
    readAll: boolean,
    unlinkedOnly: boolean,
  ): Promise<string | null> {
    switch (domain) {
      case 'materials':
        return this.readMaterials(scope, readAll);
      case 'inventory':
        return this.readInventory(scope, readAll);
      case 'purchase_requests':
        return this.readPurchaseRequests(scope, readAll);
      case 'receipts':
        return this.readReceipts(scope, readAll);
      case 'customers':
        return this.readCustomers(scope, readAll);
      case 'contacts':
        return this.readContacts(scope, readAll);
      case 'opportunities':
        return this.readOpportunities(scope, readAll);
      case 'employees':
        return this.readEmployees(scope, readAll, unlinkedOnly);
      case 'builder_records':
        return null;
    }
  }

  private async readMaterials(
    scope: AiScope,
    readAll: boolean,
  ): Promise<string | null> {
    const params: unknown[] = [scope.tenantId, scope.applicationId];
    const rowScopeClause = readAll
      ? ''
      : `AND created_by_membership_id = $${params.push(scope.membershipId)}`;
    const result = await this.pool.query<MaterialRow>(
      `
        SELECT sku, name, unit, note
        FROM materials
        WHERE materials.tenant_id = $1
          AND materials.application_id = $2
          ${rowScopeClause}
        ORDER BY sku ASC
        LIMIT ${MAX_ROWS}
      `,
      params,
    );
    if (!result.rows.length) return null;
    return [
      'Danh mục vật tư hiện tại:',
      ...result.rows.map(
        (row) =>
          `- ${safe(row.sku)}: ${safe(row.name)}; đơn vị ${safe(row.unit)}; ghi chú ${safe(row.note ?? 'không có')}`,
      ),
    ].join('\n');
  }

  private async readInventory(
    scope: AiScope,
    readAll: boolean,
  ): Promise<string | null> {
    const params: unknown[] = [scope.tenantId, scope.applicationId];
    const materialScopeClause = readAll
      ? ''
      : `AND m.created_by_membership_id = $${params.push(scope.membershipId)}`;
    const receiptScopeClause = readAll
      ? ''
      : `AND ir.received_by_membership_id = $3`;
    const result = await this.pool.query<StockRow>(
      `
        SELECT m.sku,
               m.name,
               m.unit,
               COALESCE(SUM(l.quantity), 0)::integer AS quantity
        FROM materials m
        LEFT JOIN inventory_receipt_lines l
          ON l.tenant_id = m.tenant_id
         AND l.application_id = m.application_id
         AND l.material_id = m.id
        LEFT JOIN inventory_receipts ir
          ON ir.tenant_id = l.tenant_id
         AND ir.application_id = l.application_id
         AND ir.id = l.receipt_id
        WHERE m.tenant_id = $1
          AND m.application_id = $2
          ${materialScopeClause}
          ${receiptScopeClause}
        GROUP BY m.id, m.sku, m.name, m.unit
        ORDER BY m.sku ASC
        LIMIT ${MAX_ROWS}
      `,
      params,
    );
    if (!result.rows.length) return null;
    return [
      'Tồn kho hiện tại:',
      ...result.rows.map(
        (row) =>
          `- ${safe(row.sku)}: ${safe(row.name)}; tồn ${row.quantity} ${safe(row.unit)}`,
      ),
    ].join('\n');
  }

  private async readPurchaseRequests(
    scope: AiScope,
    readAll: boolean,
  ): Promise<string | null> {
    const params: unknown[] = [scope.tenantId, scope.applicationId];
    const rowScopeClause = readAll
      ? ''
      : `AND r.requester_membership_id = $${params.push(scope.membershipId)}`;
    const result = await this.pool.query<PurchaseRequestRow>(
      `
        SELECT r.id::text AS request_id,
               r.status,
               m.sku,
               m.name,
               l.quantity,
               r.created_at
        FROM purchase_requests r
        JOIN purchase_request_lines l
          ON l.tenant_id = r.tenant_id
         AND l.application_id = r.application_id
         AND l.purchase_request_id = r.id
        JOIN materials m
          ON m.tenant_id = l.tenant_id
         AND m.application_id = l.application_id
         AND m.id = l.material_id
        WHERE r.tenant_id = $1
          AND r.application_id = $2
          ${rowScopeClause}
        ORDER BY r.created_at DESC, r.id DESC
        LIMIT ${MAX_ROWS}
      `,
      params,
    );
    if (!result.rows.length) return null;
    return [
      'Yêu cầu mua hàng gần đây:',
      ...result.rows.map(
        (row) =>
          `- ${safe(row.request_id)}: trạng thái ${safe(row.status)}; vật tư ${safe(row.sku)} - ${safe(row.name)}; số lượng ${row.quantity}; tạo lúc ${row.created_at.toISOString()}`,
      ),
    ].join('\n');
  }

  private async readReceipts(
    scope: AiScope,
    readAll: boolean,
  ): Promise<string | null> {
    const params: unknown[] = [scope.tenantId, scope.applicationId];
    const rowScopeClause = readAll
      ? ''
      : `AND r.received_by_membership_id = $${params.push(scope.membershipId)}`;
    const result = await this.pool.query<ReceiptRow>(
      `
        SELECT r.id::text AS receipt_id,
               r.purchase_request_id::text AS purchase_request_id,
               m.sku,
               m.name,
               l.quantity,
               r.created_at
        FROM inventory_receipts r
        JOIN inventory_receipt_lines l
          ON l.tenant_id = r.tenant_id
         AND l.application_id = r.application_id
         AND l.receipt_id = r.id
        JOIN materials m
          ON m.tenant_id = l.tenant_id
         AND m.application_id = l.application_id
         AND m.id = l.material_id
        WHERE r.tenant_id = $1
          AND r.application_id = $2
          ${rowScopeClause}
        ORDER BY r.created_at DESC, r.id DESC
        LIMIT ${MAX_ROWS}
      `,
      params,
    );
    if (!result.rows.length) return null;
    return [
      'Phiếu nhập kho gần đây:',
      ...result.rows.map(
        (row) =>
          `- Phiếu ${safe(row.receipt_id)} từ yêu cầu ${safe(row.purchase_request_id)}: ${safe(row.sku)} - ${safe(row.name)}; số lượng ${row.quantity}; nhập lúc ${row.created_at.toISOString()}`,
      ),
    ].join('\n');
  }

  private async readEmployees(
    scope: AiScope,
    readAll: boolean,
    unlinkedOnly = false,
  ): Promise<string | null> {
    const params: unknown[] = [scope.tenantId, scope.applicationId];
    const rowScopeClause = readAll
      ? ''
      : `AND e.created_by_membership_id = $${params.push(scope.membershipId)}`;
    const result = await this.pool.query<EmployeeRow>(
      `
        SELECT e.employee_code,
               e.full_name,
               e.work_email,
               e.department_ref,
                e.position_ref,
                e.employment_status,
                e.account_membership_id,
                e.effective_from,
                e.effective_to
        FROM employee_records e
        WHERE e.tenant_id = $1
          AND e.application_id = $2
           AND e.effective_from <= now()
           AND (e.effective_to IS NULL OR e.effective_to >= now())
           ${rowScopeClause}
           ${unlinkedOnly ? 'AND e.account_membership_id IS NULL' : ''}
         ORDER BY e.employee_code ASC
        LIMIT ${MAX_ROWS}
      `,
      params,
    );
    if (!result.rows.length) return null;
    return [
      unlinkedOnly
        ? 'Danh sách nhân viên chưa liên kết tài khoản hiện tại:'
        : 'Danh sách nhân viên hiện tại:',
      ...result.rows.map(
        (row) =>
          `- ${safe(row.employee_code)}: ${safe(row.full_name)}; phòng ban ${safe(row.department_ref ?? 'chưa có')}; chức danh ${safe(row.position_ref ?? 'chưa có')}; trạng thái ${safe(row.employment_status)}; email công việc ${safe(row.work_email ?? 'chưa có')}; tài khoản ${row.account_membership_id === null ? 'chưa liên kết' : 'đã liên kết'}`,
      ),
    ].join('\n');
  }

  private async readCustomers(
    scope: AiScope,
    readAll: boolean,
  ): Promise<string | null> {
    const params: unknown[] = [scope.tenantId, scope.applicationId];
    const rowScopeClause = readAll
      ? ''
      : `AND created_by_membership_id = $${params.push(scope.membershipId)}`;
    const result = await this.pool.query<CustomerRow>(
      `
        SELECT customer_code, name
        FROM customers
        WHERE tenant_id = $1
          AND application_id = $2
          ${rowScopeClause}
        ORDER BY customer_code ASC
        LIMIT ${MAX_ROWS}
      `,
      params,
    );
    if (!result.rows.length) return null;
    return [
      'Danh sách khách hàng hiện tại:',
      ...result.rows.map(
        (row) => `- ${safe(row.customer_code)}: ${safe(row.name)}`,
      ),
    ].join('\n');
  }

  private async readContacts(
    scope: AiScope,
    readAll: boolean,
  ): Promise<string | null> {
    const params: unknown[] = [scope.tenantId, scope.applicationId];
    const rowScopeClause = readAll
      ? ''
      : `AND c.created_by_membership_id = $${params.push(scope.membershipId)}`;
    const result = await this.pool.query<ContactRow>(
      `
        SELECT c.name, c.email, cu.name AS customer_name
        FROM contacts c
        LEFT JOIN customers cu
          ON cu.tenant_id = c.tenant_id
         AND cu.application_id = c.application_id
         AND cu.id = c.customer_id
        WHERE c.tenant_id = $1
          AND c.application_id = $2
          ${rowScopeClause}
        ORDER BY c.created_at DESC, c.id DESC
        LIMIT ${MAX_ROWS}
      `,
      params,
    );
    if (!result.rows.length) return null;
    return [
      'Danh sách liên hệ khách hàng:',
      ...result.rows.map(
        (row) =>
          `- ${safe(row.name)} (${safe(row.email ?? 'chưa có email')}) · Khách hàng: ${safe(row.customer_name ?? 'chưa rõ')}`,
      ),
    ].join('\n');
  }

  private async readOpportunities(
    scope: AiScope,
    readAll: boolean,
  ): Promise<string | null> {
    const params: unknown[] = [scope.tenantId, scope.applicationId];
    const rowScopeClause = readAll
      ? ''
      : `AND (o.created_by_membership_id = $${params.push(scope.membershipId)} OR o.assignee_membership_id = $${params.length})`;
    const result = await this.pool.query<OpportunityRow>(
      `
        SELECT o.id::text AS id,
               o.name,
               o.stage,
               o.lock_version,
               c.name AS customer_name
        FROM opportunities o
        LEFT JOIN customers c
          ON c.tenant_id = o.tenant_id
         AND c.application_id = o.application_id
         AND c.id = o.customer_id
        WHERE o.tenant_id = $1
          AND o.application_id = $2
          ${rowScopeClause}
        ORDER BY o.created_at DESC, o.id DESC
        LIMIT ${MAX_ROWS}
      `,
      params,
    );
    if (!result.rows.length) return null;
    return [
      'Danh sách cơ hội bán hàng hiện tại:',
      ...result.rows.map(
        (row) =>
          `- ${safe(row.id)}: ${safe(row.name)}; giai đoạn ${safe(row.stage)}; phiên bản ${row.lock_version}; khách hàng ${safe(row.customer_name ?? 'chưa rõ')}`,
      ),
    ].join('\n');
  }
}

export function classifyRuntimeDomains(
  question: string,
): readonly RuntimeAiDomain[] {
  const value = question.toLocaleLowerCase('vi-VN');
  const domains: RuntimeAiDomain[] = [];
  if (
    /(vật tư|vat tu|material|sku|danh mục|sản phẩm|san pham|mã sản phẩm|ma san pham|mã hàng|ma hang|product code)/i.test(
      value,
    )
  ) {
    domains.push('materials');
  }
  if (/(tồn kho|ton kho|stock|inventory)/i.test(value)) {
    domains.push('inventory');
  }
  if (
    /(yêu cầu mua|yeu cau mua|mua hàng|mua hang|purchase|duyệt|duyet|approv|từ chối|tu choi)/i.test(
      value,
    )
  ) {
    domains.push('purchase_requests');
  }
  if (
    /(nhập kho|nhap kho|phiếu nhập|phieu nhap|receipt|receive)/i.test(value)
  ) {
    domains.push('receipts');
  }
  if (
    /(nhân sự|nhan su|nhân viên|nhan vien|employee|employees|hồ sơ nhân viên|ho so nhan vien)/i.test(
      value,
    )
  ) {
    domains.push('employees');
  }
  if (
    /(khách hàng|khach hang|customer|customers|tài khoản|tai khoan|account)/i.test(
      value,
    )
  ) {
    domains.push('customers');
  }
  if (/(liên hệ|lien he|contact|contacts|đầu mối|dau moi)/i.test(value)) {
    domains.push('contacts');
  }
  if (
    /(cơ hội|co hoi|opportunity|opportunities|pipeline|deal|chốt|chot|giai đoạn|giai doan)/i.test(
      value,
    )
  ) {
    domains.push('opportunities');
  }
  return [...new Set(domains)];
}

const RUNTIME_DATA_INTENT =
  /(dữ liệu|du lieu|bản ghi|ban ghi|hồ sơ|ho so|giao dịch|giao dich|danh sách|danh sach|liệt kê|liet ke|bao nhiêu|bao nhieu|đếm|dem|tổng|tong|hiện có|hien co|gần đây|gan day|chưa liên kết tài khoản|chua lien ket tai khoan|record|records|data)/i;

function isUnlinkedEmployeeQuestion(question: string): boolean {
  return /(chưa liên kết tài khoản|chua lien ket tai khoan)/i.test(question);
}

/** Distinguishes a request for live records from a conceptual/policy question. */
export function isRuntimeDataQuestion(question: string): boolean {
  return RUNTIME_DATA_INTENT.test(question);
}

function runtimeDomainLabel(domain: RuntimeAiDomain): string {
  switch (domain) {
    case 'materials':
      return 'vật tư';
    case 'inventory':
      return 'tồn kho';
    case 'purchase_requests':
      return 'yêu cầu mua hàng';
    case 'receipts':
      return 'phiếu nhập kho';
    case 'customers':
      return 'khách hàng';
    case 'contacts':
      return 'liên hệ';
    case 'opportunities':
      return 'cơ hội bán hàng';
    case 'employees':
      return 'nhân viên';
    case 'builder_records':
      return 'dữ liệu tùy biến';
  }
}

function runtimeDomainAppLabel(domain: RuntimeAiDomain): string {
  switch (domain) {
    case 'customers':
    case 'contacts':
    case 'opportunities':
      return 'Dữ liệu CRM';
    case 'employees':
      return 'Dữ liệu HR';
    default:
      return 'Dữ liệu ERP';
  }
}

function safe(value: string): string {
  return value.replace(/[\r\n]/g, ' ').slice(0, 240);
}

function readFeatureIds(definition: unknown): ReadonlySet<string> {
  if (
    !definition ||
    typeof definition !== 'object' ||
    Array.isArray(definition)
  )
    return new Set();
  const features = (definition as { features?: unknown }).features;
  if (!Array.isArray(features)) return new Set();
  return new Set(
    features.flatMap((feature) => {
      if (!feature || typeof feature !== 'object' || Array.isArray(feature))
        return [];
      const id = (feature as { id?: unknown }).id;
      return typeof id === 'string' ? [id] : [];
    }),
  );
}
