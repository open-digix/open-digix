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

import { Pool, type PoolClient } from 'pg';
import { createHash } from 'node:crypto';
import { getDatabaseConfig } from '../../database/database.config';
import { builderJsonChecksum } from '../../builder/builder-checksum';
import { CATALOG_VERSION } from '../../catalog/catalog.types';
import {
  computeLine,
  type PayrollRuleDefinition,
} from '../../payroll/payroll-formula';
import { attendanceRuntimeEnabled } from '../../attendance/attendance.integration-gate';

export interface DemoDataSeedSummary {
  readonly dryRun: boolean;
  readonly tenant: string;
  readonly application: string;
  readonly version: number;
  readonly materials: number;
  readonly purchaseRequests: number;
  readonly receipts: number;
  readonly customers: number;
  readonly contacts: number;
  readonly opportunities: number;
  readonly employees?: number;
  readonly payrollPeriods?: number;
  readonly attendanceShifts?: number;
}

export interface RunDemoDataSeedOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly dryRun?: boolean;
  readonly pool?: Pool;
  readonly showcase?: boolean;
}

interface Scope {
  tenantId: string;
  applicationId: string;
  versionId: string;
  version: number;
}

interface Memberships {
  admin: string;
  buyer: string;
  approver: string;
  warehouse: string;
  sales: string;
}

interface ApplicationRoleAssignment {
  readonly roleCode: string;
  readonly membershipId: string;
}

const DEFAULTS = {
  tenant: 'demo_a',
  tenantB: 'demo_b',
  erpApp: 'erp-a',
  crmApp: 'crm-a',
  admin: 'admin.a@example.test',
  adminB: 'admin.b@example.test',
  buyer: 'buyer.a@example.test',
  approver: 'approver.a@example.test',
  warehouse: 'warehouse.a@example.test',
  sales: 'sales.a@example.test',
  salesB: 'sales.b@example.test',
};

interface DemoAppDefinition {
  readonly appKey: string;
  readonly name: string;
  readonly startingPoint: 'erp' | 'crm' | 'hr';
  readonly features: readonly { id: string; version: number }[];
  readonly roles: readonly {
    id: string;
    name: string;
    permissions: readonly string[];
  }[];
  readonly pages: readonly Record<string, unknown>[];
}

const ERP_DEFINITION: DemoAppDefinition = {
  appKey: DEFAULTS.erpApp,
  name: 'ERP Demo',
  startingPoint: 'erp',
  features: [
    { id: 'erp.materials', version: 1 },
    { id: 'erp.purchase_requests', version: 1 },
    { id: 'erp.inventory', version: 1 },
  ],
  roles: [
    {
      id: 'buyer',
      name: 'Người mua',
      permissions: [
        'erp.materials.materials.read',
        'erp.purchase_requests.requests.create',
        'erp.purchase_requests.requests.read',
        'erp.purchase_requests.requests.submit',
      ],
    },
    {
      id: 'approver',
      name: 'Người duyệt',
      permissions: [
        'erp.purchase_requests.requests.read',
        'erp.purchase_requests.requests.approve',
        'erp.purchase_requests.requests.reject',
      ],
    },
    {
      id: 'warehouse',
      name: 'Thủ kho',
      permissions: [
        'erp.materials.materials.read',
        'erp.inventory.receipts.read',
        'erp.inventory.receipts.receive',
        'erp.inventory.stock.read',
      ],
    },
  ],
  pages: [
    {
      id: 'p_materials',
      label: 'Vật tư',
      path: 'vat-tu',
      layout: 'single',
      menuOrder: 1,
      components: [
        {
          id: 'tbl_materials',
          type: 'table',
          label: 'Danh sách vật tư',
          featureId: 'erp.materials',
          resource: 'materials',
          action: 'read',
          zone: 'main',
          order: 1,
        },
      ],
    },
    {
      id: 'p_purchase_requests',
      label: 'Yêu cầu mua hàng',
      path: 'yeu-cau-mua-hang',
      layout: 'single',
      menuOrder: 2,
      components: [
        {
          id: 'tbl_requests',
          type: 'table',
          label: 'Yêu cầu mua hàng',
          featureId: 'erp.purchase_requests',
          resource: 'requests',
          action: 'read',
          zone: 'main',
          order: 1,
        },
        {
          id: 'form_requests',
          type: 'form',
          label: 'Tạo yêu cầu mua hàng',
          featureId: 'erp.purchase_requests',
          resource: 'requests',
          action: 'create',
          zone: 'main',
          order: 2,
        },
      ],
    },
    {
      id: 'p_inventory',
      label: 'Kho và nhập hàng',
      path: 'kho',
      layout: 'single',
      menuOrder: 3,
      components: [
        {
          id: 'tbl_receipts',
          type: 'table',
          label: 'Phiếu nhập',
          featureId: 'erp.inventory',
          resource: 'receipts',
          action: 'read',
          zone: 'main',
          order: 1,
        },
        {
          id: 'tbl_stock',
          type: 'table',
          label: 'Tồn kho',
          featureId: 'erp.inventory',
          resource: 'stock',
          action: 'read',
          zone: 'main',
          order: 2,
        },
      ],
    },
  ],
};

const CRM_DEFINITION: DemoAppDefinition = {
  appKey: DEFAULTS.crmApp,
  name: 'CRM Demo',
  startingPoint: 'crm',
  features: [
    { id: 'crm.customers', version: 1 },
    { id: 'crm.opportunities', version: 1 },
  ],
  roles: [
    {
      id: 'sales',
      name: 'Kinh doanh',
      permissions: [
        'crm.customers.customers.create',
        'crm.customers.customers.read',
        'crm.customers.contacts.create_contact',
        'crm.customers.contacts.read',
        'crm.opportunities.opportunities.create',
        'crm.opportunities.opportunities.read',
        'crm.opportunities.opportunities.advance',
      ],
    },
  ],
  pages: [
    {
      id: 'p_customers',
      label: 'Khách hàng',
      path: 'khach-hang',
      layout: 'single',
      menuOrder: 1,
      components: [
        {
          id: 'tbl_customers',
          type: 'table',
          label: 'Danh sách khách hàng',
          featureId: 'crm.customers',
          resource: 'customers',
          action: 'read',
          zone: 'main',
          order: 1,
        },
        {
          id: 'form_customers',
          type: 'form',
          label: 'Tạo khách hàng',
          featureId: 'crm.customers',
          resource: 'customers',
          action: 'create',
          zone: 'main',
          order: 2,
        },
      ],
    },
    {
      id: 'p_opportunities',
      label: 'Cơ hội bán hàng',
      path: 'co-hoi',
      layout: 'single',
      menuOrder: 2,
      components: [
        {
          id: 'tbl_opportunities',
          type: 'table',
          label: 'Danh sách cơ hội',
          featureId: 'crm.opportunities',
          resource: 'opportunities',
          action: 'read',
          zone: 'main',
          order: 1,
        },
      ],
    },
  ],
};

