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
import { Pool } from 'pg';
import { getDatabaseConfig } from '../database/database.config';
import { migrateDatabase } from '../database/migration-runner';
import { AuditRepository } from '../audit/audit.repository';
import { AuditService } from '../audit/audit.service';
import { IdempotencyRepository } from '../idempotency/idempotency.repository';
import { IdempotencyService } from '../idempotency/idempotency.service';
import { OptimisticVersionService } from '../versioning/optimistic-version.service';
import { PurchaseRequestsRepository } from './purchase-requests.repository';
import { PurchaseRequestsService } from './purchase-requests.service';

const integration = process.env.PURCHASE_REQUEST_TEST_DB
  ? describe
  : describe.skip;

integration('Purchase requests PostgreSQL integration', () => {
  let pool: Pool;
  let service: PurchaseRequestsService;
  let tenantId: string;
  let userId: string;
  let membershipId: string;
  let approverUserId: string;
  let approverMembershipId: string;
  let applicationId: string;
  let versionId: string;
  let materialId: string;

  beforeAll(async () => {
    pool = new Pool({
      ...getDatabaseConfig(),
      database: process.env.PURCHASE_REQUEST_TEST_DB,
    });
    await migrateDatabase(pool);

    const audit = new AuditService(new AuditRepository(pool));
    const repository = new PurchaseRequestsRepository(pool, audit);
    const idempotency = new IdempotencyService(new IdempotencyRepository(pool));
    service = new PurchaseRequestsService(
      repository,
      idempotency,
      new OptimisticVersionService(),
      {
        startIfConfigured: jest.fn(),
        completeDecisionIfConfigured: jest.fn(),
        listOpenPurchaseRequestTasks: jest.fn(),
      } as never,
      audit,
    );

    tenantId = randomUUID();
    userId = randomUUID();
    membershipId = randomUUID();
    approverUserId = randomUUID();
    approverMembershipId = randomUUID();
    applicationId = randomUUID();
    versionId = randomUUID();
    materialId = randomUUID();

    await pool.query(
      `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'Purchase request integration')`,
      [tenantId, `purchase_test_${tenantId.replaceAll('-', '').slice(0, 20)}`],
    );
    await pool.query(
      `INSERT INTO identity_users (id, identity_issuer, identity_subject, display_name)
       VALUES ($1, 'purchase-request-test', $2, 'Purchase request test user')`,
      [userId, userId],
    );
    await pool.query(
      `INSERT INTO tenant_memberships (id, tenant_id, user_id)
       VALUES ($1, $2, $3)`,
      [membershipId, tenantId, userId],
    );
    await pool.query(
      `INSERT INTO identity_users (id, identity_issuer, identity_subject, display_name)
       VALUES ($1, 'purchase-request-test', $2, 'Purchase request approver')`,
      [approverUserId, approverUserId],
    );
    await pool.query(
      `INSERT INTO tenant_memberships (id, tenant_id, user_id)
       VALUES ($1, $2, $3)`,
      [approverMembershipId, tenantId, approverUserId],
    );
    await pool.query(
      `INSERT INTO applications (id, tenant_id, app_key, name, status)
       VALUES ($1, $2, $3, 'Purchase request test app', 'active')`,
      [
        applicationId,
        tenantId,
        `purchase_test_${applicationId.replaceAll('-', '').slice(0, 20)}`,
      ],
    );
    await pool.query(
      `INSERT INTO application_versions
        (id, tenant_id, application_id, version, schema_version, status,
         definition, definition_checksum, created_by_membership_id)
       VALUES ($1, $2, $3, 1, '2.5', 'published', $4::jsonb, $5, $6)`,
      [
        versionId,
        tenantId,
        applicationId,
        JSON.stringify({
          features: [{ id: 'erp.purchase_requests', version: 1 }],
        }),
        'a'.repeat(64),
        membershipId,
      ],
    );
    await pool.query(
      `INSERT INTO materials
        (id, tenant_id, application_id, application_version_id, sku, name,
         unit, created_by_membership_id)
       VALUES ($1, $2, $3, $4, 'PR-001', 'Purchase test material', 'piece', $5)`,
      [materialId, tenantId, applicationId, versionId, membershipId],
    );
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query('DELETE FROM audit_logs WHERE tenant_id = $1', [tenantId]);
    await pool.query('DELETE FROM idempotency_keys WHERE tenant_id = $1', [
      tenantId,
    ]);
    await pool.query(
      'DELETE FROM purchase_request_lines WHERE tenant_id = $1',
      [tenantId],
    );
    await pool.query('DELETE FROM purchase_requests WHERE tenant_id = $1', [
      tenantId,
    ]);
    await pool.query('DELETE FROM materials WHERE tenant_id = $1', [tenantId]);
    await pool.query('DELETE FROM business_records WHERE tenant_id = $1', [
      tenantId,
    ]);
    await pool.query('DELETE FROM application_versions WHERE tenant_id = $1', [
      tenantId,
    ]);
    await pool.query('DELETE FROM applications WHERE tenant_id = $1', [
      tenantId,
    ]);
    await pool.query('DELETE FROM tenant_memberships WHERE tenant_id = $1', [
      tenantId,
    ]);
    await pool.query('DELETE FROM identity_users WHERE id = $1', [userId]);
    await pool.query('DELETE FROM identity_users WHERE id = $1', [
      approverUserId,
    ]);
    await pool.query('DELETE FROM tenants WHERE id = $1', [tenantId]);
    await pool.end();
  });

  const input = (idempotencyKey: string, material = materialId) => ({
    tenantId,
    applicationId,
    actorMembershipId: membershipId,
    idempotencyKey,
    body: {
      lines: [{ materialId: material, quantity: 10 }],
    },
  });

  it('creates the business record and purchase request in PostgreSQL', async () => {
    const created = await service.create(input(`create-${randomUUID()}`));

    expect(created.businessRecordId).toEqual(expect.any(String));
    expect(created.applicationVersionId).toBe(versionId);

    const records = await pool.query<{
      id: string;
      tenant_id: string;
      application_id: string;
      application_version_id: string;
      requester_membership_id: string;
      type: string;
    }>(
      `SELECT id, tenant_id, application_id, application_version_id,
              requester_membership_id, data->>'type' AS type
       FROM business_records WHERE id = $1`,
      [created.businessRecordId],
    );
    expect(records.rows[0]).toEqual({
      id: created.businessRecordId,
      tenant_id: tenantId,
      application_id: applicationId,
      application_version_id: versionId,
      requester_membership_id: membershipId,
      type: 'purchase_request',
    });

    const lines = await pool.query(
      `SELECT material_id, quantity FROM purchase_request_lines
       WHERE purchase_request_id = $1`,
      [created.id],
    );
    expect(lines.rows).toEqual([{ material_id: materialId, quantity: 10 }]);
  });

  it('replays the same idempotency key without creating another record', async () => {
    const key = `replay-${randomUUID()}`;
    const first = await service.create(input(key));
    const replay = await service.create(input(key));

    expect(replay).toEqual(JSON.parse(JSON.stringify(first)));
    await expect(
      pool.query(
        `SELECT count(*)::int AS count FROM business_records
         WHERE tenant_id = $1 AND application_id = $2`,
        [tenantId, applicationId],
      ),
    ).resolves.toMatchObject({ rows: [{ count: 2 }] });
    await expect(
      pool.query(
        `SELECT count(*)::int AS count FROM purchase_requests
         WHERE tenant_id = $1 AND application_id = $2`,
        [tenantId, applicationId],
      ),
    ).resolves.toMatchObject({ rows: [{ count: 2 }] });
  });

  it('rolls back the generated business record when a line fails', async () => {
    const before = await pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM business_records
       WHERE tenant_id = $1 AND application_id = $2`,
      [tenantId, applicationId],
    );

    await expect(
      service.create(input(`rollback-${randomUUID()}`, randomUUID())),
    ).rejects.toBeDefined();

    const after = await pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM business_records
       WHERE tenant_id = $1 AND application_id = $2`,
      [tenantId, applicationId],
    );
    expect(after.rows[0].count).toBe(before.rows[0].count);
  });

  it('submits and approves a draft through the real SQL transition', async () => {
    const created = await service.create(input(`transition-${randomUUID()}`));

    // Regression: a mocked repository hid PostgreSQL 42P08 on this statement.
    const submitted = await service.submit({
      tenantId,
      applicationId,
      actorMembershipId: membershipId,
      purchaseRequestId: created.id,
      idempotencyKey: `submit-${randomUUID()}`,
      expectedVersion: created.lockVersion,
    });
    expect(submitted.status).toBe('submitted');
    expect(submitted.lockVersion).toBe(created.lockVersion + 1);
    expect(submitted.submittedAt).toBeInstanceOf(Date);
    expect(submitted.approverMembershipId).toBeNull();

    const approved = await service.approve({
      tenantId,
      applicationId,
      actorMembershipId: approverMembershipId,
      purchaseRequestId: created.id,
      idempotencyKey: `approve-${randomUUID()}`,
      expectedVersion: submitted.lockVersion,
    });
    expect(approved.status).toBe('approved');
    expect(approved.approverMembershipId).toBe(approverMembershipId);
    expect(approved.decidedAt).toBeInstanceOf(Date);

    const row = await pool.query<{
      status: string;
      submitted_at: Date | null;
      decided_at: Date | null;
      approver_membership_id: string | null;
    }>(
      `SELECT status, submitted_at, decided_at, approver_membership_id
       FROM purchase_requests WHERE id = $1`,
      [created.id],
    );
    expect(row.rows[0]).toMatchObject({
      status: 'approved',
      approver_membership_id: approverMembershipId,
    });
    expect(row.rows[0].submitted_at).toBeInstanceOf(Date);
    expect(row.rows[0].decided_at).toBeInstanceOf(Date);
  });
});
