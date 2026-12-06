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
  buyer: string;
  approver: string;
  warehouse: string;
  sales: string;
}

const DEFAULTS = {
  tenant: 'demo_a',
  erpApp: 'erp-a',
  crmApp: 'crm-a',
  buyer: 'buyer.a@example.test',
  approver: 'approver.a@example.test',
  warehouse: 'warehouse.a@example.test',
  sales: 'sales.a@example.test',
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

async function resolveScope(
  client: PoolClient,
  tenantSlug: string,
  appKey: string,
): Promise<Scope> {
  const result = await client.query<Scope>(
    `SELECT t.id AS "tenantId", a.id AS "applicationId",
            av.id AS "versionId", av.version
       FROM tenants t
       JOIN applications a ON a.tenant_id = t.id AND a.app_key = $2
       JOIN application_versions av
         ON av.tenant_id = t.id AND av.application_id = a.id
        AND av.status = 'published'
      WHERE t.slug = $1 AND t.status = 'active'
      ORDER BY av.version DESC
      LIMIT 1`,
    [tenantSlug, appKey],
  );
  if (!result.rows[0]) {
    throw new Error(
      `Published app not found for tenant=${tenantSlug}, app=${appKey}. Publish it before seeding demo data.`,
    );
  }
  return result.rows[0];
}

async function resolveMemberships(
  client: PoolClient,
  tenantSlug: string,
  env: NodeJS.ProcessEnv,
): Promise<Memberships> {
  const emails = {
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
    buyer: byEmail.get(emails.buyer)!,
    approver: byEmail.get(emails.approver)!,
    warehouse: byEmail.get(emails.warehouse)!,
    sales: byEmail.get(emails.sales)!,
  };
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
    const erpApp = requiredEnv(env, 'DEMO_DATA_ERP_APP_KEY', DEFAULTS.erpApp);
    const crmApp = requiredEnv(env, 'DEMO_DATA_CRM_APP_KEY', DEFAULTS.crmApp);
    const erp = await resolveScope(client, tenant, erpApp);
    const crm = await resolveScope(client, tenant, crmApp);
    const memberships = await resolveMemberships(client, tenant, env);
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
