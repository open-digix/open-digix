import { randomUUID } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import {
  ForbiddenException,
  ServiceUnavailableException,
  type INestApplication,
} from '@nestjs/common';
import type { App } from 'supertest/types';
import request from 'supertest';
import type { NextFunction, Request, Response } from 'express';
import { AppPermissionGuard } from '../identity/app-permission.guard';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import { DATABASE_POOL } from '../database/database.module';
import { getDatabaseConfig } from '../database/database.config';
import { migrateDatabase } from '../database/migration-runner';
import { attendanceMigration } from './attendance.migration';
import { projectConfirmedAttendance } from './attendance.contract';
import { confirmSnapshot } from './attendance.logic';
import { AttendanceRepository } from './attendance.repository';
import { AttendanceController } from './attendance.controller';
import { AttendanceService } from './attendance.service';
import {
  EMPLOYEE_PROJECTION_SOURCE,
  EmployeeSourceAdapter,
  type EmployeeProjectionSource,
} from './attendance.source';
import type { TenantContext } from '../identity/identity.types';

const integration = process.env.ATTENDANCE_TEST_DB ? describe : describe.skip;

integration('Attendance PostgreSQL integration', () => {
  let pool: Pool;
  let client: PoolClient;
  let repository: AttendanceRepository;
  const tenantId = randomUUID();
  const otherTenantId = randomUUID();
  const appId = randomUUID();
  const otherAppId = randomUUID();
  const sourceAppId = randomUUID();
  const versionId = randomUUID();
  const actorId = randomUUID();
  const approverId = randomUUID();
  const shiftId = randomUUID();
  const employeeId = randomUUID();
  const from = '2026-12-06T09:00:00.000Z';
  const to = '2026-12-06T17:00:00.000Z';
  const scope = { tenantId, applicationId: appId };

  beforeAll(async () => {
    const config = getDatabaseConfig();
    if (process.env.ATTENDANCE_TEST_DB === config.database) {
      throw new Error('ATTENDANCE_TEST_DB must be a separate test database.');
    }
    pool = new Pool({
      ...config,
      database: process.env.ATTENDANCE_TEST_DB,
    });
    await migrateDatabase(pool);
    client = await pool.connect();
    await client.query('BEGIN');
    // The attendance migration is not registered in production. Roll it back
    // along with all synthetic tenant/app/employee fixtures at suite end.
    await client.query(attendanceMigration.sql);
    repository = new AttendanceRepository(pool);
    for (const id of [tenantId, otherTenantId]) {
      await client.query(
        `INSERT INTO tenants (id, slug, name)
         VALUES ($1, $2, 'Synthetic attendance test')`,
        [id, `attendance_${id.replaceAll('-', '')}`],
      );
    }
    for (const [id, tenant] of [
      [appId, tenantId],
      [sourceAppId, tenantId],
      [otherAppId, otherTenantId],
    ]) {
      await client.query(
        `INSERT INTO applications (id, tenant_id, app_key, name, status)
         VALUES ($1, $2, $3, 'Synthetic attendance app', 'active')`,
        [id, tenant, `attendance_${id.replaceAll('-', '')}`],
      );
    }
    for (const id of [actorId, approverId]) {
      await client.query(
        `INSERT INTO identity_users (id, identity_issuer, identity_subject, display_name)
         VALUES ($1, 'attendance-test', $2, 'Synthetic test member')`,
        [id, id],
      );
      await client.query(
        `INSERT INTO tenant_memberships (id, tenant_id, user_id)
         VALUES ($1, $2, $3)`,
        [id, tenantId, id],
      );
    }
    await client.query(
      `INSERT INTO application_versions
        (id, tenant_id, application_id, version, schema_version, status,
         definition, definition_checksum, created_by_membership_id)
       VALUES ($1, $2, $3, 1, '2.5', 'published', $4::jsonb, $5, $6)`,
      [
        versionId,
        tenantId,
        appId,
        JSON.stringify({ features: [{ id: 'hr.attendance', version: 1 }] }),
        'a'.repeat(64),
        actorId,
      ],
    );
  });

  afterAll(async () => {
    if (client) {
      await client.query('ROLLBACK');
      client.release();
    }
    if (pool) await pool.end();
  });

  it('isolates assignments by tenant/app and retains grant lineage', async () => {
    const shift = await client.query<{ id: string }>(
      `INSERT INTO attendance_shifts
        (id, tenant_id, application_id, application_version_id, name,
         time_zone, starts_at, ends_at, created_by_membership_id)
       VALUES ($1,$2,$3,$4,'Day','UTC',$5,$6,$7) RETURNING id`,
      [shiftId, tenantId, appId, versionId, from, to, actorId],
    );
    expect(shift.rows[0].id).toBe(shiftId);
    const grantId = randomUUID();
    const assignment = await client.query<{ id: string }>(
      `INSERT INTO attendance_assignments
        (tenant_id, application_id, application_version_id, shift_id,
         source_application_id, employee_id, source_version, source_grant_id,
         starts_at, ends_at, created_by_membership_id)
       VALUES ($1,$2,$3,$4,$5,$6,3,$7,$8,$9,$10) RETURNING id`,
      [
        tenantId,
        appId,
        versionId,
        shiftId,
        sourceAppId,
        employeeId,
        grantId,
        from,
        to,
        actorId,
      ],
    );
    const own = await repository.assignments(scope, from, to, client);
    expect(own).toMatchObject([
      {
        id: assignment.rows[0].id,
        employee: { tenantId, sourceAppId, employeeId },
      },
    ]);
    await expect(
      repository.assignments(
        { tenantId, applicationId: sourceAppId },
        from,
        to,
        client,
      ),
    ).resolves.toEqual([]);
    await expect(
      repository.assignments(
        { tenantId: otherTenantId, applicationId: otherAppId },
        from,
        to,
        client,
      ),
    ).resolves.toEqual([]);
    const lineage = await client.query<{
      source_grant_id: string;
      source_version: number;
    }>(
      `SELECT source_grant_id, source_version FROM attendance_assignments WHERE id=$1`,
      [assignment.rows[0].id],
    );
    expect(lineage.rows[0]).toEqual({
      source_grant_id: grantId,
      source_version: 3,
    });
  });

  it('reads boundary events once and prevents evidence edits', async () => {
    const first = randomUUID();
    const last = randomUUID();
    for (const [id, kind, at] of [
      [first, 'in', from],
      [last, 'out', to],
    ]) {
      await client.query(
        `INSERT INTO attendance_events
          (id, tenant_id, application_id, application_version_id,
           source_application_id, employee_id, kind, source, source_key,
           event_at, created_by_membership_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'web',$10,$8,$9)`,
        [
          id,
          tenantId,
          appId,
          versionId,
          sourceAppId,
          employeeId,
          kind,
          at,
          actorId,
          id,
        ],
      );
    }
    expect(
      (await repository.events(scope, from, to, client)).map((e) => e.id),
    ).toEqual([first, last]);
    expect(
      (
        await repository.events(scope, to, '2026-12-07T17:00:00.000Z', client)
      ).map((e) => e.id),
    ).toEqual([]);
    await client.query('SAVEPOINT event_immutable');
    await expect(
      client.query(`UPDATE attendance_events SET kind='out' WHERE id=$1`, [
        first,
      ]),
    ).rejects.toThrow('append-only');
    await client.query('ROLLBACK TO SAVEPOINT event_immutable');
  });

  it('audits request decisions and keeps prior confirmed snapshots immutable', async () => {
    const request = await repository.createRequest(
      {
        ...scope,
        versionId,
        employee: { tenantId, sourceAppId, employeeId },
        actorMembershipId: actorId,
        approverMembershipId: approverId,
        type: 'leave',
        startsAt: from,
        endsAt: to,
        reason: 'Synthetic leave',
      },
      client,
    );
    const submitted = await repository.transitionRequest(
      {
        ...scope,
        id: request.id,
        expectedVersion: 1,
        from: 'draft',
        to: 'submitted',
        actorMembershipId: actorId,
        decision: false,
        reason: null,
      },
      client,
    );
    expect(submitted?.lockVersion).toBe(2);
    const approved = await repository.transitionRequest(
      {
        ...scope,
        id: request.id,
        expectedVersion: 2,
        from: 'submitted',
        to: 'approved',
        actorMembershipId: approverId,
        decision: true,
        reason: null,
      },
      client,
    );
    expect(approved?.approvedByMembershipId).toBe(approverId);
    expect(
      await repository.transitionRequest(
        {
          ...scope,
          id: request.id,
          expectedVersion: 2,
          from: 'submitted',
          to: 'rejected',
          actorMembershipId: approverId,
          decision: true,
          reason: 'Stale',
        },
        client,
      ),
    ).toBeNull();
    const history = await client.query<{
      from_status: string;
      to_status: string;
    }>(
      `SELECT from_status, to_status FROM attendance_request_history
       WHERE request_id=$1 ORDER BY lock_version`,
      [request.id],
    );
    expect(history.rows).toEqual([
      { from_status: 'draft', to_status: 'submitted' },
      { from_status: 'submitted', to_status: 'approved' },
    ]);
    const periodId = randomUUID();
    await client.query(
      `INSERT INTO attendance_periods
        (id, tenant_id, application_id, application_version_id, starts_at,
         ends_at, time_zone, rule_version, created_by_membership_id)
       VALUES ($1,$2,$3,$4,$5,$6,'UTC','approved-v1',$7)`,
      [periodId, tenantId, appId, versionId, from, to, actorId],
    );
    const period = await repository.period(scope, periodId, client);
    expect(period).not.toBeNull();
    const snapshot = {
      periodId,
      revision: 1,
      schemaVersion: 1 as const,
      status: 'confirmed' as const,
      ruleVersion: 'approved-v1',
      lines: [],
      sourceEventIds: [],
      sourceRequestIds: [request.id],
    };
    const initial = await repository.saveSnapshot(client, {
      ...scope,
      period: period!,
      actorMembershipId: approverId,
      snapshot,
      checksum: 'a'.repeat(64),
    });
    const next = await repository.saveSnapshot(client, {
      ...scope,
      period: period!,
      actorMembershipId: approverId,
      snapshot: { ...snapshot, revision: 2 },
      checksum: 'b'.repeat(64),
      previousSnapshotId: initial.id,
      reconciliationReason: 'Synthetic late evidence reviewed',
    });
    expect(next.revision).toBe(2);
    await client.query('SAVEPOINT snapshot_immutable');
    await expect(
      client.query(`DELETE FROM attendance_snapshots WHERE id=$1`, [
        initial.id,
      ]),
    ).rejects.toThrow('immutable');
    await client.query('ROLLBACK TO SAVEPOINT snapshot_immutable');
    expect((await repository.latestSnapshot(client, scope, periodId))?.id).toBe(
      next.id,
    );
  });

  it('round-trips a confirmed consumer projection through PostgreSQL JSONB', async () => {
    const periodId = randomUUID();
    await client.query(
      `INSERT INTO attendance_periods
        (id, tenant_id, application_id, application_version_id, starts_at,
         ends_at, time_zone, rule_version, created_by_membership_id)
       VALUES ($1,$2,$3,$4,$5,$6,'UTC','approved-v1',$7)`,
      [
        periodId,
        tenantId,
        appId,
        versionId,
        '2026-12-06T08:00:00Z',
        '2026-12-06T18:00:00Z',
        actorId,
      ],
    );
    const period = await repository.period(scope, periodId, client);
    if (!period) throw new Error('Fixture period missing.');
    const { snapshot, checksum } = confirmSnapshot(
      periodId,
      1,
      'approved-v1',
      await repository.assignments(scope, from, to, client),
      await repository.events(scope, from, to, client),
      [],
    );
    const saved = await repository.saveSnapshot(client, {
      ...scope,
      period,
      actorMembershipId: approverId,
      snapshot,
      checksum,
    });
    const stored = await repository.latestSnapshot(client, scope, periodId);
    if (!stored) throw new Error('Fixture snapshot missing.');
    expect(stored.id).toBe(saved.id);
    const projection = projectConfirmedAttendance({
      tenantId,
      sourceAppId: appId,
      sourceAppVersionId: versionId,
      snapshotId: stored.id,
      confirmedAt: '2026-12-07T00:00:00Z',
      confirmedByMembershipId: approverId,
      snapshotHash: stored.checksum,
      snapshot: stored.snapshot,
    });
    expect(projection.lines[0]).toMatchObject({
      employeeRef: { tenantId, sourceAppId, employeeId },
      observedMinutes: 480,
    });
  });

  it('handles self clock, separate approver and period confirmation over HTTP with a synthetic source', async () => {
    const httpAppId = randomUUID();
    const httpVersionId = randomUUID();
    const httpEmployeeId = randomUUID();
    const httpGrantId = randomUUID();
    let grantActive = true;
    const now = Date.now();
    const shiftStart = new Date(now - 120_000).toISOString();
    const checkIn = new Date(now - 60_000).toISOString();
    const checkOut = new Date(now).toISOString();
    const shiftEnd = new Date(now + 120_000).toISOString();
    const periodStart = new Date(now - 180_000).toISOString();
    const periodEnd = new Date(now + 180_000).toISOString();
    await client.query(
      `INSERT INTO applications (id, tenant_id, app_key, name, status)
       VALUES ($1,$2,$3,'Synthetic HTTP attendance','active')`,
      [httpAppId, tenantId, `attendance_${httpAppId.replaceAll('-', '')}`],
    );
    await client.query(
      `INSERT INTO application_versions
        (id, tenant_id, application_id, version, schema_version, status,
         definition, definition_checksum, created_by_membership_id)
       VALUES ($1,$2,$3,1,'2.5','published',$4::jsonb,$5,$6)`,
      [
        httpVersionId,
        tenantId,
        httpAppId,
        JSON.stringify({ features: [{ id: 'hr.attendance', version: 1 }] }),
        'c'.repeat(64),
        actorId,
      ],
    );
    class TransactionalTestRepository extends AttendanceRepository {
      override async transaction<T>(
        fn: (connection: PoolClient) => Promise<T>,
      ): Promise<T> {
        await client.query('SAVEPOINT attendance_http');
        try {
          const result = await fn(client);
          await client.query('RELEASE SAVEPOINT attendance_http');
          return result;
        } catch (error) {
          await client.query('ROLLBACK TO SAVEPOINT attendance_http');
          throw error;
        }
      }
    }
    // Every query sees the same rolled-back test transaction, including the
    // service's transactional writes. No production migration or fixture.
    const testPool = {
      query: (sql: string, params?: unknown[]) => client.query(sql, params),
    } as unknown as Pool;
    const source: EmployeeProjectionSource = {
      resolve: ({ employee, targetAppId }) => {
        if (!grantActive) {
          return Promise.reject(
            new ServiceUnavailableException(
              'Synthetic employee grant revoked.',
            ),
          );
        }
        if (
          employee.tenantId !== tenantId ||
          employee.sourceAppId !== sourceAppId ||
          employee.employeeId !== httpEmployeeId ||
          targetAppId !== httpAppId
        ) {
          return Promise.reject(
            new ForbiddenException('Synthetic share scope denied.'),
          );
        }
        return Promise.resolve({
          ref: employee,
          membershipId: actorId,
          approverMembershipId: approverId,
          status: 'active',
          effectiveFrom: '2026-01-01T00:00:00Z',
          effectiveTo: null,
          sourceVersion: 1,
          grantId: httpGrantId,
        });
      },
    };
    const permissions = {
      requirePermission: jest
        .fn()
        .mockImplementation(
          (
            actor: { membershipId: string; applicationId: string },
            permission: string,
          ): Promise<void> => {
            if (
              actor.applicationId !== httpAppId ||
              (permission.endsWith('.approve') || permission.endsWith('.reject')
                ? actor.membershipId !== approverId
                : permission.endsWith('.record_self') ||
                    permission.endsWith('.create_self') ||
                    permission.endsWith('.submit')
                  ? actor.membershipId !== actorId
                  : actor.membershipId !== approverId)
            ) {
              return Promise.reject(
                new ForbiddenException('Synthetic app role denied.'),
              );
            }
            return Promise.resolve();
          },
        ),
    };
    const moduleRef = await Test.createTestingModule({
      controllers: [AttendanceController],
      providers: [
        { provide: DATABASE_POOL, useValue: testPool },
        {
          provide: AttendanceRepository,
          useValue: new TransactionalTestRepository(testPool),
        },
        AttendanceService,
        EmployeeSourceAdapter,
        { provide: EMPLOYEE_PROJECTION_SOURCE, useValue: source },
        { provide: AppAuthorizationService, useValue: permissions },
        AppPermissionGuard,
        { provide: APP_GUARD, useExisting: AppPermissionGuard },
      ],
    }).compile();
    const app: INestApplication<App> = moduleRef.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const member = req.headers['x-test-member'];
      if (member === actorId || member === approverId) {
        const context: TenantContext = {
          user: {
            id: member,
            subject: member,
            email: null,
            displayName: null,
            status: 'active',
          },
          membership: {
            id: member,
            status: 'active',
            tenant: {
              id: tenantId,
              slug: 'synthetic',
              name: 'Synthetic tenant',
              status: 'active',
            },
            roles: [],
          },
        };
        Object.assign(req, { tenantContext: context });
      }
      next();
    });
    await app.init();
    const base = `/v1/apps/${httpAppId}/attendance`;
    const http = () => request(app.getHttpServer());
    const ref = { sourceAppId, employeeId: httpEmployeeId };
    try {
      const shift = await http()
        .post(`${base}/shifts`)
        .set('x-test-member', approverId)
        .send({
          name: 'Synthetic day',
          timeZone: 'UTC',
          startsAt: shiftStart,
          endsAt: shiftEnd,
        })
        .expect(201);
      const shiftId = (shift.body as { id: string }).id;
      await http()
        .post(`${base}/shifts/${shiftId}/assignments`)
        .set('x-test-member', approverId)
        .send(ref)
        .expect(201);
      await http()
        .post(`${base}/events`)
        .set('x-test-member', approverId)
        .set('idempotency-key', randomUUID())
        .send({ employee: ref, kind: 'in', eventAt: checkIn })
        .expect(403);
      for (const [kind, eventAt] of [
        ['in', checkIn],
        ['out', checkOut],
      ]) {
        await http()
          .post(`${base}/events`)
          .set('x-test-member', actorId)
          .set('idempotency-key', randomUUID())
          .send({ employee: ref, kind, eventAt })
          .expect(201);
      }
      const requestCreated = await http()
        .post(`${base}/requests`)
        .set('x-test-member', actorId)
        .send({
          employee: ref,
          type: 'leave',
          startsAt: new Date(now + 86_400_000).toISOString(),
          endsAt: new Date(now + 90_000_000).toISOString(),
          reason: 'Synthetic personal leave',
        })
        .expect(201);
      const requestId = (requestCreated.body as { id: string }).id;
      await http()
        .post(`${base}/requests/${requestId}/actions/submit`)
        .set('x-test-member', actorId)
        .send({ expectedVersion: 1 })
        .expect(201);
      await http()
        .post(`${base}/requests/${requestId}/actions/approve`)
        .set('x-test-member', actorId)
        .send({ expectedVersion: 2 })
        .expect(403);
      await http()
        .post(`${base}/requests/${requestId}/actions/approve`)
        .set('x-test-member', approverId)
        .send({ expectedVersion: 2 })
        .expect(201);
      const period = await http()
        .post(`${base}/periods`)
        .set('x-test-member', approverId)
        .send({
          startsAt: periodStart,
          endsAt: periodEnd,
          timeZone: 'UTC',
          ruleVersion: 'synthetic-reviewed-v1',
        })
        .expect(201);
      const periodId = (period.body as { id: string }).id;
      const confirmed = await http()
        .post(`${base}/periods/${periodId}/actions/confirm`)
        .set('x-test-member', approverId)
        .send({})
        .expect(201);
      expect(confirmed.body).toMatchObject({
        revision: 1,
        snapshot: {
          status: 'confirmed',
          lines: [
            {
              employee: { tenantId, sourceAppId, employeeId: httpEmployeeId },
              observedMinutes: 1,
            },
          ],
        },
      });
      expect(
        (
          await client.query<{ revision: number }>(
            `SELECT revision FROM attendance_snapshots
           WHERE tenant_id=$1 AND application_id=$2 AND period_id=$3`,
            [tenantId, httpAppId, periodId],
          )
        ).rows,
      ).toEqual([{ revision: 1 }]);
      grantActive = false;
      await http()
        .post(`${base}/periods/${periodId}/actions/confirm`)
        .set('x-test-member', approverId)
        .send({})
        .expect(503);
      expect(
        (
          await client.query<{ revision: number }>(
            `SELECT revision FROM attendance_snapshots
             WHERE tenant_id=$1 AND application_id=$2 AND period_id=$3`,
            [tenantId, httpAppId, periodId],
          )
        ).rows,
      ).toEqual([{ revision: 1 }]);
    } finally {
      await app.close();
    }
  });
});
