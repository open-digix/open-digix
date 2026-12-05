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

import { randomUUID } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
import { getDatabaseConfig } from './database.config';
import { migrationChecksum } from './migration-runner';
import { migrations } from './migrations';

const REQUIRED_TABLES = [
  'app_membership_roles',
  'app_share_record_ids',
  'app_shares',
  'application_versions',
  'application_role_permissions',
  'application_roles',
  'applications',
  'audit_logs',
  'builder_draft_revisions',
  'builder_revision_sources',
  'builder_source_files',
  'builder_source_revisions',
  'business_records',
  'contacts',
  'customers',
  'identity_users',
  'idempotency_keys',
  'employee_records',
  'inventory_receipt_lines',
  'inventory_receipts',
  'membership_roles',
  'materials',
  'opportunities',
  'opportunity_stage_events',
  'purchase_request_lines',
  'purchase_requests',
  'schema_migrations',
  'stored_files',
  'tenant_memberships',
  'tenant_roles',
  'tenants',
  'workflow_instances',
  'workflow_tasks',
] as const;

interface DatabaseError extends Error {
  code?: string;
  constraint?: string;
}

export interface SchemaVerificationResult {
  requiredTableCount: number;
  rejectedCrossTenantCases: string[];
  rejectedIntegrityCases: string[];
  rollbackConfirmed: boolean;
}

function asDatabaseError(error: unknown): DatabaseError {
  if (error instanceof Error) {
    return error;
  }

  return new Error(String(error));
}

async function expectForeignKeyViolation(
  client: PoolClient,
  savepointNumber: number,
  caseName: string,
  sql: string,
  values: unknown[],
  expectedConstraint?: string,
): Promise<void> {
  const savepoint = `verify_case_${savepointNumber}`;
  await client.query(`SAVEPOINT ${savepoint}`);

  try {
    await client.query(sql, values);
  } catch (error) {
    const databaseError = asDatabaseError(error);
    await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
    await client.query(`RELEASE SAVEPOINT ${savepoint}`);

    if (databaseError.code !== '23503') {
      throw new Error(
        `${caseName} failed with PostgreSQL code ${databaseError.code ?? 'unknown'} instead of foreign_key_violation`,
        { cause: databaseError },
      );
    }

    if (expectedConstraint && databaseError.constraint !== expectedConstraint) {
      throw new Error(
        `${caseName} failed with constraint ${databaseError.constraint ?? 'unknown'} instead of ${expectedConstraint}`,
        { cause: databaseError },
      );
    }

    return;
  }

  await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
  await client.query(`RELEASE SAVEPOINT ${savepoint}`);
  throw new Error(`${caseName} unexpectedly allowed a cross-tenant reference`);
}

async function expectUniqueViolation(
  client: PoolClient,
  savepointNumber: number,
  caseName: string,
  sql: string,
  values: unknown[],
): Promise<void> {
  const savepoint = `verify_unique_case_${savepointNumber}`;
  await client.query(`SAVEPOINT ${savepoint}`);

  try {
    await client.query(sql, values);
  } catch (error) {
    const databaseError = asDatabaseError(error);
    await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
    await client.query(`RELEASE SAVEPOINT ${savepoint}`);

    if (databaseError.code !== '23505') {
      throw new Error(
        `${caseName} failed with PostgreSQL code ${databaseError.code ?? 'unknown'} instead of unique_violation`,
        { cause: databaseError },
      );
    }

    return;
  }

  await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
  await client.query(`RELEASE SAVEPOINT ${savepoint}`);
  throw new Error(`${caseName} unexpectedly allowed a duplicate value`);
}

async function expectCheckViolation(
  client: PoolClient,
  savepointNumber: number,
  caseName: string,
  sql: string,
  values: unknown[],
): Promise<void> {
  const savepoint = `verify_check_case_${savepointNumber}`;
  await client.query(`SAVEPOINT ${savepoint}`);

  try {
    await client.query(sql, values);
  } catch (error) {
    const databaseError = asDatabaseError(error);
    await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
    await client.query(`RELEASE SAVEPOINT ${savepoint}`);

    if (databaseError.code !== '23514') {
      throw new Error(
        `${caseName} failed with PostgreSQL code ${databaseError.code ?? 'unknown'} instead of check_violation`,
        { cause: databaseError },
      );
    }

    return;
  }

  await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
  await client.query(`RELEASE SAVEPOINT ${savepoint}`);
  throw new Error(`${caseName} unexpectedly allowed an invalid value`);
}

async function verifyRequiredTables(client: PoolClient): Promise<void> {
  const result = await client.query<{ tablename: string }>(`
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
    ORDER BY tablename
  `);
  const existing = new Set(result.rows.map((row) => row.tablename));
  const missing = REQUIRED_TABLES.filter((table) => !existing.has(table));

  if (missing.length > 0) {
    throw new Error(`Missing required database tables: ${missing.join(', ')}`);
  }
}

async function verifyMigrationChecksum(client: PoolClient): Promise<void> {
  for (const migration of migrations) {
    const result = await client.query<{ checksum: string }>(
      'SELECT checksum FROM schema_migrations WHERE id = $1',
      [migration.id],
    );

    if (result.rowCount !== 1) {
      throw new Error(`Migration ${migration.id} is not applied`);
    }

    const expected = migrationChecksum(migration.sql);
    if (result.rows[0].checksum.trim() !== expected) {
      throw new Error(`Migration ${migration.id} checksum mismatch`);
    }
  }
}

