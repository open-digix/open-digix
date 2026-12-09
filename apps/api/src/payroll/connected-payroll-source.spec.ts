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

import type { Pool } from 'pg';
import type { AppAuthorizationService } from '../identity/app-authorization.service';
import type { AuditService } from '../audit/audit.service';
import { attendanceChecksum } from '../attendance/attendance.checksum';
import type { AttendanceSnapshot } from '../attendance/attendance.types';
import { ConnectedPayrollSource } from './connected-payroll-source';
import type { PayrollScope, Period } from './payroll.repository';

const scope: PayrollScope = {
  tenantId: '11111111-1111-4111-8111-111111111111',
  appId: '22222222-2222-4222-8222-222222222222',
  membershipId: '33333333-3333-4333-8333-333333333333',
};

const period: Period = {
  id: '44444444-4444-4444-8444-444444444444',
  code: '2026-12',
  name: 'Tháng 12/2026 (MẪU THỬ)',
  startDate: '2026-12-01',
  endDate: '2026-12-31',
  status: 'open',
  closedRunId: null,
  version: 1,
  createdAt: '2026-12-01T00:00:00.000Z',
};

function makePool(
  impl: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>,
  localConfigured = false,
): Pool {
  return {
    query: jest.fn((sql: string, params?: unknown[]) =>
      sql.includes('FROM application_versions')
        ? Promise.resolve({ rows: [{ configured: localConfigured }] })
        : impl(sql, params),
    ),
  } as unknown as Pool;
}

function makeSource(
  pool: Pool,
  permissions = ['hr.payroll.inputs.import'],
  roles = ['payroll_admin'],
): ConnectedPayrollSource {
  const authorization = {
    requireAppAccess: jest.fn().mockResolvedValue({
      roleCodes: roles,
      permissions,
    }),
  } as unknown as AppAuthorizationService;
  const audit = {
    record: jest.fn().mockResolvedValue({}),
  } as unknown as AuditService;
  return new ConnectedPayrollSource(pool, authorization, audit);
}

