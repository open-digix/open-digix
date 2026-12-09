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

import { Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import { DATABASE_POOL } from '../database/database.module';
import type {
  Assignment,
  AttendanceAdjustment,
  AttendanceEvent,
  AttendanceRequest,
  AttendanceSnapshot,
  EmployeeRef,
  Shift,
  ShiftTemplate,
} from './attendance.types';

type Scope = { tenantId: string; applicationId: string };

interface ShiftRow extends QueryResultRow {
  id: string;
  tenant_id: string;
  application_id: string;
  application_version_id: string;
  name: string;
  time_zone: string;
  starts_at: Date;
  ends_at: Date;
}

interface ShiftTemplateRow extends QueryResultRow {
  id: string;
  name: string;
  time_zone: ShiftTemplate['timeZone'];
  starts_at: string;
  ends_at: string;
  break_starts_at: string | null;
  break_ends_at: string | null;
}

interface AssignmentRow extends QueryResultRow {
  id: string;
  shift_id: string;
  tenant_id: string;
  source_application_id: string;
  employee_id: string;
  starts_at: Date;
  ends_at: Date;
  /** node-pg returns DATE as a Date at local midnight unless a parser is set. */
  local_start_date?: string | Date | null;
}

interface EventRow extends QueryResultRow {
  id: string;
  tenant_id: string;
  source_application_id: string;
  employee_id: string;
  kind: 'in' | 'out';
  source: 'web' | 'device' | 'manual';
  source_key: string;
  event_at: Date;
  received_at: Date;
}

interface AdjustmentRow extends QueryResultRow {
  id: string;
  tenant_id: string;
  source_application_id: string;
  employee_id: string;
  assignment_id: string;
  request_id: string;
  request_version: number;
  kind: AttendanceAdjustment['kind'];
  event_at: Date;
  evidence: string;
  reason: string;
  approved_by_membership_id: string;
  created_at: Date;
}

interface RequestRow extends QueryResultRow {
  id: string;
  tenant_id: string;
  source_application_id: string;
  employee_id: string;
  type: AttendanceRequest['type'];
  status: AttendanceRequest['status'];
  starts_at: Date;
  ends_at: Date;
  created_by_membership_id: string;
  approver_membership_id: string;
  decided_by_membership_id: string | null;
  lock_version: number;
  reason: string;
  decision_reason: string | null;
  decided_at: Date | null;
}

interface PeriodRow extends QueryResultRow {
  id: string;
  tenant_id: string;
  application_id: string;
  application_version_id: string;
  starts_at: Date;
  ends_at: Date;
  time_zone: string;
  rule_version: string;
  late_grace_minutes: number;
  latest_revision?: number;
}

const ref = (row: {
  tenant_id: string;
  source_application_id: string;
  employee_id: string;
}): EmployeeRef => ({
  tenantId: row.tenant_id,
  sourceAppId: row.source_application_id,
  employeeId: row.employee_id,
});

const toShift = (row: ShiftRow): Shift => ({
  id: row.id,
  tenantId: row.tenant_id,
  applicationId: row.application_id,
  applicationVersionId: row.application_version_id,
  name: row.name,
  timeZone: row.time_zone,
  startsAt: row.starts_at.toISOString(),
  endsAt: row.ends_at.toISOString(),
});
const toTemplate = (row: ShiftTemplateRow): ShiftTemplate => ({
  id: row.id,
  name: row.name,
  timeZone: row.time_zone,
  startsAt: row.starts_at,
  endsAt: row.ends_at,
  breakStartsAt: row.break_starts_at,
  breakEndsAt: row.break_ends_at,
});
const toAssignment = (row: AssignmentRow): Assignment => ({
  id: row.id,
  shiftId: row.shift_id,
  employee: ref(row),
  startsAt: row.starts_at.toISOString(),
  endsAt: row.ends_at.toISOString(),
  ...(row.local_start_date
    ? { localStartDate: calendarDate(row.local_start_date) }
    : {}),
});
/** Keep a SQL DATE as `YYYY-MM-DD`, independent of the server time zone. */
function calendarDate(value: string | Date): string {
  if (typeof value === 'string') return value.slice(0, 10);
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}
const toEvent = (row: EventRow): AttendanceEvent => ({
  id: row.id,
  employee: ref(row),
  kind: row.kind,
  source: row.source,
  sourceKey: row.source_key,
  eventAt: row.event_at.toISOString(),
  receivedAt: row.received_at.toISOString(),
});
const toAdjustment = (row: AdjustmentRow): AttendanceAdjustment => ({
  id: row.id,
  employee: ref(row),
  assignmentId: row.assignment_id,
  requestId: row.request_id,
  requestVersion: row.request_version,
  kind: row.kind,
  eventAt: row.event_at.toISOString(),
  evidence: row.evidence,
  reason: row.reason,
  approvedByMembershipId: row.approved_by_membership_id,
  createdAt: row.created_at.toISOString(),
});
const toRequest = (row: RequestRow): AttendanceRequest => ({
  id: row.id,
  employee: ref(row),
  type: row.type,
  status: row.status,
  startsAt: row.starts_at.toISOString(),
  endsAt: row.ends_at.toISOString(),
  createdByMembershipId: row.created_by_membership_id,
  approverMembershipId: row.approver_membership_id,
  approvedByMembershipId: row.decided_by_membership_id,
  lockVersion: row.lock_version,
  reason: row.reason,
  decisionReason: row.decision_reason,
  decidedAt: row.decided_at?.toISOString() ?? null,
});

export interface RequestTransition {
  fromStatus: AttendanceRequest['status'];
  toStatus: AttendanceRequest['status'];
  actorMembershipId: string;
  reason: string | null;
  lockVersion: number;
  changedAt: string;
}

@Injectable()
export class AttendanceRepository {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  async publishedVersion(scope: Scope): Promise<string | null> {
    const result = await this.pool.query<{ id: string }>(
      `SELECT id FROM application_versions
       WHERE tenant_id=$1 AND application_id=$2 AND status='published'
       ORDER BY version DESC LIMIT 1`,
      [scope.tenantId, scope.applicationId],
    );
    return result.rows[0]?.id ?? null;
  }

  async transaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /** Serialize event insertion and period confirmation in the same app. */
  async lockApp(client: PoolClient, scope: Scope): Promise<void> {
    await client.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      [`attendance:${scope.tenantId}:${scope.applicationId}`],
    );
  }

  async createShift(
    scope: Scope & {
      actorMembershipId: string;
      name: string;
      timeZone: string;
      startsAt: string;
      endsAt: string;
      templateId?: string;
      templateFingerprint?: string;
      breakSnapshot?: { startsAt: string; endsAt: string } | null;
    },
    client?: PoolClient,
  ): Promise<Shift | null> {
    const result = await (client ?? this.pool).query<ShiftRow>(
      `INSERT INTO attendance_shifts
          (tenant_id, application_id, application_version_id, name,
           time_zone, starts_at, ends_at, created_by_membership_id,
           local_start_date, template_id, template_fingerprint, break_snapshot)
        SELECT $1, $2, v.id, $3, $4::text, $5, $6, $7,
          ($5::timestamptz AT TIME ZONE $4::text)::date, $8, $9, $10
       FROM application_versions v
       WHERE v.tenant_id=$1 AND v.application_id=$2 AND v.status='published'
       ORDER BY v.version DESC LIMIT 1
       RETURNING *`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.name,
        scope.timeZone,
        scope.startsAt,
        scope.endsAt,
        scope.actorMembershipId,
        scope.templateId ?? null,
        scope.templateFingerprint ?? null,
        JSON.stringify(scope.breakSnapshot ?? null),
      ],
    );
    return result.rows[0] ? toShift(result.rows[0]) : null;
  }

  async createTemplate(
    scope: Scope & {
      actorMembershipId: string;
      name: string;
      timeZone: string;
      startsAt: string;
      endsAt: string;
      breakStartsAt?: string | null;
      breakEndsAt?: string | null;
    },
  ): Promise<ShiftTemplate | null> {
    const result = await this.pool.query<ShiftTemplateRow>(
      `INSERT INTO attendance_shift_templates
         (tenant_id, application_id, application_version_id, name, time_zone,
           starts_at, ends_at, break_starts_at, break_ends_at, created_by_membership_id)
       SELECT $1, $2, v.id, $3, $4, $5, $6, $7, $8, $9
       FROM application_versions v
       WHERE v.tenant_id=$1 AND v.application_id=$2 AND v.status='published'
       ORDER BY v.version DESC LIMIT 1 RETURNING *`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.name,
        scope.timeZone,
        scope.startsAt,
        scope.endsAt,
        scope.breakStartsAt ?? null,
        scope.breakEndsAt ?? null,
        scope.actorMembershipId,
      ],
    );
    return result.rows[0] ? toTemplate(result.rows[0]) : null;
  }

  async templates(scope: Scope): Promise<ShiftTemplate[]> {
    const result = await this.pool.query<ShiftTemplateRow>(
      `SELECT id, name, time_zone, starts_at, ends_at, break_starts_at, break_ends_at FROM attendance_shift_templates
       WHERE tenant_id=$1 AND application_id=$2 ORDER BY created_at DESC LIMIT 100`,
      [scope.tenantId, scope.applicationId],
    );
    return result.rows.map(toTemplate);
  }

  async template(scope: Scope, id: string): Promise<ShiftTemplate | null> {
    const result = await this.pool.query<ShiftTemplateRow>(
      `SELECT id, name, time_zone, starts_at, ends_at, break_starts_at, break_ends_at FROM attendance_shift_templates
       WHERE tenant_id=$1 AND application_id=$2 AND id=$3`,
      [scope.tenantId, scope.applicationId, id],
    );
    return result.rows[0] ? toTemplate(result.rows[0]) : null;
  }

  async shifts(scope: Scope): Promise<Shift[]> {
    const result = await this.pool.query<ShiftRow>(
      `SELECT * FROM attendance_shifts
       WHERE tenant_id=$1 AND application_id=$2 ORDER BY starts_at, id LIMIT 100`,
      [scope.tenantId, scope.applicationId],
    );
    return result.rows.map(toShift);
  }

  async shift(
    scope: Scope,
    id: string,
    client?: PoolClient,
  ): Promise<Shift | null> {
    const result = await (client ?? this.pool).query<ShiftRow>(
      `SELECT * FROM attendance_shifts
       WHERE tenant_id=$1 AND application_id=$2 AND id=$3`,
      [scope.tenantId, scope.applicationId, id],
    );
    return result.rows[0] ? toShift(result.rows[0]) : null;
  }

  async assignments(
    scope: Scope,
    from: string,
    to: string,
    client?: PoolClient,
  ): Promise<Assignment[]> {
    const result = await (client ?? this.pool).query<AssignmentRow>(
      `SELECT a.* FROM attendance_assignments a
        JOIN attendance_shifts s ON s.tenant_id=a.tenant_id
          AND s.application_id=a.application_id AND s.id=a.shift_id
        WHERE a.tenant_id=$1 AND a.application_id=$2
          AND s.schedule_status='active'
          AND a.starts_at < $4 AND a.ends_at > $3
        ORDER BY a.starts_at, a.id LIMIT 1000`,
      [scope.tenantId, scope.applicationId, from, to],
    );
    return result.rows.map(toAssignment);
  }

  /** A period owns the shifts that start inside it (daily shifts start on
   * their local start date). Optional employee narrows the matrix rows. */
  async periodAssignments(
    scope: Scope,
    from: string,
    to: string,
    client?: PoolClient,
    employee?: Pick<EmployeeRef, 'sourceAppId' | 'employeeId'>,
  ): Promise<Assignment[]> {
    const result = await (client ?? this.pool).query<AssignmentRow>(
      `SELECT a.*, CASE WHEN daily.single_assignment THEN s.local_start_date
         ELSE NULL END AS local_start_date
       FROM attendance_assignments a
       JOIN attendance_shifts s ON s.tenant_id=a.tenant_id
         AND s.application_id=a.application_id AND s.id=a.shift_id
       CROSS JOIN LATERAL (SELECT NOT EXISTS (
         SELECT 1 FROM attendance_assignments other
         WHERE other.tenant_id=a.tenant_id AND other.application_id=a.application_id
           AND other.shift_id=a.shift_id AND other.id<>a.id
       ) AS single_assignment) daily
       WHERE a.tenant_id=$1 AND a.application_id=$2
         AND s.schedule_status='active'
         AND a.starts_at >= $3 AND a.starts_at < $4
         AND ($5::uuid IS NULL OR (a.source_application_id=$5 AND a.employee_id=$6))
       ORDER BY a.starts_at, a.id LIMIT 1000`,
      [
        scope.tenantId,
        scope.applicationId,
        from,
        to,
        employee?.sourceAppId ?? null,
        employee?.employeeId ?? null,
      ],
    );
    return result.rows.map(toAssignment);
  }

  async priorPeriodAssignments(
    scope: Scope,
    from: string,
    client?: PoolClient,
  ): Promise<Assignment[]> {
    const result = await (client ?? this.pool).query<AssignmentRow>(
      `SELECT a.* FROM attendance_assignments a
         JOIN attendance_shifts s ON s.tenant_id=a.tenant_id
           AND s.application_id=a.application_id AND s.id=a.shift_id
        WHERE a.tenant_id=$1 AND a.application_id=$2
          AND s.schedule_status='active'
          AND a.starts_at < $3 AND a.ends_at >= $3
        ORDER BY a.starts_at, a.id LIMIT 1000`,
      [scope.tenantId, scope.applicationId, from],
    );
    return result.rows.map(toAssignment);
  }

  async periodAssignmentPage(
    scope: Scope,
    from: string,
    to: string,
    limit: number,
    offset: number,
  ): Promise<{ items: Assignment[]; hasMore: boolean }> {
    const result = await this.pool.query<AssignmentRow>(
      `SELECT a.*, CASE WHEN daily.single_assignment THEN s.local_start_date
         ELSE NULL END AS local_start_date
       FROM attendance_assignments a
       JOIN attendance_shifts s ON s.tenant_id=a.tenant_id
         AND s.application_id=a.application_id AND s.id=a.shift_id
       CROSS JOIN LATERAL (SELECT NOT EXISTS (
         SELECT 1 FROM attendance_assignments other
         WHERE other.tenant_id=a.tenant_id AND other.application_id=a.application_id
           AND other.shift_id=a.shift_id AND other.id<>a.id
       ) AS single_assignment) daily
       WHERE a.tenant_id=$1 AND a.application_id=$2
         AND s.schedule_status='active'
         AND a.starts_at >= $3 AND a.starts_at < $4
       ORDER BY a.starts_at, a.id LIMIT $5 OFFSET $6`,
      [scope.tenantId, scope.applicationId, from, to, limit + 1, offset],
    );
    return {
      items: result.rows.slice(0, limit).map(toAssignment),
      hasMore: result.rows.length > limit,
    };
  }

  /** Employees with an active shift in the period, paged for the matrix view.
   * Uses the same start-in-period rule as periodAssignments. */
  async periodEmployeePage(
    scope: Scope,
    from: string,
    to: string,
    limit: number,
    offset: number,
    client?: PoolClient,
  ): Promise<{ items: EmployeeRef[]; hasMore: boolean }> {
    const result = await (client ?? this.pool).query<{
      source_application_id: string;
      employee_id: string;
    }>(
      `SELECT DISTINCT a.source_application_id, a.employee_id
       FROM attendance_assignments a
       JOIN attendance_shifts s ON s.tenant_id=a.tenant_id
         AND s.application_id=a.application_id AND s.id=a.shift_id
       WHERE a.tenant_id=$1 AND a.application_id=$2
         AND s.schedule_status='active'
         AND a.starts_at >= $3 AND a.starts_at < $4
       ORDER BY a.source_application_id, a.employee_id LIMIT $5 OFFSET $6`,
      [scope.tenantId, scope.applicationId, from, to, limit + 1, offset],
    );
    return {
      items: result.rows.slice(0, limit).map((row) => ({
        tenantId: scope.tenantId,
        sourceAppId: row.source_application_id,
        employeeId: row.employee_id,
      })),
      hasMore: result.rows.length > limit,
    };
  }

  async assignmentEvidence(
    scope: Scope,
    assignment: Assignment,
    client?: PoolClient,
  ) {
    const db = client ?? this.pool;
    const employee = assignment.employee;
    const key = [
      scope.tenantId,
      scope.applicationId,
      employee.sourceAppId,
      employee.employeeId,
      assignment.startsAt,
      assignment.endsAt,
    ];
    const [events, requests, adjustments] = await Promise.all([
      db.query<EventRow>(
        `SELECT * FROM attendance_events WHERE tenant_id=$1 AND application_id=$2
           AND source_application_id=$3 AND employee_id=$4
           AND (event_at > $5 OR (event_at = $5 AND kind='in'))
           AND (event_at < $6 OR (event_at = $6 AND kind='out'))
           ORDER BY event_at,id LIMIT 1000`,
        key,
      ),
      db.query<RequestRow>(
        `SELECT * FROM attendance_requests WHERE tenant_id=$1 AND application_id=$2
           AND source_application_id=$3 AND employee_id=$4
           AND starts_at < $6 AND ends_at > $5 ORDER BY starts_at,id LIMIT 1000`,
        key,
      ),
      db.query<AdjustmentRow>(
        `SELECT * FROM attendance_adjustments WHERE tenant_id=$1 AND application_id=$2
           AND assignment_id=$3 ORDER BY event_at,id LIMIT 1000`,
        [scope.tenantId, scope.applicationId, assignment.id],
      ),
    ]);
    return {
      events: events.rows.map(toEvent),
      requests: requests.rows.map(toRequest),
      adjustments: adjustments.rows.map(toAdjustment),
      complete:
        events.rows.length < 1000 &&
        requests.rows.length < 1000 &&
        adjustments.rows.length < 1000,
    };
  }

  async employeeAssignments(
    scope: Scope,
    employee: EmployeeRef,
    from: string,
    to: string,
    client?: PoolClient,
  ): Promise<Assignment[]> {
    const result = await (client ?? this.pool).query<AssignmentRow>(
      `SELECT a.* FROM attendance_assignments a
        JOIN attendance_shifts s ON s.tenant_id=a.tenant_id
          AND s.application_id=a.application_id AND s.id=a.shift_id
        WHERE a.tenant_id=$1 AND a.application_id=$2
          AND s.schedule_status='active'
          AND a.source_application_id=$3 AND a.employee_id=$4
          AND a.starts_at < $6 AND a.ends_at > $5
        ORDER BY a.starts_at, a.id LIMIT 1000`,
      [
        scope.tenantId,
        scope.applicationId,
        employee.sourceAppId,
        employee.employeeId,
        from,
        to,
      ],
    );
    return result.rows.map(toAssignment);
  }

  async createAssignment(
    client: PoolClient,
    scope: Scope & {
      shift: Shift;
      employee: EmployeeRef;
      sourceVersion: number;
      sourceGrantId: string;
      actorMembershipId: string;
    },
  ): Promise<Assignment> {
    const result = await client.query<AssignmentRow>(
      `INSERT INTO attendance_assignments
         (tenant_id, application_id, application_version_id, shift_id,
          source_application_id, employee_id, source_version, source_grant_id,
          starts_at, ends_at, created_by_membership_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.shift.applicationVersionId,
        scope.shift.id,
        scope.employee.sourceAppId,
        scope.employee.employeeId,
        scope.sourceVersion,
        scope.sourceGrantId,
        scope.shift.startsAt,
        scope.shift.endsAt,
        scope.actorMembershipId,
      ],
    );
    return toAssignment(result.rows[0]);
  }

  async findEventKey(
    client: PoolClient,
    scope: Scope,
    source: string,
    key: string,
  ): Promise<EventRow | null> {
    const result = await client.query<EventRow>(
      `SELECT * FROM attendance_events
       WHERE tenant_id=$1 AND application_id=$2 AND source=$3 AND source_key=$4`,
      [scope.tenantId, scope.applicationId, source, key],
    );
    return result.rows[0] ?? null;
  }

  async createEvent(
    client: PoolClient,
    scope: Scope & {
      employee: EmployeeRef;
      versionId: string;
      actorMembershipId: string;
      kind: 'in' | 'out';
      source: 'web' | 'manual' | 'device';
      sourceKey: string;
      eventAt: string;
    },
  ): Promise<AttendanceEvent> {
    const result = await client.query<EventRow>(
      `INSERT INTO attendance_events
         (tenant_id, application_id, application_version_id, source_application_id,
          employee_id, kind, source, source_key, event_at, created_by_membership_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.versionId,
        scope.employee.sourceAppId,
        scope.employee.employeeId,
        scope.kind,
        scope.source,
        scope.sourceKey,
        scope.eventAt,
        scope.actorMembershipId,
      ],
    );
    return toEvent(result.rows[0]);
  }

  async events(
    scope: Scope,
    from: string,
    to: string,
    client?: PoolClient,
  ): Promise<AttendanceEvent[]> {
    const result = await (client ?? this.pool).query<EventRow>(
      `SELECT * FROM attendance_events
        WHERE tenant_id=$1 AND application_id=$2
          AND (event_at > $3 OR (event_at = $3 AND kind = 'in'))
          AND (event_at < $4 OR (event_at = $4 AND kind = 'out'))
       ORDER BY event_at,id LIMIT 5000`,
      [scope.tenantId, scope.applicationId, from, to],
    );
    return result.rows.map(toEvent);
  }

  async getEvent(
    scope: Scope,
    id: string,
    client?: PoolClient,
  ): Promise<AttendanceEvent | null> {
    const result = await (client ?? this.pool).query<EventRow>(
      `SELECT * FROM attendance_events
       WHERE tenant_id=$1 AND application_id=$2 AND id=$3`,
      [scope.tenantId, scope.applicationId, id],
    );
    return result.rows[0] ? toEvent(result.rows[0]) : null;
  }

  async eventDecisions(
    scope: Scope,
    eventIds: readonly string[],
    client?: PoolClient,
  ) {
    if (!eventIds.length) return [];
    const result = await (client ?? this.pool).query<{
      id: string;
      event_id: string;
      action: 'exclude' | 'restore';
      reason: string;
      actor_membership_id: string;
      created_at: Date;
    }>(
      `SELECT DISTINCT ON (event_id) id, event_id, action, reason, actor_membership_id, created_at
       FROM attendance_event_decisions
       WHERE tenant_id=$1 AND application_id=$2 AND event_id=ANY($3::uuid[])
       ORDER BY event_id, created_at DESC, id DESC`,
      [scope.tenantId, scope.applicationId, eventIds],
    );
    return result.rows.map((row) => ({
      id: row.id,
      eventId: row.event_id,
      action: row.action,
      reason: row.reason,
      actorMembershipId: row.actor_membership_id,
      createdAt: row.created_at.toISOString(),
    }));
  }

  async recordEventDecision(
    scope: Scope & { actorMembershipId: string },
    eventId: string,
    action: 'exclude' | 'restore',
    reason: string,
    client: PoolClient,
  ) {
    await client.query(
      `INSERT INTO attendance_event_decisions
        (tenant_id, application_id, event_id, action, reason, actor_membership_id)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        scope.tenantId,
        scope.applicationId,
        eventId,
        action,
        reason,
        scope.actorMembershipId,
      ],
    );
  }

  async eventPage(
    scope: Scope,
    input: {
      from: string;
      to: string;
      limit: number;
      cursor: { eventAt: string; id: string } | null;
      source?: AttendanceEvent['source'];
      employee?: EmployeeRef;
    },
    client?: PoolClient,
  ): Promise<{ items: AttendanceEvent[]; nextCursor: string | null }> {
    const result = await (client ?? this.pool).query<EventRow>(
      `SELECT * FROM attendance_events
       WHERE tenant_id=$1 AND application_id=$2
         AND event_at >= $3 AND event_at < $4
         AND ($5::text IS NULL OR source=$5)
         AND ($6::timestamptz IS NULL OR (event_at,id)>($6::timestamptz,$7::uuid))
         AND ($8::uuid IS NULL OR
           (source_application_id=$8 AND employee_id=$9))
       ORDER BY event_at,id LIMIT $10`,
      [
        scope.tenantId,
        scope.applicationId,
        input.from,
        input.to,
        input.source ?? null,
        input.cursor?.eventAt ?? null,
        input.cursor?.id ?? null,
        input.employee?.sourceAppId ?? null,
        input.employee?.employeeId ?? null,
        input.limit + 1,
      ],
    );
    const rows = result.rows.slice(0, input.limit);
    const last = rows.at(-1);
    return {
      items: rows.map(toEvent),
      nextCursor:
        result.rows.length > input.limit && last
          ? Buffer.from(
              JSON.stringify([last.event_at.toISOString(), last.id]),
              'utf8',
            ).toString('base64url')
          : null,
    };
  }

  async createRequest(
    scope: Scope & {
      versionId: string;
      employee: EmployeeRef;
      actorMembershipId: string;
      approverMembershipId: string;
      type: AttendanceRequest['type'];
      startsAt: string;
      endsAt: string;
      reason: string;
    },
    client?: PoolClient,
  ): Promise<AttendanceRequest> {
    const result = await (client ?? this.pool).query<RequestRow>(
      `INSERT INTO attendance_requests
         (tenant_id, application_id, application_version_id, source_application_id,
          employee_id, type, starts_at, ends_at, reason, created_by_membership_id,
          approver_membership_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.versionId,
        scope.employee.sourceAppId,
        scope.employee.employeeId,
        scope.type,
        scope.startsAt,
        scope.endsAt,
        scope.reason,
        scope.actorMembershipId,
        scope.approverMembershipId,
      ],
    );
    return toRequest(result.rows[0]);
  }

  async requests(
    scope: Scope,
    from: string,
    to: string,
    client?: PoolClient,
  ): Promise<AttendanceRequest[]> {
    const result = await (client ?? this.pool).query<RequestRow>(
      `SELECT * FROM attendance_requests
       WHERE tenant_id=$1 AND application_id=$2
         AND starts_at < $4 AND ends_at > $3
       ORDER BY starts_at,id LIMIT 1000`,
      [scope.tenantId, scope.applicationId, from, to],
    );
    return result.rows.map(toRequest);
  }

  async requestPage(
    scope: Scope,
    actorMembershipId: string,
    input: {
      from: string;
      to: string;
      limit: number;
      cursor: { startsAt: string; id: string } | null;
      status?: AttendanceRequest['status'];
      type?: AttendanceRequest['type'];
    },
    client?: PoolClient,
  ): Promise<{ items: AttendanceRequest[]; nextCursor: string | null }> {
    const result = await (client ?? this.pool).query<RequestRow>(
      `SELECT * FROM attendance_requests
       WHERE tenant_id=$1 AND application_id=$2
         AND (created_by_membership_id=$3 OR approver_membership_id=$3)
         AND starts_at < $5 AND ends_at > $4
         AND ($6::text IS NULL OR status=$6)
         AND ($7::text IS NULL OR type=$7)
         AND ($8::timestamptz IS NULL OR
           (starts_at,id)>($8::timestamptz,$9::uuid))
       ORDER BY starts_at,id LIMIT $10`,
      [
        scope.tenantId,
        scope.applicationId,
        actorMembershipId,
        input.from,
        input.to,
        input.status ?? null,
        input.type ?? null,
        input.cursor?.startsAt ?? null,
        input.cursor?.id ?? null,
        input.limit + 1,
      ],
    );
    const rows = result.rows.slice(0, input.limit);
    const last = rows.at(-1);
    return {
      items: rows.map(toRequest),
      nextCursor:
        result.rows.length > input.limit && last
          ? Buffer.from(
              JSON.stringify([last.starts_at.toISOString(), last.id]),
              'utf8',
            ).toString('base64url')
          : null,
    };
  }

  async approvalInbox(
    scope: Scope,
    approverMembershipId: string,
  ): Promise<AttendanceRequest[]> {
    const result = await this.pool.query<RequestRow>(
      `SELECT * FROM attendance_requests
       WHERE tenant_id=$1 AND application_id=$2
         AND approver_membership_id=$3 AND status='submitted'
       ORDER BY created_at,id LIMIT 100`,
      [scope.tenantId, scope.applicationId, approverMembershipId],
    );
    return result.rows.map(toRequest);
  }

  async transitionRequest(
    scope: Scope & {
      id: string;
      expectedVersion: number;
      from: AttendanceRequest['status'];
      to: AttendanceRequest['status'];
      actorMembershipId: string;
      decision: boolean;
      reason: string | null;
    },
    client?: PoolClient,
  ): Promise<AttendanceRequest | null> {
    const result = await (client ?? this.pool).query<RequestRow>(
      `UPDATE attendance_requests
       SET status=$6, lock_version=lock_version+1,
           decided_by_membership_id=CASE WHEN $8 THEN $7 ELSE decided_by_membership_id END,
           decided_at=CASE WHEN $8 THEN now() ELSE decided_at END,
           decision_reason=CASE WHEN $8 THEN $9 ELSE decision_reason END
       WHERE tenant_id=$1 AND application_id=$2 AND id=$3
         AND lock_version=$4 AND status=$5
         AND ($8 = false OR (created_by_membership_id <> $7
           AND approver_membership_id = $7))
       RETURNING *`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.id,
        scope.expectedVersion,
        scope.from,
        scope.to,
        scope.actorMembershipId,
        scope.decision,
        scope.reason,
      ],
    );
    return result.rows[0] ? toRequest(result.rows[0]) : null;
  }

  async getRequest(
    scope: Scope,
    id: string,
    client?: PoolClient,
  ): Promise<(AttendanceRequest & { lockVersion: number }) | null> {
    const result = await (client ?? this.pool).query<RequestRow>(
      `SELECT * FROM attendance_requests
       WHERE tenant_id=$1 AND application_id=$2 AND id=$3`,
      [scope.tenantId, scope.applicationId, id],
    );
    return result.rows[0]
      ? {
          ...toRequest(result.rows[0]),
          lockVersion: result.rows[0].lock_version,
        }
      : null;
  }

  async adjustmentForRequest(
    client: PoolClient,
    scope: Scope,
    requestId: string,
    kind: AttendanceAdjustment['kind'],
  ): Promise<AttendanceAdjustment | null> {
    const result = await client.query<AdjustmentRow>(
      `SELECT * FROM attendance_adjustments
       WHERE tenant_id=$1 AND application_id=$2 AND request_id=$3 AND kind=$4`,
      [scope.tenantId, scope.applicationId, requestId, kind],
    );
    return result.rows[0] ? toAdjustment(result.rows[0]) : null;
  }

  async requestAdjustments(
    scope: Scope,
    requestId: string,
    client?: PoolClient,
  ): Promise<AttendanceAdjustment[]> {
    const result = await (client ?? this.pool).query<AdjustmentRow>(
      `SELECT * FROM attendance_adjustments
       WHERE tenant_id=$1 AND application_id=$2 AND request_id=$3
       ORDER BY created_at, id LIMIT 3`,
      [scope.tenantId, scope.applicationId, requestId],
    );
    return result.rows.map(toAdjustment);
  }

  async createAdjustment(
    client: PoolClient,
    scope: Scope & {
      requestId: string;
      requestVersion: number;
      assignmentId: string;
      actorMembershipId: string;
      kind: AttendanceAdjustment['kind'];
      eventAt: string;
      evidence: string;
      reason: string;
    },
  ): Promise<AttendanceAdjustment | null> {
    const result = await client.query<AdjustmentRow>(
      `INSERT INTO attendance_adjustments
         (tenant_id, application_id, application_version_id, request_id,
          request_version, assignment_id, source_application_id, employee_id,
          kind, event_at, evidence, reason, approved_by_membership_id)
       SELECT r.tenant_id, r.application_id, r.application_version_id, r.id,
          r.lock_version, a.id, r.source_application_id, r.employee_id,
          $6, $7, $8, $9, $10
       FROM attendance_requests r
       JOIN attendance_assignments a ON a.tenant_id=r.tenant_id
         AND a.application_id=r.application_id AND a.id=$5
         AND a.source_application_id=r.source_application_id
         AND a.employee_id=r.employee_id
       WHERE r.tenant_id=$1 AND r.application_id=$2 AND r.id=$3
         AND r.type='correction' AND r.status='approved'
         AND r.lock_version=$4 AND r.decided_by_membership_id=$10
         AND r.created_by_membership_id<>$10
       RETURNING *`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.requestId,
        scope.requestVersion,
        scope.assignmentId,
        scope.kind,
        scope.eventAt,
        scope.evidence,
        scope.reason,
        scope.actorMembershipId,
      ],
    );
    return result.rows[0] ? toAdjustment(result.rows[0]) : null;
  }

  async adjustments(
    scope: Scope,
    from: string,
    to: string,
    client?: PoolClient,
  ): Promise<AttendanceAdjustment[]> {
    const result = await (client ?? this.pool).query<AdjustmentRow>(
      `SELECT * FROM attendance_adjustments
       WHERE tenant_id=$1 AND application_id=$2
         AND event_at >= $3 AND event_at <= $4
       ORDER BY event_at, id LIMIT 1000`,
      [scope.tenantId, scope.applicationId, from, to],
    );
    return result.rows.map(toAdjustment);
  }

  async requestHistory(
    scope: Scope,
    id: string,
    client?: PoolClient,
  ): Promise<RequestTransition[]> {
    const result = await (client ?? this.pool).query<{
      from_status: AttendanceRequest['status'];
      to_status: AttendanceRequest['status'];
      actor_membership_id: string;
      reason: string | null;
      lock_version: number;
      changed_at: Date;
    }>(
      `SELECT from_status, to_status, actor_membership_id, reason, lock_version, changed_at
       FROM attendance_request_history
       WHERE tenant_id=$1 AND application_id=$2 AND request_id=$3
       ORDER BY lock_version, changed_at, id`,
      [scope.tenantId, scope.applicationId, id],
    );
    return result.rows.map((row) => ({
      fromStatus: row.from_status,
      toStatus: row.to_status,
      actorMembershipId: row.actor_membership_id,
      reason: row.reason,
      lockVersion: row.lock_version,
      changedAt: row.changed_at.toISOString(),
    }));
  }

  async createPeriod(
    scope: Scope & {
      versionId: string;
      actorMembershipId: string;
      startsAt: string;
      endsAt: string;
      timeZone: string;
      ruleVersion: string;
      lateGraceMinutes: number;
    },
    client?: PoolClient,
  ): Promise<PeriodRow> {
    const result = await (client ?? this.pool).query<PeriodRow>(
      `INSERT INTO attendance_periods
         (tenant_id, application_id, application_version_id, starts_at, ends_at,
           time_zone, rule_version, created_by_membership_id, late_grace_minutes)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.versionId,
        scope.startsAt,
        scope.endsAt,
        scope.timeZone,
        scope.ruleVersion,
        scope.actorMembershipId,
        scope.lateGraceMinutes,
      ],
    );
    return result.rows[0];
  }

  async ruleGrace(
    scope: Scope,
    ruleVersion: string,
    client: PoolClient,
  ): Promise<number | null> {
    const result = await client.query<{ late_grace_minutes: number }>(
      `SELECT late_grace_minutes FROM attendance_periods
       WHERE tenant_id=$1 AND application_id=$2 AND rule_version=$3
       LIMIT 1`,
      [scope.tenantId, scope.applicationId, ruleVersion],
    );
    return result.rows[0]?.late_grace_minutes ?? null;
  }

  async period(
    scope: Scope,
    id: string,
    client?: PoolClient,
  ): Promise<PeriodRow | null> {
    const result = await (client ?? this.pool).query<PeriodRow>(
      `SELECT * FROM attendance_periods
       WHERE tenant_id=$1 AND application_id=$2 AND id=$3`,
      [scope.tenantId, scope.applicationId, id],
    );
    return result.rows[0] ?? null;
  }

  async periods(scope: Scope): Promise<
    Array<{
      id: string;
      startsAt: string;
      endsAt: string;
      ruleVersion: string;
      lateGraceMinutes: number;
      latestRevision: number;
    }>
  > {
    const result = await this.pool.query<PeriodRow>(
      `SELECT p.*,
         COALESCE((SELECT MAX(s.revision) FROM attendance_snapshots s
           WHERE s.tenant_id=p.tenant_id AND s.application_id=p.application_id
             AND s.period_id=p.id), 0)::int AS latest_revision
       FROM attendance_periods p
       WHERE p.tenant_id=$1 AND p.application_id=$2
       ORDER BY p.starts_at DESC, p.id LIMIT 100`,
      [scope.tenantId, scope.applicationId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      startsAt: row.starts_at.toISOString(),
      endsAt: row.ends_at.toISOString(),
      ruleVersion: row.rule_version,
      lateGraceMinutes: row.late_grace_minutes,
      latestRevision: row.latest_revision ?? 0,
    }));
  }

  async latestSnapshot(
    client: PoolClient,
    scope: Scope,
    periodId: string,
  ): Promise<{
    id: string;
    revision: number;
    snapshot: AttendanceSnapshot;
    checksum: string;
  } | null> {
    const result = await client.query<{
      id: string;
      revision: number;
      snapshot: AttendanceSnapshot;
      checksum: string;
    }>(
      `SELECT id, revision, snapshot, checksum FROM attendance_snapshots
       WHERE tenant_id=$1 AND application_id=$2 AND period_id=$3
       ORDER BY revision DESC LIMIT 1`,
      [scope.tenantId, scope.applicationId, periodId],
    );
    return result.rows[0] ?? null;
  }

  async saveSnapshot(
    client: PoolClient,
    scope: Scope & {
      period: PeriodRow;
      actorMembershipId: string;
      snapshot: AttendanceSnapshot;
      checksum: string;
      previousSnapshotId?: string;
      reconciliationReason?: string;
    },
  ): Promise<{ id: string; revision: number; checksum: string }> {
    const result = await client.query<{
      id: string;
      revision: number;
      checksum: string;
    }>(
      `INSERT INTO attendance_snapshots
         (tenant_id, application_id, application_version_id, period_id,
          revision, schema_version, snapshot, checksum, confirmed_by_membership_id,
          previous_snapshot_id, reconciliation_reason)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING id, revision, checksum`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.period.application_version_id,
        scope.period.id,
        scope.snapshot.revision,
        scope.snapshot.schemaVersion,
        JSON.stringify(scope.snapshot),
        scope.checksum,
        scope.actorMembershipId,
        scope.previousSnapshotId ?? null,
        scope.reconciliationReason ?? null,
      ],
    );
    return result.rows[0];
  }
}
