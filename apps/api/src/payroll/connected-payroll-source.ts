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

import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Pool, QueryResultRow } from 'pg';
import { DATABASE_POOL } from '../database/database.module';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import { isFullEmployeeAccess } from '../employees/employee-view';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  AuditResult,
} from '../audit/constants/audit-policy.constants';
import { projectConfirmedAttendance } from '../attendance/attendance.contract';
import type { AttendanceSnapshot } from '../attendance/attendance.types';
import type { PayrollScope, Period } from './payroll.repository';
import type {
  PayrollSourceLine,
  PayrollSourcePort,
  PayrollSourceResult,
} from './payroll-sources';

const PAYROLL_EMPLOYEE_FIELDS = [
  'employeeCode',
  'fullName',
  'accountMembershipId',
  'employmentStatus',
  'effectiveFrom',
  'effectiveTo',
] as const;

interface GrantRow extends QueryResultRow {
  id: string;
  revision: number;
  source_application_id: string;
  record_ids: string[];
  fields: string[];
  target_roles: string[];
}

interface EmployeeRow extends QueryResultRow {
  id: string;
  application_id: string;
  employee_code: string;
  full_name: string;
  account_membership_id: string | null;
  lock_version: number;
}

interface AttendancePeriodRow extends QueryResultRow {
  id: string;
  application_id: string;
  covers_payroll: boolean;
}

interface AttendanceSnapshotRow extends QueryResultRow {
  id: string;
  application_id: string;
  application_version_id: string;
  period_id: string;
  revision: number;
  snapshot: AttendanceSnapshot;
  checksum: string;
  confirmed_by_membership_id: string;
  confirmed_at: string | Date;
}

function isUndefinedTableError(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === '42P01';
}

/**
 * Employee projection is local only with full HR access. For another app it is
 * restricted by an active, field- and role-scoped HR grant. Attendance reads
 * are restricted to this application and confirmed, checksum-verified snapshots.
 *
 * Fails closed: returns `not_connected`, `not_granted`, or `not_closed`
 * whenever the prerequisite share grant or closed snapshot is missing.
 */
