import { ConflictException, Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import { DATABASE_POOL } from '../database/database.module';
import type { DailyShift, EmployeeRef } from './attendance.types';
import type { DailySelection } from './attendance-daily.input';

export type DailyScope = {
  tenantId: string;
  applicationId: string;
  actorMembershipId: string;
  isTenantAdmin?: boolean;
};
type Db = Pool | PoolClient;

interface DailyRow {
  id: string;
  assignment_id: string;
  application_version_id: string;
  source_version: number;
  tenant_id: string;
  source_application_id: string;
  employee_id: string;
  local_start_date: string;
  starts_at: Date;
  ends_at: Date;
  time_zone: string;
  template_id: string | null;
  template_fingerprint: string | null;
  schedule_batch_id: string | null;
  break_snapshot: { startsAt: string; endsAt: string } | null;
  schedule_status: DailyShift['status'];
  lock_version: number;
  calendar_version_id: string | null;
  holiday_override_reason: string | null;
}

const map = (row: DailyRow): DailyShift => ({
  id: row.id,
  assignmentId: row.assignment_id,
  applicationVersionId: row.application_version_id,
  sourceVersion: row.source_version,
  employeeRef: {
    tenantId: row.tenant_id,
    sourceAppId: row.source_application_id,
    employeeId: row.employee_id,
  },
  localStartDate: row.local_start_date,
  startsAt: row.starts_at.toISOString(),
  endsAt: row.ends_at.toISOString(),
  timeZone: row.time_zone,
  templateId: row.template_id,
  templateVersion: null,
  templateFingerprint: row.template_fingerprint,
  batchId: row.schedule_batch_id,
  breakSnapshot: row.break_snapshot,
  status: row.schedule_status,
  lockVersion: row.lock_version,
  ruleVersion: null,
  calendarVersionId: row.calendar_version_id,
  holidayOverrideReason: row.holiday_override_reason,
});

const base = `SELECT s.*, a.id AS assignment_id, a.source_application_id, a.employee_id,
  a.source_version,
  s.local_start_date::text AS local_start_date
  FROM attendance_shifts s JOIN attendance_assignments a
    ON a.tenant_id=s.tenant_id AND a.application_id=s.application_id AND a.shift_id=s.id
  WHERE s.tenant_id=$1 AND s.application_id=$2`;

@Injectable()
export class AttendanceDailyRepository {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  async calendars(scope: DailyScope, through: string, db: Db = this.pool) {
    const result = await db.query<{
      id: string;
      unit_ref: string | null;
      effective_from: string;
      days: { date: string; kind: 'holiday' | 'rest' }[];
    }>(
      `SELECT id, unit_ref, effective_from::text AS effective_from, days
         FROM attendance_day_calendars
        WHERE tenant_id=$1 AND application_id=$2
          AND effective_from <= $3::date
        ORDER BY effective_from DESC, revision DESC`,
      [scope.tenantId, scope.applicationId, through],
    );
    return result.rows.map((row) => ({
      id: row.id,
      unitRef: row.unit_ref,
      effectiveFrom: row.effective_from,
      days: row.days,
    }));
  }

  async createCalendar(
    scope: DailyScope,
    input: {
      effectiveFrom: string;
      unitRef: string | null;
      days: { date: string; kind: 'holiday' | 'rest' }[];
    },
    db: Db = this.pool,
  ) {
    const result = await db.query<{ id: string }>(
      `INSERT INTO attendance_day_calendars
        (tenant_id, application_id, unit_ref, effective_from, days, created_by_membership_id)
        VALUES ($1,$2,$3,$4,$5::jsonb,$6) RETURNING id`,
      [
        scope.tenantId,
        scope.applicationId,
        input.unitRef,
        input.effectiveFrom,
        JSON.stringify(input.days),
        scope.actorMembershipId,
      ],
    );
    return { ...input, id: result.rows[0].id };
  }

  async hasTeamScope(
    scope: DailyScope,
    sourceAppId: string,
    unitRef: string,
    db: Db = this.pool,
  ) {
    const result = await db.query(
      `SELECT 1 FROM attendance_team_scopes
        WHERE tenant_id=$1 AND application_id=$2 AND membership_id=$3
          AND source_application_id=$4 AND unit_ref=$5 LIMIT 1`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.actorMembershipId,
        sourceAppId,
        unitRef,
      ],
    );
    return result.rows.length > 0;
  }

  async hasAnyTeamScope(scope: DailyScope, unitRef: string) {
    const result = await this.pool.query(
      `SELECT 1 FROM attendance_team_scopes
        WHERE tenant_id=$1 AND application_id=$2 AND membership_id=$3
          AND unit_ref=$4 LIMIT 1`,
      [scope.tenantId, scope.applicationId, scope.actorMembershipId, unitRef],
    );
    return result.rows.length > 0;
  }

  async teams(scope: DailyScope) {
    const result = await this.pool.query<{
      source_application_id: string;
      unit_ref: string;
    }>(
      `SELECT source_application_id, unit_ref FROM attendance_team_scopes
        WHERE tenant_id=$1 AND application_id=$2 AND membership_id=$3
        ORDER BY unit_ref, source_application_id`,
      [scope.tenantId, scope.applicationId, scope.actorMembershipId],
    );
    return result.rows.map((row) => ({
      sourceAppId: row.source_application_id,
      teamId: row.unit_ref,
    }));
  }

  async template(scope: DailyScope, id: string, db: Db = this.pool) {
    const result = await db.query<{
      id: string;
      name: string;
      time_zone: 'Asia/Ho_Chi_Minh';
      starts_at: string;
      ends_at: string;
      break_starts_at: string | null;
      break_ends_at: string | null;
    }>(
      `SELECT id, name, time_zone, starts_at, ends_at, break_starts_at, break_ends_at
      FROM attendance_shift_templates WHERE tenant_id=$1 AND application_id=$2 AND id=$3`,
      [scope.tenantId, scope.applicationId, id],
    );
    const row = result.rows[0];
    return (
      row && {
        id: row.id,
        name: row.name,
        timeZone: row.time_zone,
        startsAt: row.starts_at,
        endsAt: row.ends_at,
        breakStartsAt: row.break_starts_at,
        breakEndsAt: row.break_ends_at,
      }
    );
  }

  async existing(
    scope: DailyScope,
    ref: EmployeeRef,
    from: string,
    to: string,
    db: Db = this.pool,
  ) {
    const result = await db.query<DailyRow>(
      `${base} AND a.source_application_id=$3 AND a.employee_id=$4
       AND s.schedule_status='active'
       AND ((a.starts_at < $6 AND a.ends_at > $5)
         OR s.local_start_date BETWEEN
           (($5::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 1)
           AND (($6::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + 1))
       ORDER BY a.starts_at, s.id LIMIT 1001`,
      [
        scope.tenantId,
        scope.applicationId,
        ref.sourceAppId,
        ref.employeeId,
        from,
        to,
      ],
    );
    return result.rows.map(map);
  }

  async blockedPeriod(
    scope: DailyScope,
    from: string,
    to: string,
    db: Db = this.pool,
  ) {
    const result = await db.query<{ id: string }>(
      `SELECT p.id FROM attendance_periods p
       WHERE p.tenant_id=$1 AND p.application_id=$2
         AND p.starts_at < $4 AND p.ends_at > $3
         AND (p.ends_at < $4 OR p.starts_at > $3
           OR EXISTS (SELECT 1 FROM attendance_snapshots sn
             WHERE sn.tenant_id=p.tenant_id AND sn.application_id=p.application_id AND sn.period_id=p.id))
       LIMIT 1`,
      [scope.tenantId, scope.applicationId, from, to],
    );
    return !!result.rows.length;
  }

  async batch(scope: DailyScope, key: string, db: Db) {
    const result = await db.query<{ id: string; payload_fingerprint: string }>(
      `SELECT id, payload_fingerprint FROM attendance_schedule_batches
       WHERE tenant_id=$1 AND application_id=$2 AND idempotency_key=$3`,
      [scope.tenantId, scope.applicationId, key],
    );
    return result.rows[0] ?? null;
  }

  async createBatch(
    scope: DailyScope,
    selection: DailySelection,
    key: string,
    payload: string,
    templateFingerprint: string,
    versionId: string,
    db: Db,
  ) {
    const result = await db.query<{ id: string }>(
      `INSERT INTO attendance_schedule_batches
       (tenant_id, application_id, application_version_id, template_id, template_fingerprint,
        selection, payload_fingerprint, idempotency_key, created_by_membership_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [
        scope.tenantId,
        scope.applicationId,
        versionId,
        selection.templateId,
        templateFingerprint,
        JSON.stringify(selection),
        payload,
        key,
        scope.actorMembershipId,
      ],
    );
    return result.rows[0].id;
  }

  async batchShifts(scope: DailyScope, batchId: string, db: Db) {
    const result = await db.query<DailyRow>(
      `${base} AND s.schedule_batch_id=$3 ORDER BY s.local_start_date, s.id`,
      [scope.tenantId, scope.applicationId, batchId],
    );
    return result.rows.map(map);
  }

  async create(
    scope: DailyScope,
    data: {
      batchId: string;
      templateId: string;
      fingerprint: string;
      name: string;
      timeZone: string;
      breakSnapshot: DailyShift['breakSnapshot'];
      ref: EmployeeRef;
      sourceVersion: number;
      grantId: string;
      startsAt: string;
      endsAt: string;
      localStartDate: string;
      versionId: string;
      calendarVersionId?: string | null;
      holidayOverrideReason?: string | null;
    },
    db: Db,
  ) {
    const result = await db.query<{ id: string }>(
      `INSERT INTO attendance_shifts (tenant_id, application_id, application_version_id,
       name, time_zone, starts_at, ends_at, created_by_membership_id, local_start_date,
        schedule_batch_id, template_id, template_fingerprint, break_snapshot,
        calendar_version_id, holiday_override_reason)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
      [
        scope.tenantId,
        scope.applicationId,
        data.versionId,
        data.name,
        data.timeZone,
        data.startsAt,
        data.endsAt,
        scope.actorMembershipId,
        data.localStartDate,
        data.batchId,
        data.templateId,
        data.fingerprint,
        JSON.stringify(data.breakSnapshot),
        data.calendarVersionId ?? null,
        data.holidayOverrideReason ?? null,
      ],
    );
    await db.query(
      `INSERT INTO attendance_assignments (tenant_id, application_id, application_version_id,
       shift_id, source_application_id, employee_id, source_version, source_grant_id,
       starts_at, ends_at, created_by_membership_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        scope.tenantId,
        scope.applicationId,
        data.versionId,
        result.rows[0].id,
        data.ref.sourceAppId,
        data.ref.employeeId,
        data.sourceVersion,
        data.grantId,
        data.startsAt,
        data.endsAt,
        scope.actorMembershipId,
      ],
    );
  }

  async list(
    scope: DailyScope,
    from: string,
    to: string,
    limit: number,
    cursor: string | null,
    self: EmployeeRef | null,
  ) {
    const result = await this.pool.query<DailyRow>(
      `${base} AND s.local_start_date BETWEEN $3::date AND $4::date
       AND NOT EXISTS (SELECT 1 FROM attendance_assignments other
         WHERE other.tenant_id=a.tenant_id AND other.application_id=a.application_id
           AND other.shift_id=s.id AND other.id<>a.id)
       AND ($5::uuid IS NULL OR s.id > $5::uuid)
       AND ($7::uuid IS NULL OR (a.source_application_id=$7 AND a.employee_id=$8))
       ORDER BY s.id LIMIT $6`,
      [
        scope.tenantId,
        scope.applicationId,
        from,
        to,
        cursor,
        limit + 1,
        self?.sourceAppId ?? null,
        self?.employeeId ?? null,
      ],
    );
    return {
      items: result.rows.slice(0, limit).map(map),
      nextCursor: result.rows.length > limit ? result.rows[limit - 1].id : null,
    };
  }

  async relatedRequests(
    scope: DailyScope,
    ref: EmployeeRef,
    shiftIds: string[],
  ) {
    if (!shiftIds.length)
      return new Map<string, DailyShift['relatedRequests']>();
    const result = await this.pool.query<{
      shift_id: string;
      id: string;
      type: 'correction' | 'leave' | 'overtime';
      status: 'draft' | 'submitted' | 'approved' | 'rejected';
    }>(
      `SELECT s.id AS shift_id, r.id, r.type, r.status
       FROM attendance_shifts s
       JOIN attendance_assignments a
         ON a.tenant_id=s.tenant_id AND a.application_id=s.application_id AND a.shift_id=s.id
       JOIN attendance_requests r
         ON r.tenant_id=s.tenant_id AND r.application_id=s.application_id
        AND r.source_application_id=a.source_application_id AND r.employee_id=a.employee_id
        AND r.starts_at < s.ends_at AND r.ends_at > s.starts_at
       WHERE s.tenant_id=$1 AND s.application_id=$2 AND s.id = ANY($3::uuid[])
         AND a.source_application_id=$4 AND a.employee_id=$5
       ORDER BY s.id, r.id`,
      [
        scope.tenantId,
        scope.applicationId,
        shiftIds,
        ref.sourceAppId,
        ref.employeeId,
      ],
    );
    const grouped = new Map<
      string,
      NonNullable<DailyShift['relatedRequests']>
    >();
    for (const row of result.rows) {
      const list = grouped.get(row.shift_id) ?? [];
      list.push({ id: row.id, type: row.type, status: row.status });
      grouped.set(row.shift_id, list);
    }
    return grouped;
  }

  async detail(scope: DailyScope, id: string, db: Db = this.pool) {
    const result = await db.query<DailyRow>(
      `${base} AND s.id=$3 AND s.local_start_date IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM attendance_assignments other
         WHERE other.tenant_id=a.tenant_id AND other.application_id=a.application_id
           AND other.shift_id=s.id AND other.id<>a.id)`,
      [scope.tenantId, scope.applicationId, id],
    );
    return result.rows[0] ? map(result.rows[0]) : null;
  }

  async history(scope: DailyScope, id: string, db: Db = this.pool) {
    const result = await db.query<{
      from: DailyShift;
      to: DailyShift;
      reason: string;
      actorMembershipId: string;
      changedAt: Date;
    }>(
      `SELECT from_state AS "from", to_state AS "to", reason, actor_membership_id AS "actorMembershipId",
       changed_at AS "changedAt" FROM attendance_daily_history
       WHERE tenant_id=$1 AND application_id=$2 AND shift_id=$3 ORDER BY changed_at, id`,
      [scope.tenantId, scope.applicationId, id],
    );
    return result.rows;
  }

  async hasEvidence(scope: DailyScope, shift: DailyShift, db: Db = this.pool) {
    const r = shift.employeeRef;
    const result = await db.query<{ blocked: boolean }>(
      `SELECT
        EXISTS (SELECT 1 FROM attendance_events
          WHERE tenant_id=$1 AND application_id=$2 AND source_application_id=$3 AND employee_id=$4
          AND event_at >= $5 AND event_at <= $6)
        OR EXISTS (SELECT 1 FROM attendance_requests
          WHERE tenant_id=$1 AND application_id=$2 AND source_application_id=$3 AND employee_id=$4
          AND starts_at < $6 AND ends_at > $5) AS blocked`,
      [
        scope.tenantId,
        scope.applicationId,
        r.sourceAppId,
        r.employeeId,
        shift.startsAt,
        shift.endsAt,
      ],
    );
    return result.rows[0].blocked;
  }

  async hasOtherAssignments(
    scope: DailyScope,
    shift: DailyShift,
    db: Db = this.pool,
  ) {
    const result = await db.query<{ id: string }>(
      `SELECT id FROM attendance_assignments
       WHERE tenant_id=$1 AND application_id=$2 AND shift_id=$3 AND id<>$4 LIMIT 1`,
      [scope.tenantId, scope.applicationId, shift.id, shift.assignmentId],
    );
    return result.rows.length > 0;
  }

  async cancel(scope: DailyScope, shift: DailyShift, reason: string, db: Db) {
    await db.query(
      `UPDATE attendance_shifts SET schedule_status='cancelled', lock_version=lock_version+1
       WHERE tenant_id=$1 AND application_id=$2 AND id=$3 AND lock_version=$4 AND schedule_status='active'`,
      [scope.tenantId, scope.applicationId, shift.id, shift.lockVersion],
    );
    const changed = await this.detail(scope, shift.id, db);
    await db.query(
      `INSERT INTO attendance_daily_history
       (tenant_id, application_id, shift_id, from_state, to_state, reason, actor_membership_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        scope.tenantId,
        scope.applicationId,
        shift.id,
        JSON.stringify(shift),
        JSON.stringify(changed),
        reason,
        scope.actorMembershipId,
      ],
    );
    return changed;
  }

  async edit(
    scope: DailyScope,
    shift: DailyShift,
    occurrence: { startsAt: string; endsAt: string },
    reason: string,
    db: Db,
  ) {
    const updated = await db.query(
      `UPDATE attendance_shifts
         SET starts_at=$5, ends_at=$6, lock_version=lock_version+1
       WHERE tenant_id=$1 AND application_id=$2 AND id=$3
         AND lock_version=$4 AND schedule_status='active'`,
      [
        scope.tenantId,
        scope.applicationId,
        shift.id,
        shift.lockVersion,
        occurrence.startsAt,
        occurrence.endsAt,
      ],
    );
    if (updated.rowCount !== 1)
      throw new ConflictException({
        error: {
          code: 'SCHEDULE_VERSION_CONFLICT',
          message: 'Daily shift changed during edit.',
        },
      });
    await db.query(
      `UPDATE attendance_assignments
         SET starts_at=$5, ends_at=$6
       WHERE tenant_id=$1 AND application_id=$2 AND id=$3 AND shift_id=$4`,
      [
        scope.tenantId,
        scope.applicationId,
        shift.assignmentId,
        shift.id,
        occurrence.startsAt,
        occurrence.endsAt,
      ],
    );
    const changed = await this.detail(scope, shift.id, db);
    await db.query(
      `INSERT INTO attendance_daily_history
        (tenant_id, application_id, shift_id, from_state, to_state, reason, actor_membership_id)
        VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        scope.tenantId,
        scope.applicationId,
        shift.id,
        JSON.stringify(shift),
        JSON.stringify(changed),
        reason,
        scope.actorMembershipId,
      ],
    );
    return changed;
  }
}