const HR_DEFINITION: DemoAppDefinition = {
  appKey: 'hr-showcase',
  name: 'Nhân sự & Tiền lương Demo',
  startingPoint: 'hr',
  features: [
    { id: 'hr.employees', version: 1 },
    { id: 'hr.payroll', version: 1 },
    ...(attendanceRuntimeEnabled()
      ? [{ id: 'hr.attendance', version: 1 }]
      : []),
  ],
  roles: [
    {
      id: 'hr_manager',
      name: 'Quản lý nhân sự',
      permissions: [
        'hr.employees.employees.create',
        'hr.employees.employees.read',
        'hr.employees.employees.update',
        'hr.employees.employees.delete',
        'hr.employees.employees.link_account',
        'hr.payroll.rules.read',
        'hr.payroll.rules.create',
        'hr.payroll.rules.approve',
        'hr.payroll.periods.read',
        'hr.payroll.periods.create',
        'hr.payroll.inputs.read',
        'hr.payroll.inputs.import',
        'hr.payroll.runs.read',
        'hr.payroll.runs.compute',
        'hr.payroll.runs.submit',
        'hr.payroll.runs.approve',
        'hr.payroll.runs.reject',
        'hr.payroll.payslips.read',
        ...(attendanceRuntimeEnabled()
          ? [
              'hr.attendance.shifts.create',
              'hr.attendance.shifts.read',
              'hr.attendance.assignments.create',
              'hr.attendance.assignments.read',
              'hr.attendance.events.record_self',
              'hr.attendance.events.read',
              'hr.attendance.requests.create_self',
              'hr.attendance.requests.read',
              'hr.attendance.requests.submit',
              'hr.attendance.requests.approve',
              'hr.attendance.requests.reject',
              'hr.attendance.periods.create',
              'hr.attendance.periods.read',
              'hr.attendance.periods.review',
              'hr.attendance.periods.confirm',
              'hr.attendance.periods.reconcile',
            ]
          : []),
      ],
    },
    {
      id: 'payroll_maker',
      name: 'Người lập bảng lương',
      permissions: [
        'hr.payroll.rules.read',
        'hr.payroll.periods.read',
        'hr.payroll.inputs.read',
        'hr.payroll.inputs.import',
        'hr.payroll.runs.read',
        'hr.payroll.runs.compute',
        'hr.payroll.runs.submit',
      ],
    },
    {
      id: 'payroll_approver',
      name: 'Người duyệt bảng lương',
      permissions: [
        'hr.payroll.rules.read',
        'hr.payroll.rules.approve',
        'hr.payroll.periods.read',
        'hr.payroll.inputs.read',
        'hr.payroll.runs.read',
        'hr.payroll.runs.approve',
        'hr.payroll.runs.reject',
        'hr.payroll.payslips.read',
      ],
    },
    ...(attendanceRuntimeEnabled()
      ? [
          {
            id: 'attendance_employee',
            name: 'Nhân viên chấm công',
            permissions: [
              'hr.attendance.events.record_self',
              'hr.attendance.events.read_self',
              'hr.attendance.requests.create_self',
              'hr.attendance.requests.read',
              'hr.attendance.requests.submit',
              'hr.attendance.periods.read',
            ],
          },
        ]
      : []),
  ],
  pages: [
    {
      id: 'p_employees',
      label: 'Nhân viên',
      path: 'nhan-su',
      layout: 'single',
      menuOrder: 1,
      components: [
        {
          id: 'tbl_employees',
          type: 'table',
          label: 'Danh sách nhân viên',
          featureId: 'hr.employees',
          resource: 'employees',
          action: 'read',
          zone: 'main',
          order: 1,
        },
        {
          id: 'form_employees',
          type: 'form',
          label: 'Tạo nhân viên',
          featureId: 'hr.employees',
          resource: 'employees',
          action: 'create',
          zone: 'main',
          order: 2,
        },
      ],
    },
    {
      id: 'p_payroll',
      label: 'Tiền lương',
      path: 'tien-luong',
      layout: 'single',
      menuOrder: 2,
      components: [
        {
          id: 'tbl_payroll',
          type: 'table',
          label: 'Kỳ lương',
          featureId: 'hr.payroll',
          resource: 'periods',
          action: 'read',
          zone: 'main',
          order: 1,
        },
      ],
    },
    ...(attendanceRuntimeEnabled()
      ? [
          {
            id: 'p_attendance',
            label: 'Chấm công',
            path: 'cham-cong',
            layout: 'single',
            menuOrder: 3,
            components: [
              {
                id: 'tbl_shifts',
                type: 'table',
                label: 'Ca làm việc',
                featureId: 'hr.attendance',
                resource: 'shifts',
                action: 'read',
                zone: 'main',
                order: 1,
              },
            ],
          },
          {
            id: 'p_attendance_events',
            label: 'Bảng chấm công',
            path: 'bang-cham-cong',
            layout: 'single',
            menuOrder: 4,
            components: [
              {
                id: 'tbl_attendance_events',
                type: 'table',
                label: 'Bảng chấm công',
                featureId: 'hr.attendance',
                resource: 'events',
                action: 'read',
                zone: 'main',
                order: 1,
              },
            ],
          },
        ]
      : []),
  ],
};

function requiredEnv(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: string,
): string {
  return env[key]?.trim() || fallback;
}

export function assertDemoDataAllowed(
  env: NodeJS.ProcessEnv = process.env,
): void {
  if ((env.DEMO_DATA_ENABLED ?? '').toLowerCase() !== 'true') {
    throw new Error(
      'Demo data seed is disabled. Set DEMO_DATA_ENABLED=true for local demo only.',
    );
  }

  const deployment = [
    env.APP_ENV,
    env.DEPLOY_ENV,
    env.ENVIRONMENT,
    env.DIGIX_ENV,
  ]
    .filter(Boolean)
    .map((value) => value!.toLowerCase());
  if (deployment.some((value) => value === 'prod' || value === 'production')) {
    throw new Error('Demo data seed is blocked in production.');
  }
}

async function resolveMemberships(
  client: PoolClient,
  tenantSlug: string,
  env: NodeJS.ProcessEnv,
): Promise<Memberships> {
  const emails = {
    admin: requiredEnv(
      env,
      'DEMO_DATA_ADMIN_EMAIL',
      DEFAULTS.admin,
    ).toLowerCase(),
    buyer: requiredEnv(
      env,
      'DEMO_DATA_BUYER_EMAIL',
      DEFAULTS.buyer,
    ).toLowerCase(),
    approver: requiredEnv(
      env,
      'DEMO_DATA_APPROVER_EMAIL',
      DEFAULTS.approver,
    ).toLowerCase(),
    warehouse: requiredEnv(
      env,
      'DEMO_DATA_WAREHOUSE_EMAIL',
      DEFAULTS.warehouse,
    ).toLowerCase(),
    sales: requiredEnv(
      env,
      'DEMO_DATA_SALES_EMAIL',
      DEFAULTS.sales,
    ).toLowerCase(),
  };
  const result = await client.query<{ email: string; membershipId: string }>(
    `SELECT lower(iu.email) AS email, tm.id AS "membershipId"
       FROM tenants t
       JOIN tenant_memberships tm ON tm.tenant_id = t.id AND tm.status = 'active'
       JOIN identity_users iu ON iu.id = tm.user_id AND iu.status = 'active'
      WHERE t.slug = $1 AND lower(iu.email) = ANY($2::text[])`,
    [tenantSlug, Object.values(emails)],
  );
  const byEmail = new Map(
    result.rows.map((row) => [row.email, row.membershipId]),
  );
  for (const [role, email] of Object.entries(emails)) {
    if (!byEmail.get(email)) {
      throw new Error(
        `Active demo membership not found for ${role} (${email}). Run demo-users seed/assign first.`,
      );
    }
  }
  return {
    admin: byEmail.get(emails.admin)!,
    buyer: byEmail.get(emails.buyer)!,
    approver: byEmail.get(emails.approver)!,
    warehouse: byEmail.get(emails.warehouse)!,
    sales: byEmail.get(emails.sales)!,
  };
}

async function resolveTenantBMemberships(
  client: PoolClient,
  env: NodeJS.ProcessEnv,
): Promise<{ admin: string; sales: string; tenantId: string }> {
  const tenantSlug = requiredEnv(
    env,
    'DEMO_DATA_TENANT_B_SLUG',
    DEFAULTS.tenantB,
  );
  const emails = {
    admin: requiredEnv(
      env,
      'DEMO_DATA_TENANT_B_ADMIN_EMAIL',
      DEFAULTS.adminB,
    ).toLowerCase(),
    sales: requiredEnv(
      env,
      'DEMO_DATA_TENANT_B_SALES_EMAIL',
      DEFAULTS.salesB,
    ).toLowerCase(),
  };
  const result = await client.query<{
    tenantId: string;
    email: string;
    membershipId: string;
  }>(
    `SELECT t.id AS "tenantId", lower(iu.email) AS email, tm.id AS "membershipId"
       FROM tenants t
       JOIN tenant_memberships tm ON tm.tenant_id = t.id AND tm.status = 'active'
       JOIN identity_users iu ON iu.id = tm.user_id AND iu.status = 'active'
      WHERE t.slug = $1 AND lower(iu.email) = ANY($2::text[])`,
    [tenantSlug, Object.values(emails)],
  );
  const byEmail = new Map(
    result.rows.map((row) => [row.email, row.membershipId]),
  );
  for (const [role, email] of Object.entries(emails)) {
    if (!byEmail.get(email)) {
      throw new Error(
        `Active demo membership not found for ${role} (${email}) in ${tenantSlug}. Run demo-users seed first.`,
      );
    }
  }
  return {
    tenantId: result.rows[0].tenantId,
    admin: byEmail.get(emails.admin)!,
    sales: byEmail.get(emails.sales)!,
  };
}