@Injectable()
export class ConnectedPayrollSource implements PayrollSourcePort {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: Pool,
    private readonly authorization: AppAuthorizationService,
    private readonly audit: AuditService,
  ) {}

  async load(
    scope: PayrollScope,
    period: Period,
  ): Promise<PayrollSourceResult> {
    const access = await this.authorization.requireAppAccess({
      tenantId: scope.tenantId,
      applicationId: scope.appId,
      membershipId: scope.membershipId,
    });
    if (!access.permissions.includes('hr.payroll.inputs.import')) {
      return { status: 'blocked_source', reason: 'not_granted' };
    }

    const localSource = await this.pool.query<{ configured: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM (
           SELECT definition FROM application_versions
           WHERE tenant_id=$1 AND application_id=$2 AND status='published'
           ORDER BY version DESC LIMIT 1
         ) published
         WHERE definition->'features' @> '[{"id":"hr.employees"}]'::jsonb
       ) AS configured`,
      [scope.tenantId, scope.appId],
    );
    const localConfigured = localSource.rows[0]?.configured === true;
    if (
      localConfigured &&
      !isFullEmployeeAccess(access.roleCodes, access.permissions)
    ) {
      return { status: 'blocked_source', reason: 'not_granted' };
    }

    let grantRows: GrantRow[] = [];
    if (!localConfigured) {
      try {
        const res = await this.pool.query<GrantRow>(
          `SELECT id, revision, source_application_id, record_ids, fields, target_roles
         FROM hr_employee_read_grants
         WHERE tenant_id = $1
           AND target_application_id = $2
           AND status = 'active'
           AND effective_from <= now()
           AND expires_at > now()
           AND fields @> $3::text[]
           AND target_roles && $4::text[]
         ORDER BY revision DESC, id ASC`,
          [
            scope.tenantId,
            scope.appId,
            [...PAYROLL_EMPLOYEE_FIELDS],
            access.roleCodes,
          ],
        );
        grantRows = res.rows;
      } catch (error) {
        if (isUndefinedTableError(error)) {
          return { status: 'blocked_source', reason: 'not_connected' };
        }
        throw error;
      }
    }

    if (!localConfigured && grantRows.length === 0) {
      return { status: 'blocked_source', reason: 'not_granted' };
    }

    const employeesById = new Map<string, EmployeeRow>();
    if (localConfigured) {
      const local = await this.pool.query<EmployeeRow>(
        `SELECT id, application_id, employee_code, full_name,
                account_membership_id, lock_version
         FROM employee_records
         WHERE tenant_id=$1 AND application_id=$2 AND deleted_at IS NULL
           AND employment_status='active' AND effective_from <= now()
           AND (effective_to IS NULL OR effective_to > now())
         ORDER BY employee_code ASC`,
        [scope.tenantId, scope.appId],
      );
      for (const row of local.rows) employeesById.set(row.id, row);
    }
    for (const grant of grantRows) {
      const empRes = await this.pool.query<EmployeeRow>(
        `SELECT id, application_id, employee_code, full_name,
                account_membership_id, lock_version
         FROM employee_records
         WHERE tenant_id = $1
           AND application_id = $2
           AND id = ANY($3::uuid[])
           AND deleted_at IS NULL
           AND employment_status = 'active'
           AND effective_from <= now()
           AND (effective_to IS NULL OR effective_to > now())
         ORDER BY employee_code ASC`,
        [scope.tenantId, grant.source_application_id, grant.record_ids],
      );
      for (const row of empRes.rows) {
        employeesById.set(row.id, row);
      }
    }

    const attendanceResult = await this.tryLoadAttendanceSnapshot(
      scope,
      period,
      employeesById,
    );
    if (attendanceResult !== null) {
      if (
        attendanceResult.status === 'ok' &&
        attendanceResult.lines.length > 0
      ) {
        await this.audit.record({
          tenantId: scope.tenantId,
          actorMembershipId: scope.membershipId,
          action: AuditAction.SHARE_ACCESSED,
          resourceType: 'payroll_attendance_source',
          result: AuditResult.SUCCESS,
          metadata: {
            sourceAppId: scope.appId,
            targetAppId: scope.appId,
            resourceType: 'attendance_snapshot',
            action: 'read',
            revision: attendanceResult.sourceRevision,
          },
        });
      }
      return attendanceResult;
    }

    const primaryGrant = grantRows[0];
    const lines: PayrollSourceLine[] = [...employeesById.values()].map(
      (emp) => ({
        employeeRecordId: emp.id,
        employeeCode: emp.employee_code,
        fullName: emp.full_name,
        membershipId: emp.account_membership_id,
        values: {},
      }),
    );

    if (lines.length > 0) {
      await this.audit.record({
        tenantId: scope.tenantId,
        actorMembershipId: scope.membershipId,
        action: AuditAction.SHARE_ACCESSED,
        resourceType: 'payroll_employee_source',
        result: AuditResult.SUCCESS,
        metadata: {
          sourceAppId: localConfigured
            ? scope.appId
            : primaryGrant.source_application_id,
          targetAppId: scope.appId,
          resourceType: 'employees',
          action: 'read',
          revision: localConfigured ? 1 : primaryGrant.revision,
        },
      });
    }

    return {
      status: 'ok',
      sourceType: 'employee_share',
      sourceRef: localConfigured
        ? `employee:${scope.appId}:local`
        : `employee:${primaryGrant.source_application_id}:grant:${primaryGrant.id}`,
      sourceRevision: localConfigured
        ? createHash('sha256')
            .update(
              JSON.stringify(
                [...employeesById.values()]
                  .map((employee) => [employee.id, employee.lock_version])
                  .sort(([left], [right]) =>
                    String(left).localeCompare(String(right)),
                  ),
              ),
            )
            .digest('hex')
        : String(primaryGrant.revision),
      lines,
    };
  }

  private async tryLoadAttendanceSnapshot(
    scope: PayrollScope,
    period: Period,
    employeesById: Map<string, EmployeeRow>,
  ): Promise<PayrollSourceResult | null> {
    let attendancePeriods: AttendancePeriodRow[];
    try {
      const periodRes = await this.pool.query<AttendancePeriodRow>(
        `SELECT id, application_id,
                ((starts_at AT TIME ZONE time_zone)::date <= $3::date
                 AND (ends_at AT TIME ZONE time_zone)::date >= $4::date) AS covers_payroll
         FROM attendance_periods
         WHERE tenant_id = $1
           AND application_id = $2
           AND (starts_at AT TIME ZONE time_zone)::date <= $4::date
           AND (ends_at AT TIME ZONE time_zone)::date >= $3::date
         ORDER BY created_at DESC`,
        [scope.tenantId, scope.appId, period.startDate, period.endDate],
      );
      attendancePeriods = periodRes.rows;
    } catch (error) {
      if (isUndefinedTableError(error)) {
        return null;
      }
      throw error;
    }

    if (attendancePeriods.length === 0) {
      return null;
    }

    // A partial attendance period cannot stand in for the full payroll period.
    if (!attendancePeriods[0].covers_payroll) {
      return { status: 'blocked_source', reason: 'not_closed' };
    }

    const attendancePeriod = attendancePeriods[0];
    const snapRes = await this.pool.query<AttendanceSnapshotRow>(
      `SELECT id,
              application_id,
              application_version_id,
              period_id,
              revision,
              snapshot,
              checksum,
              confirmed_by_membership_id,
              confirmed_at
       FROM attendance_snapshots
       WHERE tenant_id = $1
         AND application_id = $2
         AND period_id = $3
         AND status = 'confirmed'
       ORDER BY revision DESC
       LIMIT 1`,
      [scope.tenantId, attendancePeriod.application_id, attendancePeriod.id],
    );

    if (snapRes.rows.length === 0) {
      return { status: 'blocked_source', reason: 'not_closed' };
    }

    const snap = snapRes.rows[0];
    if (
      snap.snapshot.periodId !== snap.period_id ||
      snap.snapshot.revision !== snap.revision
    ) {
      return { status: 'blocked_source', reason: 'not_closed' };
    }
    const confirmedAt =
      snap.confirmed_at instanceof Date
        ? snap.confirmed_at.toISOString()
        : String(snap.confirmed_at);

    const projection = projectConfirmedAttendance({
      tenantId: scope.tenantId,
      sourceAppId: snap.application_id,
      sourceAppVersionId: snap.application_version_id,
      snapshotId: snap.id,
      confirmedAt,
      confirmedByMembershipId: snap.confirmed_by_membership_id,
      snapshotHash: snap.checksum,
      snapshot: snap.snapshot,
    });

    const workedAssignments = projection.lines.filter(
      (line) => line.observedMinutes > 0,
    );
    const dates = new Map<string, { employeeId: string; localDate: string }>();
    if (workedAssignments.length > 0) {
      const assignmentDates = await this.pool.query<{
        id: string;
        employee_id: string;
        source_application_id: string;
        local_date: string;
      }>(
        `SELECT a.id, a.employee_id, a.source_application_id,
                (a.starts_at AT TIME ZONE s.time_zone)::date::text AS local_date
         FROM attendance_assignments a
         JOIN attendance_shifts s ON s.tenant_id=a.tenant_id
           AND s.application_id=a.application_id AND s.id=a.shift_id
         WHERE a.tenant_id=$1 AND a.application_id=$2
           AND a.id=ANY($3::uuid[])
           AND a.ends_at-a.starts_at <= interval '24 hours'`,
        [
          scope.tenantId,
          snap.application_id,
          workedAssignments.map((line) => line.assignmentId),
        ],
      );
      for (const row of assignmentDates.rows) {
        dates.set(row.id, {
          employeeId: `${row.source_application_id}:${row.employee_id}`,
          localDate: row.local_date,
        });
      }
    }

    const minutesByEmployee = new Map<string, number>();
    const daysByEmployee = new Map<string, Set<string>>();
    const incompleteDates = new Set<string>();
    for (const line of projection.lines) {
      const empId = line.employeeRef.employeeId;
      const employee = employeesById.get(empId);
      if (!employee || employee.application_id !== line.employeeRef.sourceAppId)
        continue;
      minutesByEmployee.set(
        empId,
        (minutesByEmployee.get(empId) ?? 0) + line.observedMinutes,
      );
      if (line.observedMinutes > 0) {
        const date = dates.get(line.assignmentId);
        if (
          !date ||
          date.employeeId !== `${line.employeeRef.sourceAppId}:${empId}`
        ) {
          incompleteDates.add(empId);
        } else {
          const days = daysByEmployee.get(empId) ?? new Set<string>();
          days.add(date.localDate);
          daysByEmployee.set(empId, days);
        }
      }
    }

    const lines: PayrollSourceLine[] = [];
    for (const [empId, minutes] of minutesByEmployee.entries()) {
      const emp = employeesById.get(empId);
      if (!emp) continue;
      lines.push({
        employeeRecordId: emp.id,
        employeeCode: emp.employee_code,
        fullName: emp.full_name,
        membershipId: emp.account_membership_id,
        values: {
          observed_minutes: String(minutes),
          ...(!incompleteDates.has(empId) && daysByEmployee.has(empId)
            ? { observed_shift_days: String(daysByEmployee.get(empId)!.size) }
            : {}),
        },
      });
    }

    return {
      status: 'ok',
      sourceType: 'attendance_snapshot',
      sourceRef: `attendance:${snap.application_id}:snapshot:${snap.id}`,
      sourceRevision: String(snap.revision),
      lines,
    };
  }
}
