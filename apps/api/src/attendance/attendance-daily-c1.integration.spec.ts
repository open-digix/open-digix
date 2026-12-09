import { randomUUID } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
import { getDatabaseConfig } from '../database/database.config';
import { migrateDatabase } from '../database/migration-runner';
import { attendanceMigration } from './attendance.migration';
import { attendanceSchedulingMigration } from './attendance-scheduling.migration';
import { attendanceDailyMigration } from './attendance-daily.migration';
import { attendanceCalendarMigration } from './attendance-calendar.migration';
import { AttendanceDailyRepository } from './attendance-daily.repository';

const integration = process.env.ATTENDANCE_TEST_DB ? describe : describe.skip;

integration('daily schedule C1 PostgreSQL integration', () => {
  let pool: Pool;
  let client: PoolClient;
  let repo: AttendanceDailyRepository;
  const tenantId = randomUUID();
  const appId = randomUUID();
  const actorId = randomUUID();
  const versionId = randomUUID();
  const employeeId = randomUUID();
  const shiftId = randomUUID();
  const scope = { tenantId, applicationId: appId, actorMembershipId: actorId };

  beforeAll(async () => {
    const config = getDatabaseConfig();
    if (process.env.ATTENDANCE_TEST_DB === config.database)
      throw new Error('ATTENDANCE_TEST_DB must be a separate test database.');
    pool = new Pool({ ...config, database: process.env.ATTENDANCE_TEST_DB });
    await migrateDatabase(pool);
    client = await pool.connect();
    await client.query('BEGIN');
    for (const [table, migration] of [
      ['attendance_shifts', attendanceMigration],
      ['attendance_shift_templates', attendanceSchedulingMigration],
      ['attendance_daily_history', attendanceDailyMigration],
      ['attendance_day_calendars', attendanceCalendarMigration],
    ] as const) {
      const { rows } = await client.query<{ exists: string | null }>(
        'SELECT to_regclass($1) AS exists',
        [table],
      );
      if (!rows[0].exists) await client.query(migration.sql);
    }
    repo = new AttendanceDailyRepository(pool);
    await client.query(
      `INSERT INTO tenants (id, slug, name) VALUES ($1,$2,'Attendance C1 test')`,
      [tenantId, `attendance_${tenantId.replaceAll('-', '')}`],
    );
    await client.query(
      `INSERT INTO applications (id, tenant_id, app_key, name, status)
       VALUES ($1,$2,$3,'Attendance C1 test','active')`,
      [appId, tenantId, `attendance_${appId.replaceAll('-', '')}`],
    );
    await client.query(
      `INSERT INTO identity_users (id, identity_issuer, identity_subject, display_name)
       VALUES ($1,'attendance-test',$2,'Synthetic actor')`,
      [actorId, actorId],
    );
    await client.query(
      `INSERT INTO tenant_memberships (id, tenant_id, user_id) VALUES ($1,$2,$3)`,
      [actorId, tenantId, actorId],
    );
    await client.query(
      `INSERT INTO application_versions
       (id, tenant_id, application_id, version, schema_version, status,
        definition, definition_checksum, created_by_membership_id)
       VALUES ($1,$2,$3,1,'2.5','published','{}'::jsonb,$4,$5)`,
      [versionId, tenantId, appId, 'a'.repeat(64), actorId],
    );
    await client.query(
      `INSERT INTO attendance_shifts
       (id, tenant_id, application_id, application_version_id, name,
        time_zone, starts_at, ends_at, local_start_date, created_by_membership_id)
       VALUES ($1,$2,$3,$4,'Night','Asia/Ho_Chi_Minh',
        '2026-12-31T15:00:00Z','2026-12-31T23:00:00Z','2026-12-31',$5)`,
      [shiftId, tenantId, appId, versionId, actorId],
    );
    await client.query(
      `INSERT INTO attendance_assignments
       (tenant_id, application_id, application_version_id, shift_id,
        source_application_id, employee_id, source_version, source_grant_id,
        starts_at, ends_at, created_by_membership_id)
       VALUES ($1,$2,$3,$4,$2,$5,1,$2,
        '2026-12-31T15:00:00Z','2026-12-31T23:00:00Z',$6)`,
      [tenantId, appId, versionId, shiftId, employeeId, actorId],
    );
  });

  afterAll(async () => {
    if (client) {
      await client.query('ROLLBACK');
      client.release();
    }
    if (pool) await pool.end();
  });

  it('stores calendar revisions and team scopes in the correct tenant/app', async () => {
    const calendar = await repo.createCalendar(
      scope,
      {
        effectiveFrom: '2026-01-01',
        unitRef: 'dept-1',
        days: [{ date: '2026-12-31', kind: 'holiday' }],
      },
      client,
    );
    expect(await repo.calendars(scope, '2026-12-31', client)).toMatchObject([
      { id: calendar.id, unitRef: 'dept-1' },
    ]);
    await client.query(
      `INSERT INTO attendance_team_scopes
        (tenant_id, application_id, membership_id, source_application_id, unit_ref)
       VALUES ($1,$2,$3,$2,'dept-1')`,
      [tenantId, appId, actorId],
    );
    expect(await repo.hasTeamScope(scope, appId, 'dept-1', client)).toBe(true);
    expect(
      await repo.hasTeamScope(
        { ...scope, actorMembershipId: randomUUID() },
        appId,
        'dept-1',
        client,
      ),
    ).toBe(false);
  });

  it('edits both shift and assignment with append-only before/after history', async () => {
    const shift = await repo.detail(scope, shiftId, client);
    expect(shift?.localStartDate).toBe('2026-12-31');
    const result = await repo.edit(
      scope,
      shift!,
      {
        startsAt: '2026-12-31T14:00:00.000Z',
        endsAt: '2026-12-31T22:00:00.000Z',
      },
      'Move one hour',
      client,
    );
    expect(result).toMatchObject({
      id: shiftId,
      lockVersion: 2,
      startsAt: '2026-12-31T14:00:00.000Z',
      localStartDate: '2026-12-31',
    });
    const history = await repo.history(scope, shiftId, client);
    expect(history).toMatchObject([
      {
        reason: 'Move one hour',
        from: { lockVersion: 1 },
        to: { lockVersion: 2 },
      },
    ]);
    const assignments = await client.query<{ starts_at: Date }>(
      'SELECT starts_at FROM attendance_assignments WHERE id=$1',
      [shift!.assignmentId],
    );
    expect(assignments.rows[0].starts_at.toISOString()).toBe(result?.startsAt);
  });

  it('rejects a calendar version from a different application', async () => {
    const otherAppId = randomUUID();
    await client.query(
      `INSERT INTO applications (id, tenant_id, app_key, name, status)
       VALUES ($1,$2,$3,'Other attendance app','active')`,
      [otherAppId, tenantId, `attendance_${otherAppId.replaceAll('-', '')}`],
    );
    const foreign = await client.query<{ id: string }>(
      `INSERT INTO attendance_day_calendars
       (tenant_id, application_id, effective_from, days, created_by_membership_id)
       VALUES ($1,$2,'2026-01-01','[]'::jsonb,$3) RETURNING id`,
      [tenantId, otherAppId, actorId],
    );
    await client.query('SAVEPOINT cross_app_calendar');
    await expect(
      client.query(
        `UPDATE attendance_shifts SET calendar_version_id=$1
         WHERE tenant_id=$2 AND application_id=$3 AND id=$4`,
        [foreign.rows[0].id, tenantId, appId, shiftId],
      ),
    ).rejects.toMatchObject({ code: '23503' });
    await client.query('ROLLBACK TO SAVEPOINT cross_app_calendar');
  });
});