function buildDemoDefinition(
  tenantId: string,
  applicationId: string,
  version: number,
  config: DemoAppDefinition,
): Record<string, unknown> {
  return {
    schemaVersion: '2.5',
    tenantId,
    appId: applicationId,
    version,
    name: config.name,
    startingPoint: config.startingPoint,
    features: config.features,
    roles: config.roles.map(({ id, permissions }) => ({ id, permissions })),
    pages: config.pages,
  };
}

async function ensureApplicationDataScope(
  client: PoolClient,
  tenantId: string,
  applicationId: string,
): Promise<void> {
  await client.query(
    `INSERT INTO application_data_scopes (tenant_id, application_id)
     VALUES ($1,$2)
     ON CONFLICT (tenant_id, application_id) DO NOTHING`,
    [tenantId, applicationId],
  );
}

async function ensureApplication(
  client: PoolClient,
  tenantId: string,
  adminMembershipId: string,
  config: DemoAppDefinition,
  assignments: readonly ApplicationRoleAssignment[],
): Promise<Scope> {
  const application = await client.query<{ id: string }>(
    `SELECT id FROM applications WHERE tenant_id=$1 AND app_key=$2`,
    [tenantId, config.appKey],
  );
  let applicationId = application.rows[0]?.id;
  if (!applicationId) {
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO applications (tenant_id, app_key, name, status, goal, department_refs, template_key)
       VALUES ($1,$2,$3,'active',$4,'[]'::jsonb,$5) RETURNING id`,
      [
        tenantId,
        config.appKey,
        config.name,
        'Dữ liệu demo nghiệp vụ',
        config.startingPoint,
      ],
    );
    applicationId = inserted.rows[0].id;
  } else {
    await client.query(
      `UPDATE applications SET status='active', updated_at=now() WHERE tenant_id=$1 AND id=$2`,
      [tenantId, applicationId],
    );
  }
  await ensureApplicationDataScope(client, tenantId, applicationId);

  const published = await client.query<{
    id: string;
    version: number;
    definition: Record<string, unknown>;
  }>(
    `SELECT id, version, definition FROM application_versions
      WHERE tenant_id=$1 AND application_id=$2 AND status='published'
      ORDER BY version DESC LIMIT 1`,
    [tenantId, applicationId],
  );
  let versionId = published.rows[0]?.id;
  let version = published.rows[0]?.version;
  if (!versionId || version === undefined) {
    const next = await client.query<{ version: number }>(
      `SELECT COALESCE(MAX(version), 0) + 1 AS version FROM application_versions WHERE tenant_id=$1 AND application_id=$2`,
      [tenantId, applicationId],
    );
    version = next.rows[0].version;
    const definition = buildDemoDefinition(
      tenantId,
      applicationId,
      version,
      config,
    );
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO application_versions (
         tenant_id, application_id, version, schema_version, status, definition,
         definition_checksum, pinned_catalog_version, created_by_membership_id,
         reviewed_by_membership_id, published_by_membership_id, reviewed_at, published_at
       ) VALUES ($1,$2,$3,'2.5','published',$4::jsonb,$5,$6,$7,$7,$7,now(),now())
       RETURNING id`,
      [
        tenantId,
        applicationId,
        version,
        JSON.stringify(definition),
        builderJsonChecksum(definition),
        CATALOG_VERSION,
        adminMembershipId,
      ],
    );
    versionId = inserted.rows[0].id;
    const revision = await client.query<{ id: string }>(
      `INSERT INTO builder_draft_revisions (
         tenant_id, application_id, application_version_id, revision_no, definition,
         design_metadata, snapshot_checksum, created_by_membership_id
       ) VALUES ($1,$2,$3,1,$4::jsonb,$5::jsonb,$6,$7)
       ON CONFLICT (tenant_id, application_id, application_version_id, revision_no)
       DO UPDATE SET definition=EXCLUDED.definition, snapshot_checksum=EXCLUDED.snapshot_checksum
       RETURNING id`,
      [
        tenantId,
        applicationId,
        versionId,
        JSON.stringify(definition),
        JSON.stringify({ sourceMappings: [], openIssues: [] }),
        builderJsonChecksum(definition),
        adminMembershipId,
      ],
    );
    await client.query(
      `UPDATE application_versions SET current_revision_id=$1, lock_version=1 WHERE tenant_id=$2 AND application_id=$3 AND id=$4`,
      [revision.rows[0].id, tenantId, applicationId, versionId],
    );
  }

  await ensureApplicationRoles(client, tenantId, applicationId, config.roles);
  await assignDemoApplicationRoles(
    client,
    tenantId,
    applicationId,
    adminMembershipId,
    assignments,
  );
  return { tenantId, applicationId, versionId, version };
}

async function ensureApplicationRoles(
  client: PoolClient,
  tenantId: string,
  applicationId: string,
  roles: readonly {
    id: string;
    name: string;
    permissions: readonly string[];
  }[],
): Promise<void> {
  await client.query(
    `INSERT INTO application_roles (tenant_id, application_id, code, name, description, is_system)
     VALUES ($1,$2,'designer','Designer','Có thể chỉnh sửa bản nháp.',true),
            ($1,$2,'publisher','Publisher','Có thể xuất bản ứng dụng.',true)
     ON CONFLICT (tenant_id, application_id, code) DO NOTHING`,
    [tenantId, applicationId],
  );
  for (const role of roles) {
    const result = await client.query<{ id: string }>(
      `INSERT INTO application_roles (tenant_id, application_id, code, name, description, is_system)
       VALUES ($1,$2,$3,$4,'Vai trò demo',false)
       ON CONFLICT (tenant_id, application_id, code)
       DO UPDATE SET name=EXCLUDED.name
       RETURNING id`,
      [tenantId, applicationId, role.id, role.name],
    );
    const roleId = result.rows[0].id;
    await client.query(
      `INSERT INTO application_role_permissions (tenant_id, application_id, role_id, permission)
       SELECT $1,$2,$3,permission FROM unnest($4::text[]) AS permission
       ON CONFLICT DO NOTHING`,
      [tenantId, applicationId, roleId, role.permissions],
    );
  }
}

async function assignDemoApplicationRoles(
  client: PoolClient,
  tenantId: string,
  applicationId: string,
  adminMembershipId: string,
  assignments: readonly ApplicationRoleAssignment[],
): Promise<void> {
  const allAssignments = [
    ...assignments,
    { roleCode: 'designer', membershipId: adminMembershipId },
    { roleCode: 'publisher', membershipId: adminMembershipId },
  ];
  for (const { roleCode, membershipId } of allAssignments) {
    await client.query(
      `INSERT INTO app_membership_roles (tenant_id, application_id, membership_id, role_id, assigned_by_membership_id)
       SELECT $1,$2,$3,id,$4 FROM application_roles
        WHERE tenant_id=$1 AND application_id=$2 AND code=$5
       ON CONFLICT DO NOTHING`,
      [tenantId, applicationId, membershipId, adminMembershipId, roleCode],
    );
  }
}

