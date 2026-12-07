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
import type { Pool, QueryResultRow } from 'pg';
import { DATABASE_POOL } from '../database/database.module';
import { projectConfirmedAttendance } from '../attendance/attendance.contract';
import type { AttendanceSnapshot } from '../attendance/attendance.types';
import type { PayrollScope, Period } from './payroll.repository';
import type {
  PayrollSourceLine,
  PayrollSourcePort,
  PayrollSourceResult,
} from './payroll-sources';

const MINUTES_PER_WORK_DAY = 480;

interface GrantRow extends QueryResultRow {
  id: string;
  revision: number;
  source_application_id: string;
  record_ids: string[];
}

interface EmployeeRow extends QueryResultRow {
  id: string;
  application_id: string;
  employee_code: string;
  full_name: string;
  account_membership_id: string | null;
}

interface AttendancePeriodRow extends QueryResultRow {
  id: string;
  application_id: string;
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

function formatWorkDays(observedMinutes: number): string {
  const days = observedMinutes / MINUTES_PER_WORK_DAY;
  return days.toFixed(2).replace(/\.00$/, '');
}

/**
 * Production PayrollSourcePort adapter that reads:
 * 1. Active `hr_employee_read_grants` targeting the payroll application;
 * 2. Confirmed, checksum-verified `attendance_snapshots` matching the payroll
 *    period date range (when an attendance period exists for that range).
 *
 * Fails closed: returns `not_connected`, `not_granted`, or `not_closed`
 * whenever the prerequisite share grant or closed snapshot is missing.
 */
@Injectable()
export class ConnectedPayrollSource implements PayrollSourcePort {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  async load(
    scope: PayrollScope,
    period: Period,
  ): Promise<PayrollSourceResult> {
    let grantRows: GrantRow[];
    try {
      const res = await this.pool.query<GrantRow>(
        `SELECT id, revision, source_application_id, record_ids
         FROM hr_employee_read_grants
         WHERE tenant_id = $1
           AND target_application_id = $2
           AND status = 'active'
           AND effective_from <= now()
           AND expires_at > now()
         ORDER BY revision DESC, id ASC`,
        [scope.tenantId, scope.appId],
      );
      grantRows = res.rows;
    } catch (error) {
      if (isUndefinedTableError(error)) {
        return { status: 'blocked_source', reason: 'not_connected' };
      }
      throw error;
    }

    if (grantRows.length === 0) {
      return { status: 'blocked_source', reason: 'not_granted' };
    }

    const employeesById = new Map<string, EmployeeRow>();
    for (const grant of grantRows) {
      const empRes = await this.pool.query<EmployeeRow>(
        `SELECT id, application_id, employee_code, full_name, account_membership_id
         FROM employee_records
         WHERE tenant_id = $1
           AND application_id = $2
           AND id = ANY($3::uuid[])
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

    return {
      status: 'ok',
      sourceType: 'employee_share',
      sourceRef: `employee:${primaryGrant.source_application_id}:grant:${primaryGrant.id}`,
      sourceRevision: String(primaryGrant.revision),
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
        `SELECT id, application_id
         FROM attendance_periods
         WHERE tenant_id = $1
           AND starts_at::date <= $3::date
           AND ends_at::date >= $2::date
         ORDER BY created_at DESC`,
        [scope.tenantId, period.startDate, period.endDate],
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

    const minutesByEmployee = new Map<string, number>();
    for (const line of projection.lines) {
      const empId = line.employeeRef.employeeId;
      if (!employeesById.has(empId)) continue;
      minutesByEmployee.set(
        empId,
        (minutesByEmployee.get(empId) ?? 0) + line.observedMinutes,
      );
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
          work_days: formatWorkDays(minutes),
          observed_minutes: String(minutes),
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
