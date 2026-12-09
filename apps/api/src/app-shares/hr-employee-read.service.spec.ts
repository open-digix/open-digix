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
import type { EmployeesService } from '../employees/employees.service';
import type { AuditService } from '../audit/audit.service';
import { HrEmployeeReadService } from './hr-employee-read.service';

const input = {
  targetAppId: 'attendance-app',
  actorMembershipId: 'member-a',
  employee: {
    tenantId: 'tenant-a',
    sourceAppId: 'employee-app',
    employeeId: 'employee-a',
  },
  at: '2026-12-06T09:00:00Z',
};
const grantRow = {
  id: 'grant-a',
  revision: 1,
  tenant_id: input.employee.tenantId,
  source_application_id: input.employee.sourceAppId,
  target_application_id: input.targetAppId,
  status: 'active',
  resource_type: 'employees',
  allowed_actions: ['read'],
  record_ids: [input.employee.employeeId],
  fields: [
    'accountMembershipId',
    'approverMembershipId',
    'employmentStatus',
    'effectiveFrom',
    'effectiveTo',
    'lockVersion',
    'departmentRef',
    'positionRef',
  ],
  target_roles: ['employee'],
  expires_at: new Date('2099-01-01T00:00:00Z'),
};

function setup() {
  const query = jest.fn().mockResolvedValue({ rows: [grantRow], rowCount: 1 });
  const requireAppAccess = jest.fn().mockResolvedValue({
    roleCodes: ['employee'],
    permissions: ['hr.attendance.events.record_self'],
  });
  const requirePermission = jest.fn().mockResolvedValue({
    roleCodes: ['publisher'],
    permissions: ['hr.employees.employees.update'],
  });
  const requireApplication = jest
    .fn()
    .mockResolvedValue({ id: input.targetAppId });
  const get = jest.fn().mockResolvedValue({
    id: input.employee.employeeId,
    tenantId: input.employee.tenantId,
    applicationId: input.employee.sourceAppId,
    accountMembershipId: 'member-a',
    approverMembershipId: 'manager-a',
    employmentStatus: 'active',
    effectiveFrom: new Date('2026-01-01T00:00:00Z'),
    effectiveTo: null,
    lockVersion: 3,
    departmentRef: 'unit-a',
    positionRef: 'position-a',
    fullName: 'Private name',
    workEmail: 'private@example.test',
  });
  const record = jest.fn().mockResolvedValue(undefined);
  const service = new HrEmployeeReadService(
    { query } as unknown as Pool,
    {
      requireAppAccess,
      requirePermission,
      requireApplication,
    } as unknown as AppAuthorizationService,
    { get } as unknown as EmployeesService,
    { record } as unknown as AuditService,
  );
  return {
    service,
    query,
    requireAppAccess,
    requirePermission,
    requireApplication,
    get,
    record,
  };
}