describe('ConnectedPayrollSource', () => {
  it('loads local employee projection without an inter-app grant', async () => {
    const employeeId = '55555555-5555-4555-8555-555555555555';
    const pool = makePool((sql, params) => {
      if (sql.includes('FROM employee_records')) {
        expect(params).toEqual([scope.tenantId, scope.appId]);
        return Promise.resolve({
          rows: [
            {
              id: employeeId,
              application_id: scope.appId,
              employee_code: 'NV01',
              full_name: 'Nguyễn Văn A',
              account_membership_id: scope.membershipId,
              lock_version: 3,
            },
          ],
        });
      }
      return Promise.resolve({ rows: [] });
    }, true);
    const result = await makeSource(pool, [
      'hr.payroll.inputs.import',
      'hr.employees.employees.update',
    ]).load(scope, period);
    expect(result).toMatchObject({
      status: 'ok',
      sourceType: 'employee_share',
      sourceRef: `employee:${scope.appId}:local`,
      lines: [{ employeeRecordId: employeeId, values: {} }],
    });
    expect(
      (pool.query as jest.Mock).mock.calls.some(([sql]) =>
        String(sql).includes('FROM hr_employee_read_grants'),
      ),
    ).toBe(false);
  });

  it('requires full Employee access for the local projection', async () => {
    const pool = makePool(() => Promise.resolve({ rows: [] }), true);
    await expect(makeSource(pool).load(scope, period)).resolves.toEqual({
      status: 'blocked_source',
      reason: 'not_granted',
    });
  });

  it('loads a confirmed local attendance snapshot without a grant', async () => {
    const employeeId = '55555555-5555-4555-8555-555555555555';
    const snapshot: AttendanceSnapshot = {
      schemaVersion: 1,
      periodId: 'att-period-1',
      revision: 1,
      status: 'confirmed',
      ruleVersion: 'vn-v1',
      sourceEventIds: ['event-1'],
      sourceRequestIds: [],
      lines: [
        {
          employee: {
            tenantId: scope.tenantId,
            sourceAppId: scope.appId,
            employeeId,
          },
          assignmentId: 'assignment-1',
          observedMinutes: 480,
          eventIds: ['event-1'],
          approvedRequestIds: [],
        },
        {
          employee: {
            tenantId: scope.tenantId,
            sourceAppId: scope.appId,
            employeeId,
          },
          assignmentId: 'assignment-2',
          observedMinutes: 240,
          eventIds: ['event-1'],
          approvedRequestIds: [],
        },
        {
          employee: {
            tenantId: scope.tenantId,
            sourceAppId: scope.appId,
            employeeId,
          },
          assignmentId: 'assignment-3',
          observedMinutes: 240,
          eventIds: ['event-1'],
          approvedRequestIds: [],
        },
      ],
    };
    const pool = makePool((sql) => {
      if (sql.includes('FROM employee_records'))
        return Promise.resolve({
          rows: [
            {
              id: employeeId,
              application_id: scope.appId,
              employee_code: 'NV01',
              full_name: 'Nguyễn Văn A',
              account_membership_id: null,
              lock_version: 1,
            },
          ],
        });
      if (sql.includes('FROM attendance_periods'))
        return Promise.resolve({
          rows: [
            {
              id: 'att-period-1',
              application_id: scope.appId,
              covers_payroll: true,
            },
          ],
        });
      if (sql.includes('FROM attendance_snapshots'))
        return Promise.resolve({
          rows: [
            {
              id: 'snapshot-1',
              application_id: scope.appId,
              application_version_id: 'version-1',
              period_id: 'att-period-1',
              revision: 1,
              snapshot,
              checksum: attendanceChecksum(snapshot),
              confirmed_by_membership_id: scope.membershipId,
              confirmed_at: '2027-01-01T00:00:00Z',
            },
          ],
        });
      if (sql.includes('FROM attendance_assignments a'))
        return Promise.resolve({
          rows: [
            {
              id: 'assignment-1',
              employee_id: employeeId,
              source_application_id: scope.appId,
              local_date: '2026-12-01',
            },
            {
              id: 'assignment-2',
              employee_id: employeeId,
              source_application_id: scope.appId,
              local_date: '2026-12-01',
            },
            {
              id: 'assignment-3',
              employee_id: employeeId,
              source_application_id: scope.appId,
              local_date: '2026-12-02',
            },
          ],
        });
      return Promise.resolve({ rows: [] });
    }, true);
    const result = await makeSource(pool, [
      'hr.payroll.inputs.import',
      'hr.employees.employees.update',
    ]).load(scope, period);
    expect(result).toMatchObject({
      status: 'ok',
      sourceType: 'attendance_snapshot',
      sourceRef: `attendance:${scope.appId}:snapshot:snapshot-1`,
      sourceRevision: '1',
      lines: [
        {
          employeeRecordId: employeeId,
          values: { observed_minutes: '960', observed_shift_days: '2' },
        },
      ],
    });
    expect(
      (result as Extract<typeof result, { status: 'ok' }>).lines[0].values,
    ).not.toHaveProperty('work_days');
  });

  it('returns an empty projection when the local app has no active employees', async () => {
    const pool = makePool(() => Promise.resolve({ rows: [] }), true);
    const result = await makeSource(pool, [
      'hr.payroll.inputs.import',
      'hr.employees.employees.update',
    ]).load(scope, period);
    expect(result).toMatchObject({ status: 'ok', lines: [] });
  });

  it('returns not_connected when hr_employee_read_grants table does not exist', async () => {
    const pool = makePool(() => {
      const err = Object.assign(new Error('relation does not exist'), {
        code: '42P01',
      });
      return Promise.reject(err);
    });
    const source = makeSource(pool);

    await expect(source.load(scope, period)).resolves.toEqual({
      status: 'blocked_source',
      reason: 'not_connected',
    });
  });

  it('returns not_granted when no active share grant targets the payroll app', async () => {
    const pool = makePool(() => Promise.resolve({ rows: [] }));
    const source = makeSource(pool);

    await expect(source.load(scope, period)).resolves.toEqual({
      status: 'blocked_source',
      reason: 'not_granted',
    });
    const calls = (pool.query as jest.Mock).mock.calls as unknown as [
      string,
      unknown[],
    ][];
    const grantCall = calls.find(([sql]) =>
      String(sql).includes('FROM hr_employee_read_grants'),
    );
    expect(grantCall).toBeDefined();
    if (!grantCall) throw new Error('Missing grant query');
    expect(grantCall[0]).toContain("status = 'active'");
    expect(grantCall[0]).toContain('expires_at > now()');
    expect(grantCall[0]).toContain('fields @> $3::text[]');
    expect(grantCall[0]).toContain('target_roles && $4::text[]');
    expect(grantCall[1][0]).toBe(scope.tenantId);
    expect(grantCall[1][1]).toBe(scope.appId);
  });

  it('returns not_closed when an overlapping attendance period has no confirmed snapshot', async () => {
    const empId = '55555555-5555-4555-8555-555555555555';
    const pool = makePool((sql) => {
      if (sql.includes('FROM hr_employee_read_grants')) {
        return Promise.resolve({
          rows: [
            {
              id: 'grant-1',
              revision: 2,
              source_application_id: 'emp-app-1',
              record_ids: [empId],
            },
          ],
        });
      }
      if (sql.includes('FROM employee_records')) {
        return Promise.resolve({
          rows: [
            {
              id: empId,
              application_id: 'emp-app-1',
              employee_code: 'NV01',
              full_name: 'Nguyễn Văn A (MẪU THỬ)',
              account_membership_id: scope.membershipId,
            },
          ],
        });
      }
      if (sql.includes('FROM attendance_periods')) {
        return Promise.resolve({
          rows: [
            {
              id: 'att-period-1',
              application_id: scope.appId,
              covers_payroll: true,
            },
          ],
        });
      }
      if (sql.includes('FROM attendance_snapshots')) {
        return Promise.resolve({ rows: [] });
      }
      return Promise.resolve({ rows: [] });
    });

    const source = makeSource(pool);
    await expect(source.load(scope, period)).resolves.toEqual({
      status: 'blocked_source',
      reason: 'not_closed',
    });
  });

  it('blocks a confirmed snapshot for a period that does not cover the payroll dates', async () => {
    const pool = makePool((sql) => {
      if (sql.includes('FROM hr_employee_read_grants'))
        return Promise.resolve({
          rows: [
            {
              id: 'grant-1',
              revision: 1,
              source_application_id: 'emp-app-1',
              record_ids: [],
            },
          ],
        });
      if (sql.includes('FROM attendance_periods'))
        return Promise.resolve({
          rows: [
            {
              id: 'partial-period',
              application_id: scope.appId,
              covers_payroll: false,
            },
          ],
        });
      return Promise.resolve({ rows: [] });
    });
    await expect(makeSource(pool).load(scope, period)).resolves.toEqual({
      status: 'blocked_source',
      reason: 'not_closed',
    });
    expect(
      (pool.query as jest.Mock).mock.calls.some(([sql]) =>
        String(sql).includes('FROM attendance_snapshots'),
      ),
    ).toBe(false);
  });

  it('rejects a snapshot whose embedded period differs from its database period', async () => {
    const pool = makePool((sql) => {
      if (sql.includes('FROM hr_employee_read_grants'))
        return Promise.resolve({
          rows: [
            {
              id: 'grant-1',
              revision: 1,
              source_application_id: 'emp-app-1',
              record_ids: [],
            },
          ],
        });
      if (sql.includes('FROM attendance_periods'))
        return Promise.resolve({
          rows: [
            {
              id: 'att-period-1',
              application_id: scope.appId,
              covers_payroll: true,
            },
          ],
        });
      if (sql.includes('FROM attendance_snapshots'))
        return Promise.resolve({
          rows: [
            {
              period_id: 'att-period-1',
              revision: 1,
              snapshot: { periodId: 'other-period', revision: 1 },
            },
          ],
        });
      return Promise.resolve({ rows: [] });
    });
    await expect(makeSource(pool).load(scope, period)).resolves.toEqual({
      status: 'blocked_source',
      reason: 'not_closed',
    });
  });

  it('returns employee_share lines when granted and no attendance period overlaps', async () => {
    const empId = '55555555-5555-4555-8555-555555555555';
    const pool = makePool((sql) => {
      if (sql.includes('FROM hr_employee_read_grants')) {
        return Promise.resolve({
          rows: [
            {
              id: 'grant-1',
              revision: 3,
              source_application_id: 'emp-app-1',
              record_ids: [empId],
            },
          ],
        });
      }
      if (sql.includes('FROM employee_records')) {
        return Promise.resolve({
          rows: [
            {
              id: empId,
              application_id: 'emp-app-1',
              employee_code: 'NV01',
              full_name: 'Nguyễn Văn A (MẪU THỬ)',
              account_membership_id: scope.membershipId,
            },
          ],
        });
      }
      return Promise.resolve({ rows: [] });
    });

    const source = makeSource(pool);
    await expect(source.load(scope, period)).resolves.toEqual({
      status: 'ok',
      sourceType: 'employee_share',
      sourceRef: 'employee:emp-app-1:grant:grant-1',
      sourceRevision: '3',
      lines: [
        {
          employeeRecordId: empId,
          employeeCode: 'NV01',
          fullName: 'Nguyễn Văn A (MẪU THỬ)',
          membershipId: scope.membershipId,
          values: {},
        },
      ],
    });
  });

  it('returns verified attendance_snapshot lines and filters out ungranted employees', async () => {
    const grantedEmpId = '55555555-5555-4555-8555-555555555555';
    const ungrantedEmpId = '66666666-6666-4666-8666-666666666666';
    const snapshot: AttendanceSnapshot = {
      schemaVersion: 1,
      periodId: 'att-period-1',
      revision: 2,
      status: 'confirmed',
      ruleVersion: 'vn-v1',
      sourceEventIds: ['ev-1', 'ev-2'],
      sourceRequestIds: [],
      lines: [
        {
          employee: {
            tenantId: scope.tenantId,
            sourceAppId: 'emp-app-1',
            employeeId: grantedEmpId,
          },
          assignmentId: 'asg-1',
          observedMinutes: 10560, // 22 days * 480 min
          eventIds: ['ev-1'],
          approvedRequestIds: [],
        },
        {
          employee: {
            tenantId: scope.tenantId,
            sourceAppId: 'emp-app-1',
            employeeId: ungrantedEmpId,
          },
          assignmentId: 'asg-2',
          observedMinutes: 9600,
          eventIds: ['ev-2'],
          approvedRequestIds: [],
        },
      ],
    };
    const checksum = attendanceChecksum(snapshot);

    const pool = makePool((sql) => {
      if (sql.includes('FROM hr_employee_read_grants')) {
        return Promise.resolve({
          rows: [
            {
              id: 'grant-1',
              revision: 1,
              source_application_id: 'emp-app-1',
              record_ids: [grantedEmpId],
            },
          ],
        });
      }
      if (sql.includes('FROM employee_records')) {
        return Promise.resolve({
          rows: [
            {
              id: grantedEmpId,
              application_id: 'emp-app-1',
              employee_code: 'NV01',
              full_name: 'Nguyễn Văn A (MẪU THỬ)',
              account_membership_id: scope.membershipId,
            },
          ],
        });
      }
      if (sql.includes('FROM attendance_periods')) {
        return Promise.resolve({
          rows: [
            {
              id: 'att-period-1',
              application_id: scope.appId,
              covers_payroll: true,
            },
          ],
        });
      }
      if (sql.includes('FROM attendance_snapshots')) {
        return Promise.resolve({
          rows: [
            {
              id: 'snap-1',
              application_id: scope.appId,
              application_version_id: 'att-ver-1',
              period_id: 'att-period-1',
              revision: 2,
              snapshot,
              checksum,
              confirmed_by_membership_id: scope.membershipId,
              confirmed_at: '2026-12-31T10:00:00.000Z',
            },
          ],
        });
      }
      return Promise.resolve({ rows: [] });
    });

    const source = makeSource(pool);
    await expect(source.load(scope, period)).resolves.toEqual({
      status: 'ok',
      sourceType: 'attendance_snapshot',
      sourceRef: `attendance:${scope.appId}:snapshot:snap-1`,
      sourceRevision: '2',
      lines: [
        {
          employeeRecordId: grantedEmpId,
          employeeCode: 'NV01',
          fullName: 'Nguyễn Văn A (MẪU THỬ)',
          membershipId: scope.membershipId,
          values: {
            observed_minutes: '10560',
          },
        },
      ],
    });
  });
});