async function seedErp(
  client: PoolClient,
  scope: Scope,
  memberships: Memberships,
): Promise<{ materials: number; purchaseRequests: number; receipts: number }> {
  const materialRows = [
    ['VT-DEMO-01', 'Laptop văn phòng', 'chiếc'],
    ['VT-DEMO-02', 'Màn hình 24 inch', 'chiếc'],
    ['VT-DEMO-03', 'Bàn phím không dây', 'chiếc'],
  ];
  for (const [sku, name, unit] of materialRows) {
    await client.query(
      `INSERT INTO materials (tenant_id, application_id, application_version_id, sku, name, unit, note, created_by_membership_id)
       VALUES ($1,$2,$3,$4,$5,$6,'Dữ liệu demo HPDI',$7)
       ON CONFLICT (tenant_id, application_id, sku) DO NOTHING`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.versionId,
        sku,
        name,
        unit,
        memberships.buyer,
      ],
    );
  }
  const materials = await client.query<{ id: string; sku: string }>(
    `SELECT id, sku FROM materials WHERE tenant_id=$1 AND application_id=$2 AND sku = ANY($3::text[])`,
    [scope.tenantId, scope.applicationId, materialRows.map(([sku]) => sku)],
  );
  const first = materials.rows.find((row) => row.sku === 'VT-DEMO-01');
  const second = materials.rows.find((row) => row.sku === 'VT-DEMO-02');
  if (!first || !second) throw new Error('Demo materials were not created.');

  const record = await client.query<{ id: string }>(
    `SELECT id FROM business_records
      WHERE tenant_id=$1 AND application_id=$2 AND data->>'demoKey'='purchase-request-demo-01'
      LIMIT 1`,
    [scope.tenantId, scope.applicationId],
  );
  let recordId = record.rows[0]?.id;
  if (!recordId) {
    const insertedRecord = await client.query<{ id: string }>(
      `INSERT INTO business_records (tenant_id, application_id, application_version_id, requester_membership_id, status, data, submitted_at, completed_at)
       VALUES ($1,$2,$3,$4,'approved',$5::jsonb,now(),now()) RETURNING id`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.versionId,
        memberships.buyer,
        JSON.stringify({
          demoKey: 'purchase-request-demo-01',
          title: 'Mua thiết bị văn phòng',
        }),
      ],
    );
    recordId = insertedRecord.rows[0].id;
  }

  const request = await client.query<{ id: string }>(
    `SELECT id FROM purchase_requests WHERE tenant_id=$1 AND application_id=$2 AND business_record_id=$3 LIMIT 1`,
    [scope.tenantId, scope.applicationId, recordId],
  );
  let requestId = request.rows[0]?.id;
  if (!requestId) {
    const insertedRequest = await client.query<{ id: string }>(
      `INSERT INTO purchase_requests (tenant_id, application_id, application_version_id, business_record_id, requester_membership_id, approver_membership_id, status, submitted_at, decided_at)
       VALUES ($1,$2,$3,$4,$5,$6,'approved',now(),now()) RETURNING id`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.versionId,
        recordId,
        memberships.buyer,
        memberships.approver,
      ],
    );
    requestId = insertedRequest.rows[0].id;
  }
  await client.query(
    `INSERT INTO purchase_request_lines (tenant_id, application_id, application_version_id, purchase_request_id, material_id, quantity)
     VALUES ($1,$2,$3,$4,$5,2),($1,$2,$3,$4,$6,4)
     ON CONFLICT (tenant_id, application_id, purchase_request_id, material_id) DO NOTHING`,
    [
      scope.tenantId,
      scope.applicationId,
      scope.versionId,
      requestId,
      first.id,
      second.id,
    ],
  );
  const receipt = await client.query<{ id: string }>(
    `SELECT id FROM inventory_receipts WHERE tenant_id=$1 AND application_id=$2 AND purchase_request_id=$3 LIMIT 1`,
    [scope.tenantId, scope.applicationId, requestId],
  );
  let receiptId = receipt.rows[0]?.id;
  if (!receiptId) {
    const insertedReceipt = await client.query<{ id: string }>(
      `INSERT INTO inventory_receipts (tenant_id, application_id, application_version_id, purchase_request_id, approved_by_membership_id, received_by_membership_id)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.versionId,
        requestId,
        memberships.approver,
        memberships.warehouse,
      ],
    );
    receiptId = insertedReceipt.rows[0].id;
  }
  await client.query(
    `INSERT INTO inventory_receipt_lines (tenant_id, application_id, application_version_id, receipt_id, material_id, quantity)
     VALUES ($1,$2,$3,$4,$5,2),($1,$2,$3,$4,$6,4)
     ON CONFLICT (tenant_id, application_id, receipt_id, material_id) DO NOTHING`,
    [
      scope.tenantId,
      scope.applicationId,
      scope.versionId,
      receiptId,
      first.id,
      second.id,
    ],
  );
  return {
    materials: materials.rowCount ?? 0,
    purchaseRequests: 1,
    receipts: 1,
  };
}

async function seedCrm(
  client: PoolClient,
  scope: Scope,
  memberships: Memberships,
): Promise<{ customers: number; contacts: number; opportunities: number }> {
  const customer = await client.query<{ id: string }>(
    `INSERT INTO customers (tenant_id, application_id, application_version_id, customer_code, name, created_by_membership_id)
     VALUES ($1,$2,$3,'KH-DEMO-01','Công ty Demo HPDI',$4)
     ON CONFLICT (tenant_id, application_id, customer_code) DO UPDATE SET name=EXCLUDED.name
     RETURNING id`,
    [scope.tenantId, scope.applicationId, scope.versionId, memberships.sales],
  );
  const customerId = customer.rows[0].id;
  const contact = await client.query(
    `INSERT INTO contacts (tenant_id, application_id, application_version_id, customer_id, name, email, created_by_membership_id)
     SELECT $1,$2,$3,$4,'Nguyễn Văn Demo','contact.demo@example.test',$5
      WHERE NOT EXISTS (SELECT 1 FROM contacts WHERE tenant_id=$1 AND application_id=$2 AND customer_id=$4 AND email='contact.demo@example.test')`,
    [
      scope.tenantId,
      scope.applicationId,
      scope.versionId,
      customerId,
      memberships.sales,
    ],
  );
  await client.query(
    `INSERT INTO opportunities (tenant_id, application_id, application_version_id, customer_id, name, created_by_membership_id, assignee_membership_id, stage)
     SELECT $1,$2,$3,$4,'Cơ hội triển khai HPDI',$5,$5,'new'
      WHERE NOT EXISTS (SELECT 1 FROM opportunities WHERE tenant_id=$1 AND application_id=$2 AND customer_id=$4 AND name='Cơ hội triển khai HPDI')`,
    [
      scope.tenantId,
      scope.applicationId,
      scope.versionId,
      customerId,
      memberships.sales,
    ],
  );
  return {
    customers: customer.rowCount ?? 0,
    contacts: contact.rowCount ?? 0,
    opportunities: 1,
  };
}

async function seedShowcaseErp(
  client: PoolClient,
  scope: Scope,
  members: Memberships,
) {
  const catalog = [
    ['VT-DEMO-04', 'Chuột không dây', 'chiếc'],
    ['VT-DEMO-05', 'Tai nghe họp trực tuyến', 'chiếc'],
    ['VT-DEMO-06', 'Máy in văn phòng', 'chiếc'],
    ['VT-DEMO-07', 'Giấy A4', 'ram'],
    ['VT-DEMO-08', 'Mực in', 'hộp'],
    ['VT-DEMO-09', 'Bàn làm việc', 'chiếc'],
    ['VT-DEMO-10', 'Ghế xoay', 'chiếc'],
  ];
  for (const [sku, name, unit] of catalog) {
    await client.query(
      `INSERT INTO materials (tenant_id, application_id, application_version_id, sku, name, unit, note, created_by_membership_id)
       VALUES ($1,$2,$3,$4,$5,$6,'Dữ liệu giao diện demo',$7)
       ON CONFLICT (tenant_id, application_id, sku) DO NOTHING`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.versionId,
        sku,
        name,
        unit,
        members.buyer,
      ],
    );
  }
  const firstMaterial = await client.query<{ id: string }>(
    `SELECT id FROM materials WHERE tenant_id=$1 AND application_id=$2 AND sku='VT-DEMO-04'`,
    [scope.tenantId, scope.applicationId],
  );
  for (const [key, title, status] of [
    ['purchase-request-demo-draft', 'Mua phụ kiện cho nhân viên mới', 'draft'],
    [
      'purchase-request-demo-submitted',
      'Bổ sung thiết bị phòng họp',
      'submitted',
    ],
    ['purchase-request-demo-rejected', 'Thay mới toàn bộ máy in', 'rejected'],
  ] as const) {
    const existing = await client.query<{ id: string }>(
      `SELECT id FROM business_records WHERE tenant_id=$1 AND application_id=$2 AND data->>'demoKey'=$3 LIMIT 1`,
      [scope.tenantId, scope.applicationId, key],
    );
    let recordId = existing.rows[0]?.id;
    if (!recordId) {
      const record = await client.query<{ id: string }>(
        `INSERT INTO business_records (tenant_id, application_id, application_version_id, requester_membership_id, status, data, submitted_at, completed_at)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8) RETURNING id`,
        [
          scope.tenantId,
          scope.applicationId,
          scope.versionId,
          members.buyer,
          status,
          JSON.stringify({ demoKey: key, title }),
          status === 'draft' ? null : new Date(),
          status === 'rejected' ? new Date() : null,
        ],
      );
      recordId = record.rows[0].id;
    }
    const request = await client.query<{ id: string }>(
      `INSERT INTO purchase_requests (tenant_id, application_id, application_version_id, business_record_id,
         requester_membership_id, approver_membership_id, status, rejection_reason, submitted_at, decided_at)
       SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10 WHERE NOT EXISTS
       (SELECT 1 FROM purchase_requests WHERE tenant_id=$1 AND application_id=$2 AND business_record_id=$4)
       RETURNING id`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.versionId,
        recordId,
        members.buyer,
        status === 'draft' ? null : members.approver,
        status,
        status === 'rejected' ? 'Ngân sách demo chưa được duyệt' : null,
        status === 'draft' ? null : new Date(),
        status === 'rejected' ? new Date() : null,
      ],
    );
    const requestId =
      request.rows[0]?.id ??
      (
        await client.query<{ id: string }>(
          `SELECT id FROM purchase_requests WHERE tenant_id=$1 AND application_id=$2 AND business_record_id=$3`,
          [scope.tenantId, scope.applicationId, recordId],
        )
      ).rows[0].id;
    await client.query(
      `INSERT INTO purchase_request_lines (tenant_id, application_id, application_version_id, purchase_request_id, material_id, quantity)
       VALUES ($1,$2,$3,$4,$5,5)
       ON CONFLICT (tenant_id, application_id, purchase_request_id, material_id) DO NOTHING`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.versionId,
        requestId,
        firstMaterial.rows[0].id,
      ],
    );
  }
}

async function seedShowcaseCrm(
  client: PoolClient,
  scope: Scope,
  members: Memberships,
) {
  const customers = [
    [
      'KH-DEMO-02',
      'Công ty An Phát',
      'Nguyễn Thu Hà',
      'ha.anphat@example.test',
      'Tư vấn phần mềm',
      'qualified',
    ],
    [
      'KH-DEMO-03',
      'Công ty Minh Quang',
      'Trần Minh Khoa',
      'khoa.minhquang@example.test',
      'Triển khai ERP',
      'proposal',
    ],
    [
      'KH-DEMO-04',
      'Công ty Hưng Thịnh',
      'Lê Thảo Vy',
      'vy.hungthinh@example.test',
      'Mở rộng hệ thống',
      'won',
    ],
    [
      'KH-DEMO-05',
      'Cửa hàng Thành Công',
      'Phạm Quốc Bảo',
      'bao.thanhcong@example.test',
      'Quản lý kho',
      'new',
    ],
    [
      'KH-DEMO-06',
      'Công ty Hòa Bình',
      'Đỗ Ngọc Mai',
      'mai.hoabinh@example.test',
      'Tích hợp bán hàng',
      'qualified',
    ],
    [
      'KH-DEMO-07',
      'Công ty Phú Gia',
      'Vũ Gia Huy',
      'huy.phugia@example.test',
      'Quản lý nhân sự',
      'proposal',
    ],
    [
      'KH-DEMO-08',
      'Công ty Đại Dương',
      'Bùi Hải Yến',
      'yen.daiduong@example.test',
      'Báo cáo kinh doanh',
      'won',
    ],
  ] as const;
  for (const [
    code,
    name,
    contactName,
    email,
    opportunityName,
    stage,
  ] of customers) {
    const customer = await client.query<{ id: string }>(
      `INSERT INTO customers (tenant_id, application_id, application_version_id, customer_code, name, created_by_membership_id)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (tenant_id, application_id, customer_code) DO UPDATE SET name=EXCLUDED.name RETURNING id`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.versionId,
        code,
        name,
        members.sales,
      ],
    );
    const customerId = customer.rows[0].id;
    const contactExists = await client.query(
      `SELECT 1 FROM contacts WHERE tenant_id=$1 AND application_id=$2 AND customer_id=$3 AND email=$4`,
      [scope.tenantId, scope.applicationId, customerId, email],
    );
    if (!contactExists.rowCount) {
      await client.query(
        `INSERT INTO contacts (tenant_id, application_id, application_version_id, customer_id, name, email, created_by_membership_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          scope.tenantId,
          scope.applicationId,
          scope.versionId,
          customerId,
          contactName,
          email,
          members.sales,
        ],
      );
    }
    const opportunityExists = await client.query<{ id: string; stage: string }>(
      `SELECT id, stage FROM opportunities WHERE tenant_id=$1 AND application_id=$2 AND customer_id=$3 AND name=$4`,
      [scope.tenantId, scope.applicationId, customerId, opportunityName],
    );
    let opportunityId = opportunityExists.rows[0]?.id;
    if (!opportunityExists.rowCount) {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO opportunities (tenant_id, application_id, application_version_id, customer_id, name, created_by_membership_id, assignee_membership_id, stage)
         VALUES ($1,$2,$3,$4,$5,$6,$6,$7) RETURNING id`,
        [
          scope.tenantId,
          scope.applicationId,
          scope.versionId,
          customerId,
          opportunityName,
          members.sales,
          stage,
        ],
      );
      opportunityId = inserted.rows[0].id;
    }
    if (
      opportunityId &&
      (!opportunityExists.rowCount || opportunityExists.rows[0].stage === stage)
    ) {
      const stages = ['new', 'qualified', 'proposal', 'won'];
      const target = stages.indexOf(stage);
      for (let index = 1; index <= target; index++) {
        await client.query(
          `INSERT INTO opportunity_stage_events (tenant_id, application_id, application_version_id,
             opportunity_id, actor_membership_id, from_stage, to_stage, opportunity_lock_version)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
           ON CONFLICT (tenant_id, application_id, opportunity_id, opportunity_lock_version) DO NOTHING`,
          [
            scope.tenantId,
            scope.applicationId,
            scope.versionId,
            opportunityId,
            members.sales,
            stages[index - 1],
            stages[index],
            index + 1,
          ],
        );
      }
      if (target > 0) {
        await client.query(
          `UPDATE opportunities SET lock_version=$1 WHERE tenant_id=$2 AND application_id=$3 AND id=$4 AND lock_version=1`,
          [target + 1, scope.tenantId, scope.applicationId, opportunityId],
        );
      }
    }
  }
}

interface ShowcaseEmployee {
  id: string;
  employee_code: string;
  full_name: string;
  account_membership_id: string | null;
}

async function seedShowcaseEmployees(
  client: PoolClient,
  scope: Scope,
  members: Memberships,
): Promise<ShowcaseEmployee[]> {
  const people = [
    [
      'NV-DEMO-001',
      'Nguyễn Minh An',
      'Nhân sự',
      'Chuyên viên nhân sự',
      'active',
      members.admin,
    ],
    [
      'NV-DEMO-002',
      'Trần Bình Anh',
      'Kế toán',
      'Kế toán viên',
      'active',
      members.buyer,
    ],
    [
      'NV-DEMO-003',
      'Lê Thu Hà',
      'Kinh doanh',
      'Trưởng nhóm',
      'active',
      members.sales,
    ],
    [
      'NV-DEMO-004',
      'Phạm Quốc Dũng',
      'Vận hành',
      'Nhân viên kho',
      'active',
      members.warehouse,
    ],
    [
      'NV-DEMO-005',
      'Võ Bảo Châu',
      'Nhân sự',
      'Trưởng phòng',
      'active',
      members.approver,
    ],
    [
      'NV-DEMO-006',
      'Đỗ Ngọc Mai',
      'Kế toán',
      'Chuyên viên tiền lương',
      'active',
      null,
    ],
    [
      'NV-DEMO-007',
      'Bùi Gia Huy',
      'Kinh doanh',
      'Nhân viên kinh doanh',
      'active',
      null,
    ],
    [
      'NV-DEMO-008',
      'Hoàng Kim Ngân',
      'Vận hành',
      'Điều phối viên',
      'active',
      null,
    ],
    [
      'NV-DEMO-009',
      'Nguyễn Hải Yến',
      'Nhân sự',
      'Chuyên viên tuyển dụng',
      'on_leave',
      null,
    ],
    [
      'NV-DEMO-010',
      'Trần Đức Long',
      'Kỹ thuật',
      'Kỹ sư hệ thống',
      'suspended',
      null,
    ],
    [
      'NV-DEMO-011',
      'Lê Phương Linh',
      'Kỹ thuật',
      'Chuyên viên hỗ trợ',
      'terminated',
      null,
    ],
    [
      'NV-DEMO-012',
      'Phạm Tuấn Kiệt',
      'Kinh doanh',
      'Nhân viên kinh doanh',
      'active',
      null,
    ],
  ] as const;
  for (const [code, name, department, position, status, account] of people) {
    const approver =
      account === members.admin ? members.approver : members.admin;
    await client.query(
      `INSERT INTO employee_records (tenant_id, application_id, application_version_id, employee_code, full_name,
         work_email, work_phone, department_ref, position_ref, account_membership_id,
         approver_membership_id, employment_status, effective_from, created_by_membership_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,now()-interval '1 year',$13)
       ON CONFLICT (tenant_id, application_id, employee_code) DO NOTHING`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.versionId,
        code,
        name,
        `${code.toLowerCase()}@example.test`,
        `0900000${code.slice(-3)}`,
        department,
        position,
        account,
        approver,
        status,
        members.admin,
      ],
    );
    await client.query(
      `UPDATE employee_records SET work_phone=$1 WHERE tenant_id=$2 AND application_id=$3 AND employee_code=$4 AND work_phone=$5`,
      [
        `0900000${code.slice(-3)}`,
        scope.tenantId,
        scope.applicationId,
        code,
        `090${code.slice(-7)}`,
      ],
    );
  }
  const employees = await client.query<ShowcaseEmployee>(
    `SELECT id, employee_code, full_name, account_membership_id FROM employee_records
     WHERE tenant_id=$1 AND application_id=$2 AND employee_code LIKE 'NV-DEMO-%' ORDER BY employee_code`,
    [scope.tenantId, scope.applicationId],
  );
  for (const employee of employees.rows) {
    const person = people.find(([code]) => code === employee.employee_code);
    if (!person) continue;
    await client.query(
      `INSERT INTO employee_assignments (tenant_id, application_id, employee_id, department_ref, position_ref, effective_from, created_by_membership_id)
       SELECT $1,$2,$3,$4,$5,now()-interval '1 year',$6 WHERE NOT EXISTS
       (SELECT 1 FROM employee_assignments WHERE tenant_id=$1 AND application_id=$2 AND employee_id=$3)`,
      [
        scope.tenantId,
        scope.applicationId,
        employee.id,
        person[2],
        person[3],
        members.admin,
      ],
    );
    if (employee.account_membership_id) {
      await client.query(
        `INSERT INTO employee_membership_links (tenant_id, application_id, employee_id, membership_id, status, linked_at, created_by_membership_id)
         SELECT $1,$2,$3,$4,'linked',now(),$5 WHERE NOT EXISTS
         (SELECT 1 FROM employee_membership_links WHERE tenant_id=$1 AND application_id=$2 AND employee_id=$3 AND status='linked')`,
        [
          scope.tenantId,
          scope.applicationId,
          employee.id,
          employee.account_membership_id,
          members.admin,
        ],
      );
    }
  }
  return employees.rows;
}

const SHOWCASE_PAYROLL_RULE: PayrollRuleDefinition = {
  inputs: ['base_salary', 'work_days', 'standard_days', 'advance'],
  components: [
    {
      code: 'salary_by_days',
      name: 'Lương theo công',
      kind: 'earning',
      formula: 'base_salary * work_days / standard_days',
      rounding: 0,
    },
    {
      code: 'advance_deduct',
      name: 'Trừ tạm ứng',
      kind: 'deduction',
      formula: 'min(advance, salary_by_days)',
      rounding: 0,
    },
  ],
};

function demoMonth(offset: number) {
  const date = new Date();
  const first = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1),
  );
  const last = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  );
  return {
    code: `DEMO-${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, '0')}`,
    name: `Kỳ lương mẫu tháng ${first.getUTCMonth() + 1}/${first.getUTCFullYear()}`,
    start: first.toISOString().slice(0, 10),
    end: last.toISOString().slice(0, 10),
  };
}

async function seedShowcasePayroll(
  client: PoolClient,
  scope: Scope,
  members: Memberships,
  employees: ShowcaseEmployee[],
) {
  const rule = await client.query<{ id: string }>(
    `INSERT INTO payroll_rule_sets (tenant_id, application_id, application_version_id, code, revision, name,
       inputs, components, status, created_by_membership_id, approved_by_membership_id, approved_at)
     VALUES ($1,$2,$3,'DEMO-LUONG',1,'Quy tắc lương MẪU THỬ',$4,$5::jsonb,'approved',$6,$7,now())
     ON CONFLICT (tenant_id, application_id, code, revision) DO UPDATE SET name=EXCLUDED.name RETURNING id`,
    [
      scope.tenantId,
      scope.applicationId,
      scope.versionId,
      SHOWCASE_PAYROLL_RULE.inputs,
      JSON.stringify(SHOWCASE_PAYROLL_RULE.components),
      members.admin,
      members.approver,
    ],
  );
  await client.query(
    `INSERT INTO payroll_rule_sets (tenant_id, application_id, application_version_id, code, revision, name,
       inputs, components, status, created_by_membership_id)
     VALUES ($1,$2,$3,'DEMO-LUONG',2,'Bản nháp điều chỉnh lương MẪU THỬ',$4,$5::jsonb,'draft',$6)
     ON CONFLICT (tenant_id, application_id, code, revision) DO NOTHING`,
    [
      scope.tenantId,
      scope.applicationId,
      scope.versionId,
      SHOWCASE_PAYROLL_RULE.inputs,
      JSON.stringify(SHOWCASE_PAYROLL_RULE.components),
      members.admin,
    ],
  );
  const paidEmployees = employees.filter(
    (row) => Number(row.employee_code.slice(-3)) <= 8,
  );
  for (const offset of [-1, 0]) {
    const month = demoMonth(offset);
    const period = await client.query<{ id: string }>(
      `INSERT INTO payroll_periods (tenant_id, application_id, application_version_id, code, name,
         start_date, end_date, created_by_membership_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (tenant_id, application_id, code) DO UPDATE SET name=EXCLUDED.name RETURNING id`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.versionId,
        month.code,
        month.name,
        month.start,
        month.end,
        members.admin,
      ],
    );
    const periodId = period.rows[0].id;
    const batchExisting = await client.query<{ id: string }>(
      `SELECT id FROM payroll_input_batches WHERE tenant_id=$1 AND application_id=$2 AND period_id=$3 AND source_ref=$4 LIMIT 1`,
      [scope.tenantId, scope.applicationId, periodId, 'showcase-manual-v1'],
    );
    let batchId = batchExisting.rows[0]?.id;
    if (!batchId) {
      const checksum = createHash('sha256')
        .update(`${month.code}:showcase-manual-v1`)
        .digest('hex');
      const batch = await client.query<{ id: string }>(
        `INSERT INTO payroll_input_batches (tenant_id, application_id, period_id, source_type,
           source_ref, source_revision, checksum, line_count, created_by_membership_id)
         VALUES ($1,$2,$3,'manual','showcase-manual-v1','1',$4,$5,$6) RETURNING id`,
        [
          scope.tenantId,
          scope.applicationId,
          periodId,
          checksum,
          paidEmployees.length,
          members.admin,
        ],
      );
      batchId = batch.rows[0].id;
    }
    const computed = paidEmployees.map((employee, index) => {
      const values = {
        base_salary: String(10000000 + index * 1500000),
        work_days:
          offset === 0 && index === 7 ? undefined : String(20 + (index % 3)),
        standard_days: '22',
        advance: index % 3 === 0 ? '500000' : '0',
      };
      const usable = Object.fromEntries(
        Object.entries(values).filter(([, value]) => value !== undefined),
      ) as Record<string, string>;
      return {
        employee,
        values: usable,
        result: computeLine(SHOWCASE_PAYROLL_RULE, usable),
      };
    });
    for (const { employee, values } of computed) {
      await client.query(
        `INSERT INTO payroll_input_lines (tenant_id, application_id, batch_id, employee_record_id,
           employee_code, full_name, membership_id, input_values)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)
         ON CONFLICT (tenant_id, application_id, batch_id, employee_record_id) DO NOTHING`,
        [
          scope.tenantId,
          scope.applicationId,
          batchId,
          employee.id,
          employee.employee_code,
          employee.full_name,
          employee.account_membership_id,
          JSON.stringify(values),
        ],
      );
    }
    const runExisting = await client.query<{ id: string }>(
      `SELECT id FROM payroll_runs WHERE tenant_id=$1 AND application_id=$2 AND period_id=$3 AND run_no=1`,
      [scope.tenantId, scope.applicationId, periodId],
    );
    let runId = runExisting.rows[0]?.id;
    if (!runId) {
      const total = (field: 'gross' | 'deductions' | 'net') =>
        computed
          .reduce((sum, line) => sum + Number(line.result[field] ?? 0), 0)
          .toFixed(4);
      const inputHash = createHash('sha256')
        .update(`${rule.rows[0].id}:${batchId}`)
        .digest('hex');
      const run = await client.query<{ id: string }>(
        `INSERT INTO payroll_runs (tenant_id, application_id, application_version_id, period_id, run_no,
           rule_set_id, input_batch_id, input_hash, status, line_count, blocked_count,
           total_gross, total_deductions, total_net, created_by_membership_id,
           submitted_by_membership_id, submitted_at, decided_by_membership_id, decided_at)
         VALUES ($1,$2,$3,$4,1,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`,
        [
          scope.tenantId,
          scope.applicationId,
          scope.versionId,
          periodId,
          rule.rows[0].id,
          batchId,
          inputHash,
          offset === -1 ? 'approved' : 'draft',
          paidEmployees.length,
          computed.filter((line) => line.result.status === 'blocked').length,
          total('gross'),
          total('deductions'),
          total('net'),
          members.admin,
          offset === -1 ? members.admin : null,
          offset === -1 ? new Date() : null,
          offset === -1 ? members.approver : null,
          offset === -1 ? new Date() : null,
        ],
      );
      runId = run.rows[0].id;
    }
    for (const { employee, result } of computed) {
      await client.query(
        `INSERT INTO payroll_lines (tenant_id, application_id, run_id, employee_record_id, employee_code,
           full_name, membership_id, status, error_code, components, gross, deductions, net)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13)
         ON CONFLICT (tenant_id, application_id, run_id, employee_record_id) DO NOTHING`,
        [
          scope.tenantId,
          scope.applicationId,
          runId,
          employee.id,
          employee.employee_code,
          employee.full_name,
          employee.account_membership_id,
          result.status,
          result.errorCode,
          JSON.stringify(result.components),
          result.gross,
          result.deductions,
          result.net,
        ],
      );
    }
    if (offset === -1) {
      await client.query(
        `UPDATE payroll_periods SET status='closed', closed_run_id=$1 WHERE tenant_id=$2 AND application_id=$3 AND id=$4 AND status='open'`,
        [runId, scope.tenantId, scope.applicationId, periodId],
      );
    }
  }
}

async function seedShowcaseAttendance(
  client: PoolClient,
  scope: Scope,
  members: Memberships,
  employees: ShowcaseEmployee[],
) {
  const linked = employees.filter((row) => row.account_membership_id);
  const date = new Date();
  const utcDay = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
  for (const offset of [-1, 0, 1]) {
    const day = new Date(utcDay);
    day.setUTCDate(day.getUTCDate() + offset);
    const label = day.toISOString().slice(0, 10);
    const start = `${label}T01:00:00.000Z`;
    const end = `${label}T09:00:00.000Z`;
    const shiftExisting = await client.query<{ id: string }>(
      `SELECT id FROM attendance_shifts WHERE tenant_id=$1 AND application_id=$2 AND name=$3 AND starts_at=$4`,
      [scope.tenantId, scope.applicationId, `Ca hành chính ${label}`, start],
    );
    let shiftId = shiftExisting.rows[0]?.id;
    if (!shiftId) {
      const shift = await client.query<{ id: string }>(
        `INSERT INTO attendance_shifts (tenant_id, application_id, application_version_id,
           name, time_zone, starts_at, ends_at, created_by_membership_id)
         VALUES ($1,$2,$3,$4,'Asia/Ho_Chi_Minh',$5,$6,$7) RETURNING id`,
        [
          scope.tenantId,
          scope.applicationId,
          scope.versionId,
          `Ca hành chính ${label}`,
          start,
          end,
          members.admin,
        ],
      );
      shiftId = shift.rows[0].id;
    }
    for (const employee of linked) {
      await client.query(
        `INSERT INTO attendance_assignments (tenant_id, application_id, application_version_id,
           shift_id, source_application_id, employee_id, source_version, source_grant_id,
           starts_at, ends_at, created_by_membership_id)
         SELECT $1,$2,$3,$4,$2,$5,1,$2,$6,$7,$8 WHERE NOT EXISTS
         (SELECT 1 FROM attendance_assignments WHERE tenant_id=$1 AND application_id=$2 AND shift_id=$4 AND employee_id=$5)`,
        [
          scope.tenantId,
          scope.applicationId,
          scope.versionId,
          shiftId,
          employee.id,
          start,
          end,
          members.admin,
        ],
      );
      if (offset > 0) continue;
      for (const [kind, eventAt] of [
        ['in', start],
        ['out', end],
      ] as const) {
        if (offset === 0 && kind === 'out' && Date.now() < Date.parse(eventAt))
          continue;
        await client.query(
          `INSERT INTO attendance_events (tenant_id, application_id, application_version_id,
             source_application_id, employee_id, kind, source, source_key, event_at, created_by_membership_id)
           VALUES ($1,$2,$3,$2,$4,$5,'manual',$6,$7,$8)
           ON CONFLICT (tenant_id, application_id, source, source_key) DO NOTHING`,
          [
            scope.tenantId,
            scope.applicationId,
            scope.versionId,
            employee.id,
            kind,
            `showcase:${label}:${employee.employee_code}:${kind}`,
            eventAt,
            employee.account_membership_id,
          ],
        );
      }
    }
  }
  const requestCases = [
    ['NV-DEMO-002', 'leave', 'draft', 'Đơn nghỉ phép mẫu đang soạn'],
    ['NV-DEMO-003', 'overtime', 'submitted', 'Đăng ký làm thêm giờ mẫu'],
    [
      'NV-DEMO-004',
      'correction',
      'approved',
      'Điều chỉnh giờ vào do quên chấm công',
    ],
    [
      'NV-DEMO-005',
      'leave',
      'rejected',
      'Đơn nghỉ phép mẫu không đủ điều kiện',
    ],
  ] as const;
  const requestStart = new Date(utcDay);
  requestStart.setUTCDate(requestStart.getUTCDate() - 1);
  requestStart.setUTCHours(1);
  const requestEnd = new Date(requestStart.getTime() + 8 * 60 * 60 * 1000);
  for (const [code, type, status, reason] of requestCases) {
    const employee = linked.find((row) => row.employee_code === code);
    if (!employee?.account_membership_id) continue;
    const approver =
      employee.account_membership_id === members.approver
        ? members.admin
        : members.approver;
    const existing = await client.query(
      `SELECT 1 FROM attendance_requests WHERE tenant_id=$1 AND application_id=$2 AND employee_id=$3 AND reason=$4`,
      [scope.tenantId, scope.applicationId, employee.id, reason],
    );
    if (!existing.rowCount)
      await client.query(
        `INSERT INTO attendance_requests (tenant_id, application_id, application_version_id,
         source_application_id, employee_id, type, status, starts_at, ends_at, reason,
         created_by_membership_id, approver_membership_id, decided_by_membership_id,
         decided_at, decision_reason)
       VALUES ($1,$2,$3,$2,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [
          scope.tenantId,
          scope.applicationId,
          scope.versionId,
          employee.id,
          type,
          status,
          requestStart,
          requestEnd,
          reason,
          employee.account_membership_id,
          approver,
          ['approved', 'rejected'].includes(status) ? approver : null,
          ['approved', 'rejected'].includes(status) ? new Date() : null,
          status === 'rejected' ? 'Chưa đủ chứng từ minh họa' : null,
        ],
      );
    if (status !== 'draft') {
      const saved = await client.query<{ id: string }>(
        `SELECT id FROM attendance_requests WHERE tenant_id=$1 AND application_id=$2 AND employee_id=$3 AND reason=$4`,
        [scope.tenantId, scope.applicationId, employee.id, reason],
      );
      const requestId = saved.rows[0].id;
      const transitions =
        status === 'submitted'
          ? [['draft', 'submitted', employee.account_membership_id, null]]
          : [
              ['draft', 'submitted', employee.account_membership_id, null],
              [
                'submitted',
                status,
                approver,
                status === 'rejected' ? 'Chưa đủ chứng từ minh họa' : null,
              ],
            ];
      for (const [index, [from, to, actor, note]] of transitions.entries()) {
        const history = await client.query(
          `SELECT 1 FROM attendance_request_history WHERE tenant_id=$1 AND application_id=$2 AND request_id=$3 AND to_status=$4`,
          [scope.tenantId, scope.applicationId, requestId, to],
        );
        if (!history.rowCount) {
          await client.query(
            `INSERT INTO attendance_request_history (tenant_id, application_id, request_id,
               from_status, to_status, actor_membership_id, reason, lock_version)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [
              scope.tenantId,
              scope.applicationId,
              requestId,
              from,
              to,
              actor,
              note,
              index + 2,
            ],
          );
        }
      }
      await client.query(
        `UPDATE attendance_requests SET lock_version=$1 WHERE tenant_id=$2 AND application_id=$3 AND id=$4 AND lock_version=1`,
        [
          transitions.length + 1,
          scope.tenantId,
          scope.applicationId,
          requestId,
        ],
      );
    }
  }
  const month = demoMonth(0);
  await client.query(
    `INSERT INTO attendance_periods (tenant_id, application_id, application_version_id,
       starts_at, ends_at, time_zone, rule_version, created_by_membership_id)
     VALUES ($1,$2,$3,$4,$5,'Asia/Ho_Chi_Minh','demo-v1',$6)
     ON CONFLICT (tenant_id, application_id, starts_at, ends_at) DO NOTHING`,
    [
      scope.tenantId,
      scope.applicationId,
      scope.versionId,
      `${month.start}T00:00:00.000Z`,
      new Date(Date.parse(`${month.end}T00:00:00.000Z`) + 86400000),
      members.admin,
    ],
  );
}

export async function runDemoDataSeed(
  options: RunDemoDataSeedOptions = {},
): Promise<DemoDataSeedSummary> {
  const env = options.env ?? process.env;
  assertDemoDataAllowed(env);
  const dryRun = options.dryRun ?? false;
  const pool = options.pool ?? new Pool(getDatabaseConfig());
  const client = await pool.connect();
  let stage = 'base';
  try {
    await client.query('BEGIN');
    const tenant = requiredEnv(env, 'DEMO_DATA_TENANT_SLUG', DEFAULTS.tenant);
    const tenantRow = await client.query<{ id: string }>(
      "SELECT id FROM tenants WHERE slug=$1 AND status='active'",
      [tenant],
    );
    if (!tenantRow.rows[0])
      throw new Error(`Active tenant not found: ${tenant}`);
    const memberships = await resolveMemberships(client, tenant, env);
    const erpApp = requiredEnv(env, 'DEMO_DATA_ERP_APP_KEY', DEFAULTS.erpApp);
    const crmApp = requiredEnv(env, 'DEMO_DATA_CRM_APP_KEY', DEFAULTS.crmApp);
    const erp = await ensureApplication(
      client,
      tenantRow.rows[0].id,
      memberships.admin,
      {
        ...ERP_DEFINITION,
        appKey: erpApp,
      },
      [
        { roleCode: 'buyer', membershipId: memberships.buyer },
        { roleCode: 'approver', membershipId: memberships.approver },
        { roleCode: 'warehouse', membershipId: memberships.warehouse },
      ],
    );
    const crm = await ensureApplication(
      client,
      tenantRow.rows[0].id,
      memberships.admin,
      {
        ...CRM_DEFINITION,
        appKey: crmApp,
      },
      [{ roleCode: 'sales', membershipId: memberships.sales }],
    );
    const tenantB = await resolveTenantBMemberships(client, env);
    await ensureApplication(
      client,
      tenantB.tenantId,
      tenantB.admin,
      { ...CRM_DEFINITION, appKey: 'crm-b', name: 'CRM Demo B' },
      [{ roleCode: 'sales', membershipId: tenantB.sales }],
    );
    const erpSummary = await seedErp(client, erp, memberships);
    const crmSummary = await seedCrm(client, crm, memberships);
    let showcase: Partial<DemoDataSeedSummary> = {};
    if (options.showcase) {
      stage = 'ERP showcase';
      await seedShowcaseErp(client, erp, memberships);
      stage = 'CRM showcase';
      await seedShowcaseCrm(client, crm, memberships);
      stage = 'HR application';
      const hr = await ensureApplication(
        client,
        tenantRow.rows[0].id,
        memberships.admin,
        HR_DEFINITION,
        [
          { roleCode: 'hr_manager', membershipId: memberships.admin },
          { roleCode: 'payroll_maker', membershipId: memberships.buyer },
          { roleCode: 'payroll_approver', membershipId: memberships.approver },
          ...(attendanceRuntimeEnabled()
            ? [
                {
                  roleCode: 'attendance_employee',
                  membershipId: memberships.buyer,
                },
                {
                  roleCode: 'attendance_employee',
                  membershipId: memberships.approver,
                },
                {
                  roleCode: 'attendance_employee',
                  membershipId: memberships.sales,
                },
                {
                  roleCode: 'attendance_employee',
                  membershipId: memberships.warehouse,
                },
              ]
            : []),
        ],
      );
      stage = 'employees';
      const employees = await seedShowcaseEmployees(client, hr, memberships);
      stage = 'payroll';
      await seedShowcasePayroll(client, hr, memberships, employees);
      if (attendanceRuntimeEnabled()) {
        stage = 'attendance';
        await seedShowcaseAttendance(client, hr, memberships, employees);
      }
      stage = 'summary';
      const count = async (table: string, scope: Scope): Promise<number> => {
        const result = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM ${table} WHERE tenant_id=$1 AND application_id=$2`,
          [scope.tenantId, scope.applicationId],
        );
        return Number(result.rows[0].count);
      };
      showcase = {
        application: `${erpApp} + ${crmApp} + ${HR_DEFINITION.appKey}`,
        materials: await count('materials', erp),
        purchaseRequests: await count('purchase_requests', erp),
        receipts: await count('inventory_receipts', erp),
        customers: await count('customers', crm),
        contacts: await count('contacts', crm),
        opportunities: await count('opportunities', crm),
        employees: await count('employee_records', hr),
        payrollPeriods: await count('payroll_periods', hr),
        attendanceShifts: attendanceRuntimeEnabled()
          ? await count('attendance_shifts', hr)
          : 0,
      };
    }
    if (dryRun) await client.query('ROLLBACK');
    else await client.query('COMMIT');
    return {
      dryRun,
      tenant,
      application: `${erpApp} + ${crmApp}`,
      version: erp.version,
      ...erpSummary,
      ...crmSummary,
      ...showcase,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    if (options.showcase && error instanceof Error) {
      throw new Error(`Demo showcase ${stage}: ${error.message}`, {
        cause: error,
      });
    }
    throw error;
  } finally {
    client.release();
    if (!options.pool) await pool.end();
  }
}

export function formatDemoDataSummary(summary: DemoDataSeedSummary): string {
  return [
    `Demo data ${summary.dryRun ? 'dry-run' : 'seeded'} for ${summary.tenant}`,
    `apps: ${summary.application}; published ERP version: ${summary.version}`,
    `materials=${summary.materials}, purchase_requests=${summary.purchaseRequests}, receipts=${summary.receipts}, customers=${summary.customers}, contacts=${summary.contacts}, opportunities=${summary.opportunities}${summary.employees === undefined ? '' : `, employees=${summary.employees}, payroll_periods=${summary.payrollPeriods}, attendance_shifts=${summary.attendanceShifts}`}`,
  ].join('\n');
}
