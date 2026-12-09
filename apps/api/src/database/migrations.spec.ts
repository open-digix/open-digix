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

import { migrations } from './migrations';

describe('database migrations', () => {
  it('registers the initial DigiX schema migration', () => {
    expect(migrations.map((migration) => migration.id)).toEqual([
      '0001_initial_schema',
      '0002_builder_drafts',
      '0003_app_acl',
      '0004_app_acl_backfill',
      '0005_shared_foundation',
      '0006_erp_materials',
      '0007_erp_purchase_requests',
      '0008_erp_inventory_receipts',
      '0009_erp_purchase_request_constraints',
      '0010_crm_foundation',
      '0011_builder_drafts_v25',
      '0012_erp_purchase_request_workflow',
      '0013_builder_publish_permission',
      '0014_app_shares',
      '0015_application_data_scope',
      '0016_stored_file_application_scope',
      '0017_employee_records',
      '0018_employee_records_detach_version',
      '0019_draft_role_acl_backfill',
      '0020_employee_assignments_and_membership_links',
      '0021_payroll_foundation',
      '0022_payroll_rule_set_reject',
      '0022_employee_imports',
      '0023_employee_soft_delete',
      '0024_business_record_codes',
    ]);
  });

  it('assigns tenant/app-scoped record codes on the server with a unique constraint', () => {
    const sql = migrations.at(-1)?.sql ?? '';
    expect(sql).toContain('PARTITION BY tenant_id, application_id');
    expect(sql).toContain('UNIQUE (tenant_id, application_id, record_code)');
    expect(sql).toContain('BEFORE INSERT OR UPDATE ON business_records');
    expect(sql).toContain('ON CONFLICT (tenant_id, application_id)');
    expect(sql).toContain('applications_immutable_key');
  });

  it.each([
    'tenants',
    'identity_users',
    'tenant_memberships',
    'tenant_roles',
    'membership_roles',
    'applications',
    'application_versions',
    'business_records',
    'workflow_instances',
    'workflow_tasks',
    'stored_files',
    'audit_logs',
  ])('creates the %s table', (tableName) => {
    expect(migrations[0].sql).toContain(`CREATE TABLE ${tableName}`);
  });

  it('uses composite tenant foreign keys for tenant-owned relationships', () => {
    expect(migrations[0].sql).toContain(
      'FOREIGN KEY (tenant_id, membership_id)',
    );
    expect(migrations[0].sql).toContain(
      'FOREIGN KEY (tenant_id, application_id, application_version_id)',
    );
    expect(migrations[0].sql).toContain(
      'FOREIGN KEY (tenant_id, workflow_instance_id)',
    );
  });

  it.each([
    'builder_source_revisions',
    'builder_source_files',
    'builder_draft_revisions',
    'builder_revision_sources',
  ])('creates the %s table for Builder drafts', (tableName) => {
    expect(migrations[1].sql).toContain(`CREATE TABLE ${tableName}`);
  });

  it('keeps Builder revision relationships tenant-scoped', () => {
    expect(migrations[1].sql).toContain(
      'FOREIGN KEY (tenant_id, application_id, source_revision_id)',
    );
    expect(migrations[1].sql).toContain(
      'FOREIGN KEY (tenant_id, application_id, application_version_id)',
    );
    expect(migrations[1].sql).toContain(
      'ADD CONSTRAINT application_versions_current_revision_fk',
    );
  });

  it.each([
    'application_roles',
    'application_role_permissions',
    'app_membership_roles',
  ])('creates the %s table for app ACL', (tableName) => {
    expect(migrations[2].sql).toContain(`CREATE TABLE ${tableName}`);
  });

  it('keeps app ACL relationships scoped to tenant and application', () => {
    expect(migrations[2].sql).toContain(
      'FOREIGN KEY (tenant_id, application_id)',
    );
    expect(migrations[2].sql).toContain(
      'FOREIGN KEY (tenant_id, application_id, role_id)',
    );
  });

  it('backfills app roles, permissions and creator assignments', () => {
    expect(migrations[3].sql).toContain('INSERT INTO application_roles');
    expect(migrations[3].sql).toContain(
      'INSERT INTO application_role_permissions',
    );
    expect(migrations[3].sql).toContain('INSERT INTO app_membership_roles');
    expect(migrations[3].sql).toContain('created_by_membership_id');
    expect(migrations[3].sql).toContain(
      'ON CONFLICT (tenant_id, application_id, code) DO NOTHING',
    );
  });

  it('creates the shared idempotency ledger with tenant and app scope', () => {
    expect(migrations[4].sql).toContain('CREATE TABLE idempotency_keys');
    expect(migrations[4].sql).toContain(
      'FOREIGN KEY (tenant_id, application_id)',
    );
    expect(migrations[4].sql).toContain(
      'FOREIGN KEY (tenant_id, actor_membership_id)',
    );
    expect(migrations[4].sql).toContain(
      'UNIQUE (\n          tenant_id,\n          application_id,\n          actor_membership_id,\n          action,\n          idempotency_key\n        )',
    );
  });

  it('creates the ERP materials table with app and version scope', () => {
    expect(migrations[5].sql).toContain('CREATE TABLE materials');
    expect(migrations[5].sql).toContain(
      'FOREIGN KEY (tenant_id, application_id)',
    );
    expect(migrations[5].sql).toContain(
      'FOREIGN KEY (tenant_id, application_id, application_version_id)',
    );
    expect(migrations[5].sql).toContain(
      'UNIQUE (tenant_id, application_id, sku)',
    );
  });

  it('creates purchase requests and positive-quantity material lines', () => {
    expect(migrations[6].sql).toContain('CREATE TABLE purchase_requests');
    expect(migrations[6].sql).toContain('CREATE TABLE purchase_request_lines');
    expect(migrations[6].sql).toContain(
      'FOREIGN KEY (\n          tenant_id,\n          application_id,\n          application_version_id,\n          business_record_id\n        )',
    );
    expect(migrations[6].sql).toContain(
      'CONSTRAINT purchase_request_lines_quantity_positive',
    );
    expect(migrations[6].sql).toContain(
      'UNIQUE (tenant_id, application_id, purchase_request_id, material_id)',
    );
  });

  it('creates immutable receipt tables with one receipt per request', () => {
    expect(migrations[7].sql).toContain('CREATE TABLE inventory_receipts');
    expect(migrations[7].sql).toContain('CREATE TABLE inventory_receipt_lines');
    expect(migrations[7].sql).toContain(
      'CONSTRAINT inventory_receipts_request_unique',
    );
    expect(migrations[7].sql).toContain(
      'CONSTRAINT inventory_receipt_lines_quantity_positive',
    );
    expect(migrations[7].sql).toContain(
      'UNIQUE (tenant_id, application_id, receipt_id, material_id)',
    );
  });

  it('requires a non-null reason for rejected purchase requests', () => {
    expect(migrations[8].sql).toContain(
      'DROP CONSTRAINT purchase_requests_rejection_reason_valid',
    );
    expect(migrations[8].sql).toContain('rejection_reason IS NOT NULL');
  });

  it('creates CRM tables scoped by tenant, app and pinned version', () => {
    const sql = migrations[9].sql;
    for (const table of [
      'customers',
      'contacts',
      'opportunities',
      'opportunity_stage_events',
    ]) {
      expect(sql).toContain(`CREATE TABLE ${table}`);
    }
    expect(sql).toContain('UNIQUE (tenant_id, application_id, customer_code)');
    expect(sql).toContain('CONSTRAINT contacts_customer_fk');
    expect(sql).toContain('CONSTRAINT opportunities_customer_fk');
    expect(sql).toContain('CONSTRAINT opportunity_stage_events_opportunity_fk');
    expect(sql).toContain('CONSTRAINT opportunity_stage_events_version_unique');
    expect(sql).toContain('CONSTRAINT opportunities_stage_valid');
  });

  it('adds the server-owned catalog pin for Builder v2.5 versions', () => {
    const sql = migrations[10].sql;
    expect(sql).toContain('ADD COLUMN pinned_catalog_version varchar(80)');
    expect(sql).toContain('application_versions_pinned_catalog_version_format');
  });

  it('keeps purchase request workflow records one-to-one', () => {
    const sql = migrations[11].sql;
    expect(sql).toContain(
      'CONSTRAINT purchase_requests_business_record_unique',
    );
    expect(sql).toContain(
      'UNIQUE (tenant_id, application_id, business_record_id)',
    );
  });

  it('adds publish permission to existing publisher roles', () => {
    expect(migrations[12].sql).toContain(
      'INSERT INTO application_role_permissions',
    );
    expect(migrations[12].sql).toContain("'app.publish'");
    expect(migrations[12].sql).toContain(
      'ON CONFLICT (tenant_id, application_id, role_id, permission) DO NOTHING',
    );
  });

  it('creates tenant and app scoped sharing tables', () => {
    const sql = migrations[13].sql;
    expect(sql).toContain('CREATE TABLE app_shares');
    expect(sql).toContain('CREATE TABLE app_share_record_ids');
    expect(sql).toContain('CONSTRAINT app_shares_tenant_source_fk');
    expect(sql).toContain('CONSTRAINT app_shares_tenant_target_fk');
    expect(sql).toContain('CONSTRAINT app_share_record_ids_record_fk');
    expect(sql).toContain(
      'REFERENCES materials (tenant_id, application_id, id)',
    );
    expect(sql).toContain('CONSTRAINT app_shares_different_apps');
  });

  it('backfills application-owned data without removing version compatibility', () => {
    const sql = migrations[14].sql;
    expect(sql).toContain('CREATE TABLE application_data_scopes');
    expect(sql).toContain('INSERT INTO application_data_scopes');
    expect(sql).toContain('SET data_scope_id = s.id');
    expect(sql).toContain('set_application_data_scope');
    expect(sql).toContain('verify_application_data_scope_backfill');
    expect(sql).toContain('REFERENCES application_data_scopes');
  });

  it('creates Employee records with stable app ownership and source version', () => {
    const sql = migrations[16].sql;
    expect(sql).toContain('CREATE TABLE employee_records');
    expect(sql).toContain(
      'FOREIGN KEY (tenant_id, application_id, application_version_id)',
    );
    expect(sql).toContain('UNIQUE (tenant_id, application_id, employee_code)');
    expect(sql).toContain(
      "CHECK (employment_status IN ('active', 'on_leave', 'suspended', 'terminated'))",
    );
  });

  it('detaches Employee ownership from application versions while preserving provenance', () => {
    const sql = migrations[17].sql;
    expect(sql).toContain('ALTER COLUMN application_version_id DROP NOT NULL');
    expect(sql).toContain(
      'DROP CONSTRAINT IF EXISTS employee_records_application_version_fk',
    );
  });

  it('creates Employee assignment and membership-link history with backfill', () => {
    const sql = migrations[19].sql;
    expect(sql).toContain('CREATE TABLE employee_assignments');
    expect(sql).toContain('CREATE TABLE employee_membership_links');
    expect(sql).toContain('employee_membership_links_active_employee_unique');
    expect(sql).toContain('INSERT INTO employee_assignments');
    expect(sql).toContain('INSERT INTO employee_membership_links');
    expect(sql).toContain('WHERE NOT EXISTS');
  });

  it('creates Payroll tables with versioned rules, immutable batches and single approved run per period', () => {
    const sql = migrations[20].sql;
    for (const table of [
      'payroll_rule_sets',
      'payroll_periods',
      'payroll_input_batches',
      'payroll_input_lines',
      'payroll_runs',
      'payroll_lines',
    ]) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }
    expect(sql).toContain('payroll_runs_one_approved_per_period');
    expect(sql).toContain('payroll_runs_no_self_decision');
  });
});
