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
import { getDatabaseConfig } from '../../database/database.config';
import { builderJsonChecksum } from '../../builder/builder-checksum';
import { CATALOG_VERSION } from '../../catalog/catalog.types';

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
}

export interface RunDemoDataSeedOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly dryRun?: boolean;
  readonly pool?: Pool;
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
  readonly startingPoint: 'erp' | 'crm';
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

export async function runDemoDataSeed(
  options: RunDemoDataSeedOptions = {},
): Promise<DemoDataSeedSummary> {
  const env = options.env ?? process.env;
  assertDemoDataAllowed(env);
  const dryRun = options.dryRun ?? false;
  const pool = options.pool ?? new Pool(getDatabaseConfig());
  const client = await pool.connect();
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
    if (dryRun) await client.query('ROLLBACK');
    else await client.query('COMMIT');
    return {
      dryRun,
      tenant,
      application: `${erpApp} + ${crmApp}`,
      version: erp.version,
      ...erpSummary,
      ...crmSummary,
    };
  } catch (error) {
    await client.query('ROLLBACK');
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
    `materials=${summary.materials}, purchase_requests=${summary.purchaseRequests}, receipts=${summary.receipts}, customers=${summary.customers}, contacts=${summary.contacts}, opportunities=${summary.opportunities}`,
  ].join('\n');
}