describe('PostgreSQL C2 Employee read service (isolated port)', () => {
  it.each([
    [true, true],
    [false, false],
  ])(
    'issues payroll identity fields only for a payroll target (%s)',
    async (enabled, expected) => {
      const { service, query } = setup();
      query.mockResolvedValueOnce({ rows: [{ enabled }] });
      query.mockResolvedValueOnce({ rows: [{ id: 'new-grant' }] });
      await expect(
        service.grant(
          {
            tenantId: input.employee.tenantId,
            membershipId: input.actorMembershipId,
          },
          {
            sourceAppId: input.employee.sourceAppId,
            targetAppId: input.targetAppId,
            employeeIds: [input.employee.employeeId],
            targetRoles: ['employee'],
            expiresAt: '2099-01-01T00:00:00Z',
          },
        ),
      ).resolves.toBe('new-grant');
      const calls = query.mock.calls as unknown as [string, unknown[]][];
      const fields = calls[1][1][4] as string[];
      expect(fields.includes('employeeCode')).toBe(expected);
      expect(fields.includes('fullName')).toBe(expected);
    },
  );

  it('uses the current app Employee record without a cross-app grant', async () => {
    const { service, query, get, record } = setup();
    const local = {
      ...input,
      targetAppId: input.employee.sourceAppId,
    };
    query.mockResolvedValueOnce({
      rows: [
        {
          source_application_id: 'another-app',
          employee_id: 'shared-employee',
        },
        {
          source_application_id: local.targetAppId,
          employee_id: input.employee.employeeId,
        },
      ],
    });
    await expect(
      service.selfEmployeeRef({
        tenantId: input.employee.tenantId,
        targetAppId: local.targetAppId,
        actorMembershipId: input.actorMembershipId,
      }),
    ).resolves.toEqual(input.employee);
    const grant = await service.currentGrant(local);
    expect(grant).toMatchObject({
      id: local.targetAppId,
      actorAuthorized: true,
    });
    expect(query).toHaveBeenCalledTimes(1);
    await expect(
      service.readProjection({
        ...local,
        grantId: local.targetAppId,
        grantRevision: 1,
      }),
    ).resolves.toMatchObject({ accountMembershipId: 'member-a' });
    expect(get).toHaveBeenCalledWith({
      tenantId: input.employee.tenantId,
      applicationId: local.targetAppId,
      employeeId: input.employee.employeeId,
    });
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ resourceType: 'local_employee_attendance' }),
    );
  });

  it('does not resolve local employees when the HR feature is unavailable', async () => {
    const { service, get } = setup();
    get.mockRejectedValue(new Error('FEATURE_NOT_ENABLED'));
    await expect(
      service.currentGrant({
        ...input,
        targetAppId: input.employee.sourceAppId,
      }),
    ).rejects.toThrow('FEATURE_NOT_ENABLED');
  });
  it('derives the self Employee ref only from an active linked record and C2 grant', async () => {
    const { service, query, requireAppAccess } = setup();
    query.mockResolvedValueOnce({
      rows: [
        {
          source_application_id: input.employee.sourceAppId,
          employee_id: input.employee.employeeId,
        },
      ],
      rowCount: 1,
    });
    await expect(
      service.selfEmployeeRef({
        tenantId: input.employee.tenantId,
        targetAppId: input.targetAppId,
        actorMembershipId: input.actorMembershipId,
      }),
    ).resolves.toEqual(input.employee);
    expect(requireAppAccess).toHaveBeenCalledWith({
      tenantId: input.employee.tenantId,
      applicationId: input.targetAppId,
      membershipId: input.actorMembershipId,
    });
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('e.account_membership_id=$3'),
      expect.any(Array),
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("g.status='active'"),
      expect.any(Array),
    );
  });

  it('checks actor target roles and returns only minimal Employee fields', async () => {
    const { service, query, get, record } = setup();
    await expect(service.currentGrant(input)).resolves.toMatchObject({
      id: 'grant-a',
      actorAuthorized: true,
      recordIds: [input.employee.employeeId],
    });
    const projected = await service.readProjection({
      ...input,
      grantId: 'grant-a',
      grantRevision: 1,
    });
    expect(projected).toMatchObject({
      ref: input.employee,
      accountMembershipId: 'member-a',
      lockVersion: 3,
    });
    expect(JSON.stringify(projected)).not.toMatch(
      /Private name|private@example.test/,
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('fields @> $7::text[]'),
      expect.arrayContaining([
        'grant-a',
        1,
        input.employee.tenantId,
        input.employee.sourceAppId,
        input.targetAppId,
        input.employee.employeeId,
      ]),
    );
    expect(get).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        resourceType: 'shared_employee',
        resourceId: input.employee.employeeId,
      }),
    );
  });

  it('does not read Employee records when grant role or revision is missing', async () => {
    const { service, query, requireAppAccess, get } = setup();
    requireAppAccess.mockResolvedValue({ roleCodes: ['outsider'] });
    await expect(service.currentGrant(input)).resolves.toBeNull();
    await expect(
      service.readProjection({
        ...input,
        grantId: 'grant-a',
        grantRevision: 1,
      }),
    ).resolves.toBeNull();
    expect(get).not.toHaveBeenCalled();
    requireAppAccess.mockResolvedValue({ roleCodes: ['employee'] });
    query.mockResolvedValue({ rows: [], rowCount: 0 });
    await expect(
      service.readProjection({
        ...input,
        grantId: 'grant-a',
        grantRevision: 2,
      }),
    ).resolves.toBeNull();
    expect(get).not.toHaveBeenCalled();
  });

  it('requires a source publisher before issuing or revoking a grant', async () => {
    const { service, query, get, requirePermission } = setup();
    const actor = {
      tenantId: input.employee.tenantId,
      membershipId: input.actorMembershipId,
    };
    requirePermission.mockResolvedValue({
      roleCodes: ['employee'],
      permissions: ['hr.employees.employees.update'],
    });
    await expect(
      service.grant(actor, {
        sourceAppId: input.employee.sourceAppId,
        targetAppId: input.targetAppId,
        employeeIds: [input.employee.employeeId],
        targetRoles: ['employee'],
        expiresAt: '2099-01-01T00:00:00Z',
      }),
    ).rejects.toThrow('Source owner approval required.');
    expect(get).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();

    query.mockResolvedValueOnce({
      rows: [{ source_application_id: input.employee.sourceAppId }],
    });
    await expect(
      service.revoke(actor, input.employee.sourceAppId, 'grant-a', 1),
    ).rejects.toThrow('Source owner approval required.');
    expect(query).toHaveBeenCalledTimes(1);
  });
});