export async function verifySchema(
  pool?: Pool,
): Promise<SchemaVerificationResult> {
  const activePool = pool ?? new Pool(getDatabaseConfig());
  const ownsPool = pool === undefined;
  const client = await activePool.connect();
  let transactionOpen = false;

  const tenantAlphaId = randomUUID();
  const tenantBetaId = randomUUID();
  const userAlphaId = randomUUID();
  const userBetaId = randomUUID();
  const membershipAlphaId = randomUUID();
  const membershipBetaId = randomUUID();
  const roleAlphaId = randomUUID();
  const roleBetaId = randomUUID();
  const applicationRoleAlphaId = randomUUID();
  const applicationRoleBetaId = randomUUID();
  const applicationAlphaId = randomUUID();
  const applicationBetaId = randomUUID();
  const applicationSecondaryAlphaId = randomUUID();
  const applicationVersionAlphaId = randomUUID();
  const applicationVersionBetaId = randomUUID();
  const applicationVersionSecondaryAlphaId = randomUUID();
  const applicationVersionAlphaV2Id = randomUUID();
  const sourceRevisionAlphaId = randomUUID();
  const draftRevisionAlphaId = randomUUID();
  const recordAlphaId = randomUUID();
  const recordSecondaryAlphaId = randomUUID();
  const purchaseRequestApplicationVersionMismatchRecordId = randomUUID();
  const purchaseRequestVersionMismatchRecordId = randomUUID();
  const invalidPurchaseRequestStatusRecordId = randomUUID();
  const rejectedPurchaseRequestRecordId = randomUUID();
  const workflowAlphaId = randomUUID();
  const materialAlphaId = randomUUID();
  const purchaseRequestAlphaId = randomUUID();
  const purchaseRequestLineAlphaId = randomUUID();
  const receiptAlphaId = randomUUID();
  const receiptLineAlphaId = randomUUID();
  const customerAlphaId = randomUUID();
  const customerSecondaryAlphaId = randomUUID();
  const contactAlphaId = randomUUID();
  const opportunityAlphaId = randomUUID();
  const appShareAlphaId = randomUUID();
  const appShareSecondaryId = randomUUID();
  const rejectedCrossTenantCases: string[] = [];
  const rejectedIntegrityCases: string[] = [];

  try {
    await verifyRequiredTables(client);
    await verifyMigrationChecksum(client);

    await client.query('BEGIN');
    transactionOpen = true;

    await client.query(
      `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, $3), ($4, $5, $6)`,
      [
        tenantAlphaId,
        `verify-alpha-${tenantAlphaId.slice(0, 8)}`,
        'Verification Alpha',
        tenantBetaId,
        `verify-beta-${tenantBetaId.slice(0, 8)}`,
        'Verification Beta',
      ],
    );
    await client.query(
      `INSERT INTO identity_users
        (id, identity_issuer, identity_subject, display_name)
       VALUES ($1, $2, $3, $4), ($5, $2, $6, $7)`,
      [
        userAlphaId,
        'https://verification.invalid',
        `alpha-${userAlphaId}`,
        'Verification Alpha User',
        userBetaId,
        `beta-${userBetaId}`,
        'Verification Beta User',
      ],
    );
    await client.query(
      `INSERT INTO tenant_memberships (id, tenant_id, user_id)
       VALUES ($1, $2, $3), ($4, $5, $6)`,
      [
        membershipAlphaId,
        tenantAlphaId,
        userAlphaId,
        membershipBetaId,
        tenantBetaId,
        userBetaId,
      ],
    );
    await client.query(
      `INSERT INTO tenant_roles (id, tenant_id, code, name)
       VALUES ($1, $2, 'employee', 'Employee'),
              ($3, $4, 'employee', 'Employee')`,
      [roleAlphaId, tenantAlphaId, roleBetaId, tenantBetaId],
    );
    await client.query(
      `INSERT INTO membership_roles (tenant_id, membership_id, role_id)
       VALUES ($1, $2, $3)`,
      [tenantAlphaId, membershipAlphaId, roleAlphaId],
    );
    await client.query(
      `INSERT INTO applications (id, tenant_id, app_key, name)
       VALUES ($1, $2, 'verification_app', 'Verification App')`,
      [applicationAlphaId, tenantAlphaId],
    );
    await client.query(
      `INSERT INTO applications (id, tenant_id, app_key, name)
       VALUES ($1, $2, 'verification_beta_app', 'Verification Beta App')`,
      [applicationBetaId, tenantBetaId],
    );
    await client.query(
      `INSERT INTO applications (id, tenant_id, app_key, name)
       VALUES ($1, $2, 'verification_secondary_app', 'Verification Secondary App')`,
      [applicationSecondaryAlphaId, tenantAlphaId],
    );
    await client.query(
      `INSERT INTO application_roles (
         id,
         tenant_id,
         application_id,
         code,
         name,
         is_system
       ) VALUES ($1, $2, $3, 'designer', 'Designer', true)`,
      [applicationRoleAlphaId, tenantAlphaId, applicationAlphaId],
    );
    await client.query(
      `INSERT INTO application_role_permissions (
         tenant_id,
         application_id,
         role_id,
         permission
       ) VALUES ($1, $2, $3, 'app.draft.read')`,
      [tenantAlphaId, applicationAlphaId, applicationRoleAlphaId],
    );
    await client.query(
      `INSERT INTO app_membership_roles (
         tenant_id,
         application_id,
         membership_id,
         role_id,
         assigned_by_membership_id
       ) VALUES ($1, $2, $3, $4, $3)`,
      [
        tenantAlphaId,
        applicationAlphaId,
        membershipAlphaId,
        applicationRoleAlphaId,
      ],
    );
    await client.query(
      `INSERT INTO application_versions (
        id,
        tenant_id,
        application_id,
        version,
        schema_version,
        definition,
        definition_checksum,
        created_by_membership_id
      ) VALUES ($1, $2, $3, 1, '1.0', $4::jsonb, $5, $6)`,
      [
        applicationVersionAlphaId,
        tenantAlphaId,
        applicationAlphaId,
        JSON.stringify({ name: 'verification' }),
        'a'.repeat(64),
        membershipAlphaId,
      ],
    );
    await client.query(
      `INSERT INTO application_versions (
        id,
        tenant_id,
        application_id,
        version,
        schema_version,
        definition,
        definition_checksum,
        created_by_membership_id
      ) VALUES ($1, $2, $3, 1, '1.0', $4::jsonb, $5, $6)`,
      [
        applicationVersionBetaId,
        tenantBetaId,
        applicationBetaId,
        JSON.stringify({ name: 'verification beta' }),
        'b'.repeat(64),
        membershipBetaId,
      ],
    );
    await client.query(
      `INSERT INTO application_versions (
        id,
        tenant_id,
        application_id,
        version,
        schema_version,
        definition,
        definition_checksum,
        created_by_membership_id
      ) VALUES ($1, $2, $3, 1, '1.0', $4::jsonb, $5, $6)`,
      [
        applicationVersionSecondaryAlphaId,
        tenantAlphaId,
        applicationSecondaryAlphaId,
        JSON.stringify({ name: 'verification secondary' }),
        'c'.repeat(64),
        membershipAlphaId,
      ],
    );
    await client.query(
      `INSERT INTO application_versions (
        id,
        tenant_id,
        application_id,
        version,
        schema_version,
        definition,
        definition_checksum,
        created_by_membership_id
      ) VALUES ($1, $2, $3, 2, '1.0', $4::jsonb, $5, $6)`,
      [
        applicationVersionAlphaV2Id,
        tenantAlphaId,
        applicationAlphaId,
        JSON.stringify({ name: 'verification v2' }),
        'e'.repeat(64),
        membershipAlphaId,
      ],
    );
    await client.query(
      `INSERT INTO builder_source_revisions (
        id,
        tenant_id,
        application_id,
        revision_no,
        sections,
        segments,
        created_by_membership_id
      ) VALUES ($1, $2, $3, 1, $4::jsonb, $5::jsonb, $6)`,
      [
        sourceRevisionAlphaId,
        tenantAlphaId,
        applicationAlphaId,
        JSON.stringify({ goal: 'Verify Builder persistence' }),
        JSON.stringify([{ id: 'verify-segment', section: 'goal' }]),
        membershipAlphaId,
      ],
    );
    await client.query(
      `INSERT INTO builder_draft_revisions (
        id,
        tenant_id,
        application_id,
        application_version_id,
        revision_no,
        definition,
        design_metadata,
        snapshot_checksum,
        created_by_membership_id
      ) VALUES ($1, $2, $3, $4, 1, $5::jsonb, $6::jsonb, $7, $8)`,
      [
        draftRevisionAlphaId,
        tenantAlphaId,
        applicationAlphaId,
        applicationVersionAlphaId,
        JSON.stringify({ name: 'verification' }),
        JSON.stringify({ sourceMappings: [], openIssues: [] }),
        'd'.repeat(64),
        membershipAlphaId,
      ],
    );
    await client.query(
      `INSERT INTO builder_revision_sources (
        tenant_id,
        application_id,
        application_version_id,
        revision_id,
        source_revision_id
      ) VALUES ($1, $2, $3, $4, $5)`,
      [
        tenantAlphaId,
        applicationAlphaId,
        applicationVersionAlphaId,
        draftRevisionAlphaId,
        sourceRevisionAlphaId,
      ],
    );
    await client.query(
      `UPDATE application_versions
       SET current_revision_id = $1
       WHERE tenant_id = $2 AND application_id = $3 AND id = $4`,
      [
        draftRevisionAlphaId,
        tenantAlphaId,
        applicationAlphaId,
        applicationVersionAlphaId,
      ],
    );
    await client.query(
      `INSERT INTO business_records (
        id,
        tenant_id,
        application_id,
        application_version_id,
        requester_membership_id,
        data
      ) VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        recordAlphaId,
        tenantAlphaId,
        applicationAlphaId,
        applicationVersionAlphaId,
        membershipAlphaId,
        JSON.stringify({ verification: true }),
      ],
    );
    await client.query(
      `INSERT INTO business_records (
        id,
        tenant_id,
        application_id,
        application_version_id,
        requester_membership_id,
        data
      ) VALUES
        ($1, $2, $3, $4, $5, $6::jsonb),
        ($7, $2, $3, $4, $5, $8::jsonb),
        ($9, $2, $3, $4, $5, $10::jsonb),
        ($11, $2, $3, $4, $5, $12::jsonb)`,
      [
        purchaseRequestApplicationVersionMismatchRecordId,
        tenantAlphaId,
        applicationAlphaId,
        applicationVersionAlphaId,
        membershipAlphaId,
        JSON.stringify({
          verification: 'purchase-request-application-version',
        }),
        purchaseRequestVersionMismatchRecordId,
        JSON.stringify({ verification: 'purchase-request-version' }),
        invalidPurchaseRequestStatusRecordId,
        JSON.stringify({ verification: 'purchase-request-status' }),
        rejectedPurchaseRequestRecordId,
        JSON.stringify({ verification: 'purchase-request-rejected' }),
      ],
    );
    await client.query(
      `INSERT INTO business_records (
        id,
        tenant_id,
        application_id,
        application_version_id,
        requester_membership_id,
        data
      ) VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        recordSecondaryAlphaId,
        tenantAlphaId,
        applicationSecondaryAlphaId,
        applicationVersionSecondaryAlphaId,
        membershipAlphaId,
        JSON.stringify({ verification: 'secondary-application' }),
      ],
    );
    await client.query(
      `INSERT INTO workflow_instances (
        id,
        tenant_id,
        record_id,
        application_version_id,
        engine_process_instance_id
      ) VALUES ($1, $2, $3, $4, $5)`,
      [
        workflowAlphaId,
        tenantAlphaId,
        recordAlphaId,
        applicationVersionAlphaId,
        `verify-process-${workflowAlphaId}`,
      ],
    );
    await client.query(
      `INSERT INTO materials (
        id,
        tenant_id,
        application_id,
        application_version_id,
        sku,
        name,
        unit,
        created_by_membership_id
      ) VALUES ($1, $2, $3, $4, 'VERIFY-SKU', 'Verification Material', 'piece', $5)`,
      [
        materialAlphaId,
        tenantAlphaId,
        applicationAlphaId,
        applicationVersionAlphaId,
        membershipAlphaId,
      ],
    );
    await client.query(
      `INSERT INTO purchase_requests (
        id,
        tenant_id,
        application_id,
        application_version_id,
        business_record_id,
        requester_membership_id,
        approver_membership_id,
        status
      ) VALUES ($1, $2, $3, $4, $5, $6, $6, 'approved')`,
      [
        purchaseRequestAlphaId,
        tenantAlphaId,
        applicationAlphaId,
        applicationVersionAlphaId,
        recordAlphaId,
        membershipAlphaId,
      ],
    );
    await client.query(
      `INSERT INTO app_shares (
        id,
        tenant_id,
        source_application_id,
        target_application_id,
        resource_type,
        allowed_actions,
        write_actions,
        record_scope,
        target_roles,
        created_by_membership_id,
        approved_by_membership_id
      ) VALUES
        ($1, $2, $3, $4, 'materials', ARRAY['read']::text[], ARRAY[]::text[],
         jsonb_build_object('type', 'ids', 'ids', jsonb_build_array($5::text)),
         ARRAY['reader']::text[], $6, $6),
        ($7, $2, $4, $3, 'materials', ARRAY['read']::text[], ARRAY[]::text[],
         jsonb_build_object('type', 'ids', 'ids', jsonb_build_array($5::text)),
         ARRAY['reader']::text[], $6, $6)`,
      [
        appShareAlphaId,
        tenantAlphaId,
        applicationAlphaId,
        applicationSecondaryAlphaId,
        materialAlphaId,
        membershipAlphaId,
        appShareSecondaryId,
      ],
    );
    await client.query(
      `INSERT INTO app_share_record_ids (
        tenant_id, share_id, source_application_id, record_id
      ) VALUES ($1, $2, $3, $4)`,
      [tenantAlphaId, appShareAlphaId, applicationAlphaId, materialAlphaId],
    );
    await client.query(
      `INSERT INTO purchase_request_lines (
        id,
        tenant_id,
        application_id,
        application_version_id,
        purchase_request_id,
        material_id,
        quantity
      ) VALUES ($1, $2, $3, $4, $5, $6, 3)`,
      [
        purchaseRequestLineAlphaId,
        tenantAlphaId,
        applicationAlphaId,
        applicationVersionAlphaId,
        purchaseRequestAlphaId,
        materialAlphaId,
      ],
    );
    await client.query(
      `INSERT INTO inventory_receipts (
        id,
        tenant_id,
        application_id,
        application_version_id,
        purchase_request_id,
        approved_by_membership_id,
        received_by_membership_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $6)`,
      [
        receiptAlphaId,
        tenantAlphaId,
        applicationAlphaId,
        applicationVersionAlphaId,
        purchaseRequestAlphaId,
        membershipAlphaId,
      ],
    );
    await client.query(
      `INSERT INTO inventory_receipt_lines (
        id,
        tenant_id,
        application_id,
        application_version_id,
        receipt_id,
        material_id,
        quantity
      ) VALUES ($1, $2, $3, $4, $5, $6, 3)`,
      [
        receiptLineAlphaId,
        tenantAlphaId,
        applicationAlphaId,
        applicationVersionAlphaId,
        receiptAlphaId,
        materialAlphaId,
      ],
    );
    await client.query(
      `INSERT INTO customers (
         id, tenant_id, application_id, application_version_id,
         customer_code, name, created_by_membership_id
       ) VALUES ($1, $2, $3, $4, 'VERIFY-CRM', 'CRM Customer', $5)`,
      [
        customerAlphaId,
        tenantAlphaId,
        applicationAlphaId,
        applicationVersionAlphaId,
        membershipAlphaId,
      ],
    );
    // The same code is valid in another app in the same tenant.
    await client.query(
      `INSERT INTO customers (
         id, tenant_id, application_id, application_version_id,
         customer_code, name, created_by_membership_id
       ) VALUES ($1, $2, $3, $4, 'VERIFY-CRM', 'Other App Customer', $5)`,
      [
        customerSecondaryAlphaId,
        tenantAlphaId,
        applicationSecondaryAlphaId,
        applicationVersionSecondaryAlphaId,
        membershipAlphaId,
      ],
    );
    await client.query(
      `INSERT INTO contacts (
         id, tenant_id, application_id, application_version_id,
         customer_id, name, email, created_by_membership_id
       ) VALUES ($1, $2, $3, $4, $5, 'CRM Contact', 'contact@example.test', $6)`,
      [
        contactAlphaId,
        tenantAlphaId,
        applicationAlphaId,
        applicationVersionAlphaV2Id,
        customerAlphaId,
        membershipAlphaId,
      ],
    );
    // Customer v1 remains usable by an opportunity created under app version v2.
    await client.query(
      `INSERT INTO opportunities (
         id, tenant_id, application_id, application_version_id,
         customer_id, name, created_by_membership_id, assignee_membership_id,
         stage, lock_version
       ) VALUES ($1, $2, $3, $4, $5, 'CRM Opportunity', $6, $6, 'qualified', 2)`,
      [
        opportunityAlphaId,
        tenantAlphaId,
        applicationAlphaId,
        applicationVersionAlphaV2Id,
        customerAlphaId,
        membershipAlphaId,
      ],
    );
    await client.query(
      `INSERT INTO opportunity_stage_events (
         tenant_id, application_id, application_version_id,
         opportunity_id, actor_membership_id, from_stage, to_stage,
         opportunity_lock_version
       ) VALUES ($1, $2, $3, $4, $5, 'new', 'qualified', 2)`,
      [
        tenantAlphaId,
        applicationAlphaId,
        applicationVersionAlphaV2Id,
        opportunityAlphaId,
        membershipAlphaId,
      ],
    );

    const cases: Array<{
      name: string;
      sql: string;
      values: unknown[];
      expectedConstraint?: string;
    }> = [
      {
        name: 'membership cannot receive a role from another tenant',
        sql: `INSERT INTO membership_roles (tenant_id, membership_id, role_id)
              VALUES ($1, $2, $3)`,
        values: [tenantAlphaId, membershipAlphaId, roleBetaId],
      },
      {
        name: 'application role cannot use an application from another tenant',
        sql: `INSERT INTO application_roles (
                id,
                tenant_id,
                application_id,
                code,
                name
              ) VALUES ($1, $2, $3, 'designer_beta', 'Designer Beta')`,
        values: [applicationRoleBetaId, tenantBetaId, applicationAlphaId],
      },
      {
        name: 'application permission cannot use a role from another tenant',
        sql: `INSERT INTO application_role_permissions (
                tenant_id,
                application_id,
                role_id,
                permission
              ) VALUES ($1, $2, $3, 'app.draft.write')`,
        values: [tenantBetaId, applicationAlphaId, applicationRoleAlphaId],
      },
      {
        name: 'app role assignment cannot use a membership from another tenant',
        sql: `INSERT INTO app_membership_roles (
                tenant_id,
                application_id,
                membership_id,
                role_id,
                assigned_by_membership_id
              ) VALUES ($1, $2, $3, $4, $5)`,
        values: [
          tenantAlphaId,
          applicationAlphaId,
          membershipBetaId,
          applicationRoleAlphaId,
          membershipAlphaId,
        ],
      },
      {
        name: 'application version cannot use an application from another tenant',
        sql: `INSERT INTO application_versions (
                tenant_id,
                application_id,
                version,
                schema_version,
                definition,
                definition_checksum,
                created_by_membership_id
              ) VALUES ($1, $2, 2, '1.0', '{}'::jsonb, $3, $4)`,
        values: [
          tenantBetaId,
          applicationAlphaId,
          'b'.repeat(64),
          membershipBetaId,
        ],
      },
      {
        name: 'Builder source revision cannot use an application from another tenant',
        sql: `INSERT INTO builder_source_revisions (
                tenant_id,
                application_id,
                revision_no,
                created_by_membership_id
              ) VALUES ($1, $2, 1, $3)`,
        values: [tenantBetaId, applicationAlphaId, membershipBetaId],
      },
      {
        name: 'Builder draft revision cannot use an application version from another tenant',
        sql: `INSERT INTO builder_draft_revisions (
                tenant_id,
                application_id,
                application_version_id,
                revision_no,
                definition,
                snapshot_checksum,
                created_by_membership_id
              ) VALUES ($1, $2, $3, 1, '{}'::jsonb, $4, $5)`,
        values: [
          tenantBetaId,
          applicationAlphaId,
          applicationVersionAlphaId,
          'e'.repeat(64),
          membershipBetaId,
        ],
      },
      {
        name: 'business record cannot use an application from another tenant',
        sql: `INSERT INTO business_records (
                tenant_id,
                application_id,
                application_version_id,
                requester_membership_id
              ) VALUES ($1, $2, $3, $4)`,
        values: [
          tenantBetaId,
          applicationAlphaId,
          applicationVersionAlphaId,
          membershipBetaId,
        ],
      },
      {
        name: 'workflow task cannot assign a member from another tenant',
        sql: `INSERT INTO workflow_tasks (
                tenant_id,
                workflow_instance_id,
                engine_task_id,
                role_code,
                assignee_membership_id
              ) VALUES ($1, $2, $3, 'employee', $4)`,
        values: [
          tenantAlphaId,
          workflowAlphaId,
          `verify-task-${randomUUID()}`,
          membershipBetaId,
        ],
      },
      {
        name: 'stored file cannot reference a record from another tenant',
        sql: `INSERT INTO stored_files (
                tenant_id,
                record_id,
                storage_key,
                original_name,
                content_type,
                size_bytes,
                checksum_sha256,
                created_by_membership_id
              ) VALUES ($1, $2, $3, 'verify.txt', 'text/plain', 1, $4, $5)`,
        values: [
          tenantBetaId,
          recordAlphaId,
          `verify/${randomUUID()}`,
          'c'.repeat(64),
          membershipBetaId,
        ],
      },
      {
        name: 'audit event cannot use an actor from another tenant',
        sql: `INSERT INTO audit_logs (
                tenant_id,
                actor_membership_id,
                action,
                resource_type,
                result
              ) VALUES ($1, $2, 'verify', 'schema', 'success')`,
        values: [tenantAlphaId, membershipBetaId],
      },
      {
        name: 'material cannot use a membership from another tenant',
        sql: `INSERT INTO materials (
                id,
                tenant_id,
                application_id,
                application_version_id,
                sku,
                name,
                unit,
                created_by_membership_id
              ) VALUES ($1, $2, $3, $4, 'CROSS-TENANT-SKU', 'Cross Tenant', 'piece', $5)`,
        values: [
          randomUUID(),
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaId,
          membershipBetaId,
        ],
      },
      {
        name: 'app share cannot target an application from another tenant',
        sql: `INSERT INTO app_shares (
                tenant_id, source_application_id, target_application_id,
                resource_type, allowed_actions, record_scope, target_roles,
                created_by_membership_id, approved_by_membership_id
              ) VALUES ($1, $2, $3, 'materials', ARRAY['read']::text[],
                '{"type":"ids","ids":["00000000-0000-1000-8000-000000000000"]}'::jsonb,
                ARRAY['reader']::text[], $4, $4)`,
        values: [
          tenantAlphaId,
          applicationAlphaId,
          applicationBetaId,
          membershipAlphaId,
        ],
        expectedConstraint: 'app_shares_tenant_target_fk',
      },
      {
        name: 'app share record cannot use a material from another app',
        sql: `INSERT INTO app_share_record_ids (
                tenant_id, share_id, source_application_id, record_id
              ) VALUES ($1, $2, $3, $4)`,
        values: [
          tenantAlphaId,
          appShareSecondaryId,
          applicationSecondaryAlphaId,
          materialAlphaId,
        ],
        expectedConstraint: 'app_share_record_ids_record_fk',
      },
      {
        name: 'purchase request cannot use a business record from another tenant',
        sql: `INSERT INTO purchase_requests (
                id,
                tenant_id,
                application_id,
                application_version_id,
                business_record_id,
                requester_membership_id
              ) VALUES ($1, $2, $3, $4, $5, $6)`,
        values: [
          randomUUID(),
          tenantBetaId,
          applicationBetaId,
          applicationVersionBetaId,
          recordAlphaId,
          membershipBetaId,
        ],
        expectedConstraint: 'purchase_requests_business_record_fk',
      },
      {
        name: 'receipt cannot use a purchase request from another tenant',
        sql: `INSERT INTO inventory_receipts (
                id,
                tenant_id,
                application_id,
                application_version_id,
                purchase_request_id,
                approved_by_membership_id,
                received_by_membership_id
              ) VALUES ($1, $2, $3, $4, $5, $6, $6)`,
        values: [
          randomUUID(),
          tenantBetaId,
          applicationBetaId,
          applicationVersionBetaId,
          purchaseRequestAlphaId,
          membershipBetaId,
        ],
        expectedConstraint: 'inventory_receipts_request_fk',
      },
      {
        name: 'purchase request cannot use a version from another application',
        sql: `INSERT INTO purchase_requests (
                id,
                tenant_id,
                application_id,
                application_version_id,
                business_record_id,
                requester_membership_id
              ) VALUES ($1, $2, $3, $4, $5, $6)`,
        values: [
          randomUUID(),
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionSecondaryAlphaId,
          purchaseRequestApplicationVersionMismatchRecordId,
          membershipAlphaId,
        ],
        expectedConstraint: 'purchase_requests_application_version_fk',
      },
      {
        name: 'purchase request cannot use a record from another application',
        sql: `INSERT INTO purchase_requests (
                id,
                tenant_id,
                application_id,
                application_version_id,
                business_record_id,
                requester_membership_id
              ) VALUES ($1, $2, $3, $4, $5, $6)`,
        values: [
          randomUUID(),
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaId,
          recordSecondaryAlphaId,
          membershipAlphaId,
        ],
        expectedConstraint: 'purchase_requests_business_record_fk',
      },
      {
        name: 'purchase request cannot use a record from another app version',
        sql: `INSERT INTO purchase_requests (
                id,
                tenant_id,
                application_id,
                application_version_id,
                business_record_id,
                requester_membership_id
              ) VALUES ($1, $2, $3, $4, $5, $6)`,
        values: [
          randomUUID(),
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaV2Id,
          purchaseRequestVersionMismatchRecordId,
          membershipAlphaId,
        ],
        expectedConstraint: 'purchase_requests_business_record_fk',
      },
      {
        name: 'receipt cannot mix applications in the same tenant',
        sql: `INSERT INTO inventory_receipts (
                id,
                tenant_id,
                application_id,
                application_version_id,
                purchase_request_id,
                approved_by_membership_id,
                received_by_membership_id
              ) VALUES ($1, $2, $3, $4, $5, $6, $6)`,
        values: [
          randomUUID(),
          tenantAlphaId,
          applicationSecondaryAlphaId,
          applicationVersionAlphaId,
          purchaseRequestAlphaId,
          membershipAlphaId,
        ],
        expectedConstraint: 'inventory_receipts_application_version_fk',
      },
      {
        name: 'CRM customer cannot use a version from another app',
        sql: `INSERT INTO customers (
                tenant_id, application_id, application_version_id,
                customer_code, name, created_by_membership_id
              ) VALUES ($1, $2, $3, 'INVALID-APP', 'Invalid', $4)`,
        values: [
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionSecondaryAlphaId,
          membershipAlphaId,
        ],
        expectedConstraint: 'customers_application_version_fk',
      },
      {
        name: 'CRM contact cannot use a customer from another app in the same tenant',
        sql: `INSERT INTO contacts (
                tenant_id, application_id, application_version_id,
                customer_id, name, created_by_membership_id
              ) VALUES ($1, $2, $3, $4, 'Invalid', $5)`,
        values: [
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaId,
          customerSecondaryAlphaId,
          membershipAlphaId,
        ],
        expectedConstraint: 'contacts_customer_fk',
      },
      {
        name: 'CRM opportunity cannot use a customer from another tenant',
        sql: `INSERT INTO opportunities (
                tenant_id, application_id, application_version_id,
                customer_id, name, created_by_membership_id
              ) VALUES ($1, $2, $3, $4, 'Invalid', $5)`,
        values: [
          tenantBetaId,
          applicationBetaId,
          applicationVersionBetaId,
          customerAlphaId,
          membershipBetaId,
        ],
        expectedConstraint: 'opportunities_customer_fk',
      },
      {
        name: 'CRM opportunity cannot use a customer from another app in the same tenant',
        sql: `INSERT INTO opportunities (
                tenant_id, application_id, application_version_id,
                customer_id, name, created_by_membership_id
              ) VALUES ($1, $2, $3, $4, 'Invalid', $5)`,
        values: [
          tenantAlphaId,
          applicationSecondaryAlphaId,
          applicationVersionSecondaryAlphaId,
          customerAlphaId,
          membershipAlphaId,
        ],
        expectedConstraint: 'opportunities_customer_fk',
      },
      {
        name: 'CRM opportunity cannot assign a member from another tenant',
        sql: `INSERT INTO opportunities (
                tenant_id, application_id, application_version_id,
                customer_id, name, created_by_membership_id, assignee_membership_id
              ) VALUES ($1, $2, $3, $4, 'Invalid', $5, $6)`,
        values: [
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaId,
          customerAlphaId,
          membershipAlphaId,
          membershipBetaId,
        ],
        expectedConstraint: 'opportunities_assignee_fk',
      },
      {
        name: 'CRM event cannot use another opportunity version',
        sql: `INSERT INTO opportunity_stage_events (
                tenant_id, application_id, application_version_id,
                opportunity_id, actor_membership_id, from_stage, to_stage,
                opportunity_lock_version
              ) VALUES ($1, $2, $3, $4, $5, 'qualified', 'proposal', 3)`,
        values: [
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaId,
          opportunityAlphaId,
          membershipAlphaId,
        ],
        expectedConstraint: 'opportunity_stage_events_opportunity_fk',
      },
      {
        name: 'CRM event cannot use an actor from another tenant',
        sql: `INSERT INTO opportunity_stage_events (
                tenant_id, application_id, application_version_id,
                opportunity_id, actor_membership_id, from_stage, to_stage,
                opportunity_lock_version
              ) VALUES ($1, $2, $3, $4, $5, 'qualified', 'proposal', 3)`,
        values: [
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaV2Id,
          opportunityAlphaId,
          membershipBetaId,
        ],
        expectedConstraint: 'opportunity_stage_events_actor_fk',
      },
    ];

    for (const [index, testCase] of cases.entries()) {
      await expectForeignKeyViolation(
        client,
        index + 1,
        testCase.name,
        testCase.sql,
        testCase.values,
        testCase.expectedConstraint,
      );
      rejectedCrossTenantCases.push(testCase.name);
    }

    const integrityCases = [
      {
        name: 'duplicate material SKU is rejected within an application',
        sql: `INSERT INTO materials (
                id,
                tenant_id,
                application_id,
                application_version_id,
                sku,
                name,
                unit,
                created_by_membership_id
              ) VALUES ($1, $2, $3, $4, 'VERIFY-SKU', 'Duplicate Material', 'piece', $5)`,
        values: [
          randomUUID(),
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaId,
          membershipAlphaId,
        ],
      },
      {
        name: 'duplicate receipt for a purchase request is rejected',
        sql: `INSERT INTO inventory_receipts (
                id,
                tenant_id,
                application_id,
                application_version_id,
                purchase_request_id,
                approved_by_membership_id,
                received_by_membership_id
              ) VALUES ($1, $2, $3, $4, $5, $6, $6)`,
        values: [
          randomUUID(),
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaId,
          purchaseRequestAlphaId,
          membershipAlphaId,
        ],
      },
      {
        name: 'duplicate CRM customer code is rejected within an application',
        sql: `INSERT INTO customers (
                tenant_id, application_id, application_version_id,
                customer_code, name, created_by_membership_id
              ) VALUES ($1, $2, $3, 'VERIFY-CRM', 'Duplicate', $4)`,
        values: [
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaV2Id,
          membershipAlphaId,
        ],
      },
      {
        name: 'duplicate CRM opportunity stage version is rejected',
        sql: `INSERT INTO opportunity_stage_events (
                tenant_id, application_id, application_version_id,
                opportunity_id, actor_membership_id, from_stage, to_stage,
                opportunity_lock_version
              ) VALUES ($1, $2, $3, $4, $5, 'new', 'qualified', 2)`,
        values: [
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaV2Id,
          opportunityAlphaId,
          membershipAlphaId,
        ],
      },
    ];

    for (const [index, testCase] of integrityCases.entries()) {
      await expectUniqueViolation(
        client,
        index + 1,
        testCase.name,
        testCase.sql,
        testCase.values,
      );
      rejectedIntegrityCases.push(testCase.name);
    }

    const edgeCases = [
      {
        name: 'blank material SKU is rejected',
        sql: `INSERT INTO materials (
                id,
                tenant_id,
                application_id,
                application_version_id,
                sku,
                name,
                unit,
                created_by_membership_id
              ) VALUES ($1, $2, $3, $4, '   ', 'Invalid Material', 'piece', $5)`,
        values: [
          randomUUID(),
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaId,
          membershipAlphaId,
        ],
      },
      {
        name: 'app share cannot link an application to itself',
        sql: `INSERT INTO app_shares (
                tenant_id, source_application_id, target_application_id,
                resource_type, allowed_actions, record_scope, target_roles,
                created_by_membership_id, approved_by_membership_id
              ) VALUES ($1, $2, $2, 'materials', ARRAY['read']::text[],
                '{"type":"ids","ids":["00000000-0000-1000-8000-000000000000"]}'::jsonb,
                ARRAY['reader']::text[], $3, $3)`,
        values: [tenantAlphaId, applicationAlphaId, membershipAlphaId],
      },
      {
        name: 'invalid purchase request status is rejected',
        sql: `INSERT INTO purchase_requests (
                id,
                tenant_id,
                application_id,
                application_version_id,
                business_record_id,
                requester_membership_id,
                status
              ) VALUES ($1, $2, $3, $4, $5, $6, 'cancelled')`,
        values: [
          randomUUID(),
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaId,
          invalidPurchaseRequestStatusRecordId,
          membershipAlphaId,
        ],
      },
      {
        name: 'rejected purchase request requires a reason',
        sql: `INSERT INTO purchase_requests (
                id,
                tenant_id,
                application_id,
                application_version_id,
                business_record_id,
                requester_membership_id,
                status
              ) VALUES ($1, $2, $3, $4, $5, $6, 'rejected')`,
        values: [
          randomUUID(),
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaId,
          rejectedPurchaseRequestRecordId,
          membershipAlphaId,
        ],
      },
      {
        name: 'purchase request line quantity zero is rejected',
        sql: `INSERT INTO purchase_request_lines (
                id,
                tenant_id,
                application_id,
                application_version_id,
                purchase_request_id,
                material_id,
                quantity
              ) VALUES ($1, $2, $3, $4, $5, $6, 0)`,
        values: [
          randomUUID(),
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaId,
          purchaseRequestAlphaId,
          materialAlphaId,
        ],
      },
      {
        name: 'inventory receipt line quantity zero is rejected',
        sql: `INSERT INTO inventory_receipt_lines (
                id,
                tenant_id,
                application_id,
                application_version_id,
                receipt_id,
                material_id,
                quantity
              ) VALUES ($1, $2, $3, $4, $5, $6, 0)`,
        values: [
          randomUUID(),
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaId,
          receiptAlphaId,
          materialAlphaId,
        ],
      },
      {
        name: 'blank CRM customer code is rejected',
        sql: `INSERT INTO customers (
                tenant_id, application_id, application_version_id,
                customer_code, name, created_by_membership_id
              ) VALUES ($1, $2, $3, '  ', 'Invalid', $4)`,
        values: [
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaId,
          membershipAlphaId,
        ],
      },
      {
        name: 'blank CRM contact name is rejected',
        sql: `INSERT INTO contacts (
                tenant_id, application_id, application_version_id,
                customer_id, name, created_by_membership_id
              ) VALUES ($1, $2, $3, $4, ' ', $5)`,
        values: [
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaId,
          customerAlphaId,
          membershipAlphaId,
        ],
      },
      {
        name: 'invalid CRM contact email is rejected',
        sql: `INSERT INTO contacts (
                tenant_id, application_id, application_version_id,
                customer_id, name, email, created_by_membership_id
              ) VALUES ($1, $2, $3, $4, 'Invalid', 'not-an-email', $5)`,
        values: [
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaId,
          customerAlphaId,
          membershipAlphaId,
        ],
      },
      {
        name: 'invalid CRM opportunity stage is rejected',
        sql: `INSERT INTO opportunities (
                tenant_id, application_id, application_version_id,
                customer_id, name, stage, created_by_membership_id
              ) VALUES ($1, $2, $3, $4, 'Invalid', 'lost', $5)`,
        values: [
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaId,
          customerAlphaId,
          membershipAlphaId,
        ],
      },
      {
        name: 'non-positive CRM opportunity version is rejected',
        sql: `INSERT INTO opportunities (
                tenant_id, application_id, application_version_id,
                customer_id, name, lock_version, created_by_membership_id
              ) VALUES ($1, $2, $3, $4, 'Invalid', 0, $5)`,
        values: [
          tenantAlphaId,
          applicationAlphaId,
          applicationVersionAlphaId,
          customerAlphaId,
          membershipAlphaId,
        ],
      },
    ];

    for (const [index, testCase] of edgeCases.entries()) {
      await expectCheckViolation(
        client,
        index + 1,
        testCase.name,
        testCase.sql,
        testCase.values,
      );
      rejectedIntegrityCases.push(testCase.name);
    }

    await client.query('ROLLBACK');
    transactionOpen = false;

    const remaining = await client.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM tenants WHERE id = ANY($1::uuid[])',
      [[tenantAlphaId, tenantBetaId]],
    );

    if (remaining.rows[0].count !== '0') {
      throw new Error('Verification data remained after rollback');
    }

    return {
      requiredTableCount: REQUIRED_TABLES.length,
      rejectedCrossTenantCases,
      rejectedIntegrityCases,
      rollbackConfirmed: true,
    };
  } catch (error) {
    if (transactionOpen) {
      await client.query('ROLLBACK');
    }
    throw error;
  } finally {
    client.release();
    if (ownsPool) {
      await activePool.end();
    }
  }
}

if (require.main === module) {
  void verifySchema()
    .then((result) => {
      console.log(`Required tables verified: ${result.requiredTableCount}`);
      console.log(
        `Cross-tenant references rejected: ${result.rejectedCrossTenantCases.length}`,
      );
      for (const caseName of result.rejectedCrossTenantCases) {
        console.log(`- ${caseName}`);
      }
      console.log(
        `Business integrity constraints rejected: ${result.rejectedIntegrityCases.length}`,
      );
      for (const caseName of result.rejectedIntegrityCases) {
        console.log(`- ${caseName}`);
      }
      console.log(`Rollback cleanup confirmed: ${result.rollbackConfirmed}`);
    })
    .catch((error: unknown) => {
      console.error('Database schema verification failed', error);
      process.exitCode = 1;
    });
}
