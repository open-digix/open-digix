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
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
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
import { attendanceSchedulingMigration } from './attendance-scheduling.migration';
import { attendanceDailyMigration } from './attendance-daily.migration';
import { attendanceCalendarMigration } from './attendance-calendar.migration';
import { attendanceGraceMigration } from './attendance-grace.migration';
import { AttendanceDailyRepository } from './attendance-daily.repository';
import { AttendanceDailyService } from './attendance-daily.service';
import { attendanceCorrectionMigration } from './attendance-correction.migration';
import { attendanceExclusionMigration } from './attendance-exclusion.migration';
import { attendanceEmployeeShareMigration } from '../app-shares/hr-employee-read.migration';
import { HrEmployeeReadService } from '../app-shares/hr-employee-read.service';
import { C2EmployeeProjectionSource } from './attendance.c2-source';
import { EmployeesRepository } from '../employees/employees.repository';
import { EmployeesService } from '../employees/employees.service';
import type { AuditService } from '../audit/audit.service';
import type { IdempotencyService } from '../idempotency/idempotency.service';
import type { OptimisticVersionService } from '../versioning/optimistic-version.service';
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
    await client.query(attendanceEmployeeShareMigration.sql);
    await client.query(attendanceSchedulingMigration.sql);
    await client.query(attendanceDailyMigration.sql);
    await client.query(attendanceCorrectionMigration.sql);
    await client.query(attendanceExclusionMigration.sql);
    await client.query(attendanceCalendarMigration.sql);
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
    // A period created before #294 must retain the published v1 threshold.
    await client.query(
      `INSERT INTO attendance_periods
        (tenant_id, application_id, application_version_id, starts_at, ends_at,
         time_zone, rule_version, created_by_membership_id)
       VALUES ($1,$2,$3,'2024-11-30T17:00:00Z','2024-12-31T17:00:00Z',
         'Asia/Ho_Chi_Minh','vn-office-v1',$4)`,
      [tenantId, appId, versionId, actorId],
    );
    await client.query(attendanceGraceMigration.sql);
  });

  afterAll(async () => {
    if (client) {
      await client.query('ROLLBACK');
      client.release();
    }
    if (pool) await pool.end();
  });

  it('migrates the old v1 grace and pins review/confirm to each period version', async () => {
    const testPool = {
      query: (sql: string, params?: unknown[]) => client.query(sql, params),
    } as unknown as Pool;
    class TestRepository extends AttendanceRepository {
      override async transaction<T>(
        fn: (connection: PoolClient) => Promise<T>,
      ): Promise<T> {
        return fn(client);
      }
    }
    const repo = new TestRepository(testPool);
    const ref = { tenantId, sourceAppId, employeeId: randomUUID() };
    const actor = { ...scope, actorMembershipId: actorId };
    const service = new AttendanceService(
      repo,
      new EmployeeSourceAdapter({
        resolve: () =>
          Promise.resolve({
            ref,
            membershipId: actorId,
            approverMembershipId: approverId,
            status: 'active',
            effectiveFrom: '2020-01-01T00:00:00Z',
            effectiveTo: null,
            sourceVersion: 1,
            grantId: randomUUID(),
          }),
      }),
    );
    const old = await client.query<{
      id: string;
      late_grace_minutes: number;
    }>(
      `SELECT id, late_grace_minutes FROM attendance_periods
       WHERE tenant_id=$1 AND application_id=$2 AND rule_version='vn-office-v1'`,
      [tenantId, appId],
    );
    expect(old.rows[0].late_grace_minutes).toBe(5);
    const custom = await service.createPeriod(actor, {
      startsAt: '2024-09-30T17:00:00Z',
      endsAt: '2024-10-31T17:00:00Z',
      timeZone: 'Asia/Ho_Chi_Minh',
      ruleVersion: 'tenant-grace-v1',
      lateGraceMinutes: 0,
    });
    for (const day of ['2024-10-15', '2024-12-15']) {
      const shift = await repo.createShift({
        ...actor,
        name: 'Day',
        timeZone: 'Asia/Ho_Chi_Minh',
        startsAt: `${day}T08:00:00+07:00`,
        endsAt: `${day}T17:00:00+07:00`,
      });
      if (!shift) throw new Error('Fixture shift missing');
      await repo.createAssignment(client, {
        ...actor,
        shift,
        employee: ref,
        sourceVersion: 1,
        sourceGrantId: randomUUID(),
      });
      for (const [kind, clock] of [
        ['in', '08:05:00'],
        ['out', '16:55:00'],
      ] as const) {
        await repo.createEvent(client, {
          ...actor,
          employee: ref,
          versionId,
          kind,
          source: 'web',
          sourceKey: randomUUID(),
          eventAt: `${day}T${clock}+07:00`,
        });
      }
    }
    const baseline = await service.reviewPeriod(actor, old.rows[0].id);
    expect(baseline.lines[0]).toMatchObject({
      observedMinutes: 530,
      punctuality: {
        lateMinutes: 5,
        earlyMinutes: 5,
        lateWithinGrace: true,
        earlyWithinGrace: true,
      },
    });
    const confirmedOld = await service.confirmPeriod(actor, old.rows[0].id);
    expect(confirmedOld.snapshot.lines[0].punctuality).toEqual(
      baseline.lines[0].punctuality,
    );
    const reviewedCustom = await service.reviewPeriod(actor, custom.id);
    expect(reviewedCustom.lines[0].punctuality).toMatchObject({
      lateMinutes: 5,
      earlyMinutes: 5,
      lateWithinGrace: false,
      earlyWithinGrace: false,
    });
    const confirmedCustom = await service.confirmPeriod(actor, custom.id);
    expect(confirmedCustom.snapshot.lines[0].punctuality).toEqual(
      reviewedCustom.lines[0].punctuality,
    );
    await expect(
      service.createPeriod(actor, {
        startsAt: '2024-08-31T17:00:00Z',
        endsAt: '2024-09-30T17:00:00Z',
        timeZone: 'Asia/Ho_Chi_Minh',
        ruleVersion: 'tenant-grace-v1',
        lateGraceMinutes: 6,
      }),
    ).rejects.toThrow(ConflictException);
    expect(
      (await repo.latestSnapshot(client, scope, old.rows[0].id))?.snapshot,
    ).toEqual(confirmedOld.snapshot);
  });

  it('executes createShift, template scheduling and preview/apply/list/cancel against PostgreSQL', async () => {
    const ref = { tenantId, sourceAppId, employeeId: randomUUID() };
    const grantId = randomUUID();
    const dailyScope = { ...scope, actorMembershipId: actorId };
    const testPool = {
      query: (sql: string, params?: unknown[]) => client.query(sql, params),
    } as unknown as Pool;
    class TestRepository extends AttendanceRepository {
      override async transaction<T>(
        fn: (connection: PoolClient) => Promise<T>,
      ): Promise<T> {
        await client.query('SAVEPOINT daily_integration');
        try {
          const value = await fn(client);
          await client.query('RELEASE SAVEPOINT daily_integration');
          return value;
        } catch (error) {
          await client.query('ROLLBACK TO SAVEPOINT daily_integration');
          throw error;
        }
      }
    }
    const attendance = new TestRepository(testPool);
    const source = {
      source: {
        resolve: () =>
          Promise.resolve({
            ref,
            membershipId: actorId,
            approverMembershipId: approverId,
            status: 'active' as const,
            effectiveFrom: '2020-01-01T00:00:00Z',
            effectiveTo: null,
            sourceVersion: 1,
            grantId,
            departmentRef: 'synthetic-team',
          }),
      },
    } as unknown as EmployeeSourceAdapter;
    const service = new AttendanceService(attendance, source);
    const daily = new AttendanceDailyService(
      new AttendanceDailyRepository(testPool),
      attendance,
      source,
    );
    const legacy = await service.createShift(dailyScope, {
      name: 'SQL createShift',
      timeZone: 'Asia/Ho_Chi_Minh',
      startsAt: '2030-03-01T01:00:00Z',
      endsAt: '2030-03-01T02:00:00Z',
    });
    expect(legacy.id).toBeTruthy();
    const template = await client.query<{ id: string }>(
      `INSERT INTO attendance_shift_templates
       (tenant_id, application_id, application_version_id, name, time_zone,
        starts_at, ends_at, created_by_membership_id)
       VALUES ($1,$2,$3,'Night','Asia/Ho_Chi_Minh','22:00','06:00',$4) RETURNING id`,
      [tenantId, appId, versionId, actorId],
    );
    const templateId = template.rows[0].id;
    const single = await service.scheduleTemplate(dailyScope, templateId, ref, {
      fromDate: '2030-03-02',
      toDate: '2030-03-02',
      weekdays: [6],
      excludedDates: [],
    });
    expect(single).toMatchObject({ count: 1 });
    const selection = {
      templateId,
      employees: [ref],
      fromDate: '2030-03-03',
      toDate: '2030-03-03',
      weekdays: [0],
      excludedDates: [],
    };
    const preview = await daily.preview(dailyScope, selection);
    expect(preview).toMatchObject({ canApply: true, count: 1 });
    const applied = await daily.apply(
      dailyScope,
      selection,
      preview.previewToken,
      randomUUID(),
    );
    expect(applied).toMatchObject({ count: 1, replayed: false });
    const id = applied.assignments[0].id;
    await client.query(
      `INSERT INTO attendance_team_scopes
        (tenant_id, application_id, membership_id, source_application_id, unit_ref)
       VALUES ($1,$2,$3,$4,$5)`,
      [tenantId, appId, actorId, sourceAppId, 'synthetic-team'],
    );
    expect(
      (
        await daily.list(dailyScope, {
          fromDate: '2030-03-03',
          toDate: '2030-03-03',
          limit: 10,
          cursor: null,
        })
      ).items.map((shift) => shift.id),
    ).toContain(id);
    expect((await daily.detail(dailyScope, id)).id).toBe(id);
    const cancelled = await daily.cancel(
      dailyScope,
      id,
      1,
      'Synthetic cancellation',
    );
    expect(cancelled).toMatchObject({
      id,
      status: 'cancelled',
      lockVersion: 2,
    });
  });

  it('confirms a December night shift with January punch-out without duplicating it in January', async () => {
    const ref = { tenantId, sourceAppId, employeeId: randomUUID() };
    const testPool = {
      query: (sql: string, params?: unknown[]) => client.query(sql, params),
    } as unknown as Pool;
    class TestRepository extends AttendanceRepository {
      override async transaction<T>(
        fn: (connection: PoolClient) => Promise<T>,
      ): Promise<T> {
        return fn(client);
      }
    }
    const repo = new TestRepository(testPool);
    const scopeWithActor = { ...scope, actorMembershipId: actorId };
    const source = {
      source: {
        resolve: () =>
          Promise.resolve({
            ref,
            membershipId: actorId,
            approverMembershipId: approverId,
            status: 'active' as const,
            effectiveFrom: '2020-01-01T00:00:00Z',
            effectiveTo: null,
            sourceVersion: 1,
            grantId: randomUUID(),
          }),
      },
    } as unknown as EmployeeSourceAdapter;
    const service = new AttendanceService(repo, source);
    const shifts = [
      ['2025-12-31T15:00:00Z', '2025-12-31T23:00:00Z'],
      ['2026-01-01T15:00:00Z', '2026-01-01T23:00:00Z'],
    ];
    for (const [startsAt, endsAt] of shifts) {
      const shift = await repo.createShift({
        ...scopeWithActor,
        name: 'Night',
        timeZone: 'Asia/Ho_Chi_Minh',
        startsAt,
        endsAt,
      });
      if (!shift) throw new Error('Fixture shift missing');
      await repo.createAssignment(client, {
        ...scopeWithActor,
        shift,
        employee: ref,
        sourceVersion: 1,
        sourceGrantId: randomUUID(),
      });
      for (const [kind, eventAt] of [
        ['in', startsAt],
        ['out', endsAt],
      ] as const) {
        await repo.createEvent(client, {
          ...scopeWithActor,
          employee: ref,
          versionId,
          kind,
          source: 'web',
          sourceKey: randomUUID(),
          eventAt,
        });
      }
    }
    const ids: string[] = [];
    for (const [startsAt, endsAt] of [
      ['2025-11-30T17:00:00Z', '2025-12-31T17:00:00Z'],
      ['2025-12-31T17:00:00Z', '2026-01-31T17:00:00Z'],
    ]) {
      const row = await client.query<{ id: string }>(
        `INSERT INTO attendance_periods
          (tenant_id, application_id, application_version_id, starts_at,
           ends_at, time_zone, rule_version, created_by_membership_id)
         VALUES ($1,$2,$3,$4,$5,'Asia/Ho_Chi_Minh','approved-v1',$6) RETURNING id`,
        [tenantId, appId, versionId, startsAt, endsAt, actorId],
      );
      ids.push(row.rows[0].id);
    }
    const december = await service.reviewPeriod(scopeWithActor, ids[0]);
    expect(december).toMatchObject({
      exceptions: [],
      lines: [{ observedMinutes: 480 }],
    });
    const confirmed = await service.confirmPeriod(scopeWithActor, ids[0]);
    expect(confirmed.snapshot.lines).toHaveLength(1);
    expect(confirmed.snapshot.lines[0].eventIds).toHaveLength(2);
    const january = await service.reviewPeriod(scopeWithActor, ids[1]);
    expect(january).toMatchObject({
      exceptions: [],
      lines: [{ observedMinutes: 480 }],
    });
    expect(january.lines[0].assignmentId).not.toBe(
      december.lines[0].assignmentId,
    );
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

  it('stores an approved correction as immutable tenant-scoped evidence', async () => {
    const correction = await repository.createRequest(
      {
        ...scope,
        versionId,
        employee: { tenantId, sourceAppId, employeeId },
        actorMembershipId: actorId,
        approverMembershipId: approverId,
        type: 'correction',
        startsAt: from,
        endsAt: to,
        reason: 'Missing checkout evidence',
      },
      client,
    );
    await repository.transitionRequest(
      {
        ...scope,
        id: correction.id,
        expectedVersion: 1,
        from: 'draft',
        to: 'submitted',
        actorMembershipId: actorId,
        decision: false,
        reason: null,
      },
      client,
    );
    await repository.transitionRequest(
      {
        ...scope,
        id: correction.id,
        expectedVersion: 2,
        from: 'submitted',
        to: 'approved',
        actorMembershipId: approverId,
        decision: true,
        reason: null,
      },
      client,
    );
    const assignments = await repository.assignments(scope, from, to, client);
    const adjustment = await repository.createAdjustment(client, {
      ...scope,
      requestId: correction.id,
      requestVersion: 3,
      assignmentId: assignments[0].id,
      actorMembershipId: approverId,
      kind: 'out',
      eventAt: to,
      evidence: 'Verified exit log',
      reason: 'Missing checkout evidence',
    });
    expect(adjustment).toMatchObject({
      requestId: correction.id,
      requestVersion: 3,
      approvedByMembershipId: approverId,
    });
    expect(
      await repository.requestAdjustments(scope, correction.id, client),
    ).toHaveLength(1);
    expect(
      await repository.adjustments(scope, from, to, client),
    ).toContainEqual(adjustment);
    expect(
      await repository.adjustments(
        { tenantId: otherTenantId, applicationId: otherAppId },
        from,
        to,
        client,
      ),
    ).toEqual([]);
    await client.query('SAVEPOINT adjustment_immutable');
    await expect(
      client.query('DELETE FROM attendance_adjustments WHERE id=$1', [
        adjustment?.id,
      ]),
    ).rejects.toThrow('append-only');
    await client.query('ROLLBACK TO SAVEPOINT adjustment_immutable');
  });

  it('pages events, requests and matrix employees with tenant and employee filters', async () => {
    const own = { tenantId, sourceAppId, employeeId };
    const stranger = { tenantId, sourceAppId, employeeId: randomUUID() };
    const wide = {
      from: '2026-12-05T00:00:00.000Z',
      to: '2026-12-08T00:00:00.000Z',
    };
    // Matrix rows: one employee with a shift in the period, none elsewhere.
    await expect(
      repository.periodEmployeePage(scope, wide.from, wide.to, 20, 0, client),
    ).resolves.toEqual({ items: [own], hasMore: false });
    await expect(
      repository.periodEmployeePage(
        { tenantId: otherTenantId, applicationId: otherAppId },
        wide.from,
        wide.to,
        20,
        0,
        client,
      ),
    ).resolves.toEqual({ items: [], hasMore: false });
    const shifts = await repository.periodAssignments(
      scope,
      wide.from,
      wide.to,
      client,
      own,
    );
    expect(shifts).toHaveLength(1);
    await expect(
      repository.periodAssignments(scope, wide.from, wide.to, client, stranger),
    ).resolves.toEqual([]);
    const evidence = await repository.assignmentEvidence(
      scope,
      shifts[0],
      client,
    );
    expect(evidence.complete).toBe(true);
    expect(evidence.events.map((item) => item.kind)).toEqual(['in', 'out']);
    expect(evidence.adjustments).toHaveLength(1);

    // Event page: employee filter, then a cursor that continues the same filter.
    const first = await repository.eventPage(
      scope,
      { ...wide, limit: 1, cursor: null, employee: own },
      client,
    );
    expect(first.items).toHaveLength(1);
    expect(first.nextCursor).not.toBeNull();
    const [eventAt, id] = JSON.parse(
      Buffer.from(first.nextCursor!, 'base64url').toString('utf8'),
    ) as [string, string];
    const second = await repository.eventPage(
      scope,
      { ...wide, limit: 1, cursor: { eventAt, id }, employee: own },
      client,
    );
    expect(second.items.map((item) => item.kind)).toEqual(['out']);
    expect(second.nextCursor).toBeNull();
    await expect(
      repository.eventPage(
        scope,
        { ...wide, limit: 50, cursor: null, employee: stranger },
        client,
      ),
    ).resolves.toEqual({ items: [], nextCursor: null });

    // Request page: only creator/approver, filtered by type and status.
    const corrections = await repository.requestPage(
      scope,
      actorId,
      { ...wide, limit: 50, cursor: null, type: 'correction' },
      client,
    );
    expect(corrections.items).toHaveLength(1);
    expect(corrections.items[0]).toMatchObject({
      type: 'correction',
      status: 'approved',
    });
    await expect(
      repository.requestPage(
        scope,
        approverId,
        { ...wide, limit: 50, cursor: null, status: 'draft' },
        client,
      ),
    ).resolves.toEqual({ items: [], nextCursor: null });
    await expect(
      repository.requestPage(
        scope,
        randomUUID(),
        { ...wide, limit: 50, cursor: null },
        client,
      ),
    ).resolves.toEqual({ items: [], nextCursor: null });
    const history = await repository.requestHistory(
      scope,
      corrections.items[0].id,
      client,
    );
    expect(history.map((item) => item.toStatus)).toEqual([
      'submitted',
      'approved',
    ]);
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
    const shiftStart = new Date(now - 300_000).toISOString();
    const checkIn = new Date(now - 240_000).toISOString();
    const checkOut = new Date(now - 180_000).toISOString();
    const shiftEnd = new Date(now - 120_000).toISOString();
    const periodStart = new Date(now - 360_000).toISOString();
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
      const inbox = await http()
        .get(`${base}/requests/inbox`)
        .set('x-test-member', approverId)
        .expect(200);
      expect(inbox.body).toEqual([
        expect.objectContaining({ id: requestId, status: 'submitted' }),
      ]);
      await http()
        .get(`${base}/requests/inbox`)
        .set('x-test-member', actorId)
        .expect(403);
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
      const expectedRef = { tenantId, sourceAppId, employeeId: httpEmployeeId };
      const review = await http()
        .get(`${base}/periods/${periodId}/review`)
        .set('x-test-member', approverId)
        .expect(200);
      expect(
        (review.body as { summary: { employees: unknown[] } }).summary
          .employees,
      ).toEqual([
        {
          employee: expectedRef,
          shiftCount: 1,
          observedMinutes: 1,
          adjustedMinutes: null,
          exceptionCount: 0,
        },
      ]);
      const matrix = await http()
        .get(`${base}/periods/${periodId}/timesheet/matrix`)
        .set('x-test-member', approverId)
        .expect(200);
      expect(matrix.body).toMatchObject({
        nextOffset: null,
        sourceComplete: true,
        rows: [
          {
            employee: expectedRef,
            totals: { shiftCount: 1, observedMinutes: 1, exceptionCount: 0 },
          },
        ],
      });
      const matrixBody = matrix.body as {
        days: string[];
        rows: Array<{ cells: Array<{ status: string }> }>;
      };
      expect(matrixBody.days).toContain(shiftStart.slice(0, 10));
      expect(
        matrixBody.rows[0].cells.filter((cell) => cell.status === 'ok'),
      ).toHaveLength(1);
      const filtered = await http()
        .get(`${base}/events/page`)
        .query({
          from: periodStart,
          to: periodEnd,
          sourceAppId,
          employeeId: httpEmployeeId,
        })
        .set('x-test-member', approverId)
        .expect(200);
      expect(
        (filtered.body as { items: Array<{ kind: string }> }).items.map(
          (item) => item.kind,
        ),
      ).toEqual(['in', 'out']);
      await http()
        .get(`${base}/events/page`)
        .query({ from: periodStart, to: periodEnd, employeeId: httpEmployeeId })
        .set('x-test-member', approverId)
        .expect(422);
      grantActive = false;
      await http()
        .get(`${base}/periods/${periodId}/timesheet/matrix`)
        .set('x-test-member', approverId)
        .expect(503);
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

  it('reads a real Employee record only through a field-scoped C2 grant and stops after revoke', async () => {
    const sourceVersionId = randomUUID();
    const sharedEmployeeId = randomUUID();
    await client.query(
      `INSERT INTO application_versions
        (id, tenant_id, application_id, version, schema_version, status,
         definition, definition_checksum, created_by_membership_id)
       VALUES ($1,$2,$3,1,'2.5','published',$4::jsonb,$5,$6)`,
      [
        sourceVersionId,
        tenantId,
        sourceAppId,
        JSON.stringify({ features: [{ id: 'hr.employees', version: 1 }] }),
        'd'.repeat(64),
        actorId,
      ],
    );
    await client.query(
      `INSERT INTO employee_records
        (id, tenant_id, application_id, application_version_id,
         employee_code, full_name, work_email, department_ref, position_ref,
         account_membership_id, approver_membership_id, employment_status,
         effective_from, created_by_membership_id)
       VALUES ($1,$2,$3,$4,'C2-001','Private employee name',
         'private@example.test','unit-a','role-a',$5,$6,'active',$7,$5)`,
      [
        sharedEmployeeId,
        tenantId,
        sourceAppId,
        sourceVersionId,
        actorId,
        approverId,
        '2026-01-01T00:00:00Z',
      ],
    );
    const testPool = {
      query: (sql: string, params?: unknown[]) => client.query(sql, params),
    } as unknown as Pool;
    const auth = {
      requireAppAccess: jest
        .fn()
        .mockImplementation(
          (input: {
            tenantId: string;
            applicationId: string;
            membershipId: string;
          }) => {
            if (
              input.tenantId !== tenantId ||
              input.applicationId !== appId ||
              input.membershipId !== actorId
            ) {
              return Promise.reject(
                new ForbiddenException('Wrong target role.'),
              );
            }
            return Promise.resolve({ roleCodes: ['employee'] });
          },
        ),
      requirePermission: jest.fn().mockResolvedValue({
        roleCodes: ['publisher'],
        permissions: ['hr.employees.employees.update'],
      }),
      requireApplication: jest.fn().mockResolvedValue({ id: appId }),
    } as unknown as AppAuthorizationService;
    const employees = new EmployeesService(
      new EmployeesRepository(testPool),
      {} as IdempotencyService,
      {} as OptimisticVersionService,
    );
    const audit = {
      record: jest.fn().mockResolvedValue(undefined),
    } as unknown as AuditService;
    const reader = new HrEmployeeReadService(testPool, auth, employees, audit);
    const source = new C2EmployeeProjectionSource(reader);
    const actor = { tenantId, membershipId: actorId };
    const resolve = {
      targetAppId: appId,
      actorMembershipId: actorId,
      employee: { tenantId, sourceAppId, employeeId: sharedEmployeeId },
      at: '2026-12-06T09:00:00Z',
    };
    const narrowGrant = await client.query<{ id: string }>(
      `INSERT INTO hr_employee_read_grants
        (tenant_id, source_application_id, target_application_id,
         record_ids, fields, target_roles, expires_at,
         created_by_membership_id)
       VALUES ($1,$2,$3,ARRAY[$4::uuid],ARRAY['employmentStatus']::text[],
         ARRAY['employee']::text[],'2099-01-01T00:00:00Z',$5)
       RETURNING id`,
      [tenantId, sourceAppId, appId, sharedEmployeeId, actorId],
    );
    await expect(source.resolve(resolve)).rejects.toThrow(NotFoundException);
    const expiredGrant = await client.query<{ id: string }>(
      `INSERT INTO hr_employee_read_grants
        (tenant_id, source_application_id, target_application_id,
         record_ids, fields, target_roles, effective_from, expires_at,
         created_by_membership_id)
       VALUES ($1,$2,$3,ARRAY[$4::uuid],
         ARRAY['accountMembershipId','approverMembershipId','employmentStatus',
           'effectiveFrom','effectiveTo','lockVersion',
           'departmentRef','positionRef']::text[],
         ARRAY['employee']::text[], '2020-01-01T00:00:00Z',
         '2021-01-01T00:00:00Z',$5)
       RETURNING id`,
      [tenantId, sourceAppId, appId, sharedEmployeeId, actorId],
    );
    await expect(source.resolve(resolve)).rejects.toThrow(NotFoundException);
    expect(narrowGrant.rows[0].id).not.toBe(expiredGrant.rows[0].id);
    const grantId = await reader.grant(actor, {
      sourceAppId,
      targetAppId: appId,
      employeeIds: [sharedEmployeeId],
      targetRoles: ['employee'],
      expiresAt: '2099-01-01T00:00:00Z',
    });
    const projection = await source.resolve(resolve);
    await expect(
      source.selfEmployeeRef({
        tenantId,
        targetAppId: appId,
        actorMembershipId: actorId,
      }),
    ).resolves.toEqual(resolve.employee);
    expect(projection).toMatchObject({
      ref: resolve.employee,
      membershipId: actorId,
      approverMembershipId: approverId,
      sourceVersion: 1,
      grantId,
    });
    expect(JSON.stringify(projection)).not.toContain('private@example.test');
    expect(JSON.stringify(projection)).not.toContain('Private employee name');
    await expect(
      source.resolve({
        ...resolve,
        employee: { ...resolve.employee, employeeId: randomUUID() },
      }),
    ).rejects.toThrow(NotFoundException);
    await expect(
      source.resolve({
        ...resolve,
        actorMembershipId: approverId,
      }),
    ).rejects.toThrow(ForbiddenException);
    class C2HttpRepository extends AttendanceRepository {
      override async transaction<T>(
        fn: (connection: PoolClient) => Promise<T>,
      ): Promise<T> {
        await client.query('SAVEPOINT attendance_c2_http');
        try {
          const result = await fn(client);
          await client.query('RELEASE SAVEPOINT attendance_c2_http');
          return result;
        } catch (error) {
          await client.query('ROLLBACK TO SAVEPOINT attendance_c2_http');
          throw error;
        }
      }
    }
    const moduleRef = await Test.createTestingModule({
      controllers: [AttendanceController],
      providers: [
        {
          provide: AttendanceRepository,
          useValue: new C2HttpRepository(testPool),
        },
        AttendanceService,
        {
          provide: EmployeeSourceAdapter,
          useValue: new EmployeeSourceAdapter(source),
        },
        { provide: AppAuthorizationService, useValue: auth },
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
    const eventAt = new Date().toISOString();
    const eventFrom = new Date(Date.now() - 60_000).toISOString();
    const eventTo = new Date(Date.now() + 60_000).toISOString();
    const base = `/v1/apps/${appId}/attendance`;
    const http = () => request(app.getHttpServer());
    const eventBody = {
      employee: { sourceAppId, employeeId: sharedEmployeeId },
      kind: 'in',
      eventAt,
    };
    try {
      await http()
        .post(`${base}/events`)
        .set('x-test-member', approverId)
        .set('idempotency-key', randomUUID())
        .send(eventBody)
        .expect(403);
      const recorded = await http()
        .post(`${base}/events`)
        .set('x-test-member', actorId)
        .set('idempotency-key', randomUUID())
        .send(eventBody)
        .expect(201);
      const recordedId = (recorded.body as { id: string }).id;
      const before = await http()
        .get(`${base}/events`)
        .query({ from: eventFrom, to: eventTo })
        .set('x-test-member', actorId)
        .expect(200);
      expect(before.body).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: recordedId })]),
      );
      await reader.revoke(actor, sourceAppId, grantId, 1);
      const after = await http()
        .get(`${base}/events`)
        .query({ from: eventFrom, to: eventTo })
        .set('x-test-member', actorId)
        .expect(200);
      expect(after.body).not.toEqual(
        expect.arrayContaining([expect.objectContaining({ id: recordedId })]),
      );
      await http()
        .post(`${base}/events`)
        .set('x-test-member', actorId)
        .set('idempotency-key', randomUUID())
        .send(eventBody)
        .expect(404);
      const persisted = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM attendance_events
         WHERE tenant_id=$1 AND application_id=$2 AND employee_id=$3
           AND event_at=$4`,
        [tenantId, appId, sharedEmployeeId, eventAt],
      );
      expect(persisted.rows[0].count).toBe(1);
    } finally {
      await app.close();
    }
    await expect(source.resolve(resolve)).rejects.toThrow(NotFoundException);
    await expect(
      reader.readProjection({
        ...resolve,
        grantId,
        grantRevision: 1,
      }),
    ).resolves.toBeNull();
    await expect(reader.revoke(actor, sourceAppId, grantId, 1)).rejects.toThrow(
      ConflictException,
    );
    const stored = await client.query<{ revision: number; status: string }>(
      `SELECT revision, status FROM hr_employee_read_grants WHERE id=$1`,
      [grantId],
    );
    expect(stored.rows).toEqual([{ revision: 2, status: 'revoked' }]);
    const history = await client.query<{
      action: string;
      revision: number;
      actor_membership_id: string;
    }>(
      `SELECT action, revision, actor_membership_id
       FROM hr_employee_read_grant_history WHERE grant_id=$1
       ORDER BY revision`,
      [grantId],
    );
    expect(history.rows).toEqual([
      { action: 'granted', revision: 1, actor_membership_id: actorId },
      { action: 'revoked', revision: 2, actor_membership_id: actorId },
    ]);
  });
});
