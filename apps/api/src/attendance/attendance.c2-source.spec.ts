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

import { NotFoundException } from '@nestjs/common';
import {
  C2EmployeeProjectionSource,
  type C2EmployeeReadPort,
  type EmployeeReadGrant,
  type SharedEmployeeFields,
} from './attendance.c2-source';
import { AttendanceService } from './attendance.service';
import { EmployeeSourceAdapter } from './attendance.source';
import type { AttendanceRepository } from './attendance.repository';

const employee = {
  tenantId: 'tenant-a',
  sourceAppId: 'employee-app',
  employeeId: 'employee-a',
};
const input = {
  targetAppId: 'attendance-app',
  actorMembershipId: 'member-a',
  employee,
  at: '2026-12-06T09:00:00Z',
};
const grant: EmployeeReadGrant = {
  id: 'grant-a',
  revision: 1,
  tenantId: employee.tenantId,
  sourceAppId: employee.sourceAppId,
  targetAppId: input.targetAppId,
  status: 'active',
  resourceType: 'employees',
  allowedActions: ['read'],
  actorAuthorized: true,
  recordIds: [employee.employeeId],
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
  expiresAt: '2099-01-01T00:00:00Z',
};
const fields: SharedEmployeeFields = {
  ref: employee,
  accountMembershipId: 'member-a',
  approverMembershipId: 'manager-a',
  employmentStatus: 'active',
  effectiveFrom: '2026-01-01T00:00:00Z',
  effectiveTo: null,
  lockVersion: 4,
  departmentRef: 'department-a',
  positionRef: 'position-a',
};

function setup() {
  let activeGrant: EmployeeReadGrant | null = { ...grant };
  let onRead: (() => void) | null = null;
  const c2: C2EmployeeReadPort = {
    currentGrant: jest
      .fn()
      .mockImplementation(() => Promise.resolve(activeGrant)),
    readProjection: jest.fn().mockImplementation(() => {
      onRead?.();
      return Promise.resolve(fields);
    }),
  };
  const source = new C2EmployeeProjectionSource(c2);
  return {
    source,
    c2,
    changeGrant: (value: EmployeeReadGrant | null) => {
      activeGrant = value;
    },
    duringRead: (callback: () => void) => {
      onRead = callback;
    },
  };
}

describe('C2 Employee → Attendance source adapter (synthetic port)', () => {
  it('accepts same-app employee records only with the local app marker', async () => {
    const { source, changeGrant, c2 } = setup();
    const localInput = {
      ...input,
      targetAppId: employee.sourceAppId,
    };
    changeGrant({
      ...grant,
      id: employee.sourceAppId,
      targetAppId: employee.sourceAppId,
    });
    await expect(source.resolve(localInput)).resolves.toMatchObject({
      grantId: employee.sourceAppId,
      ref: employee,
    });
    expect(c2.readProjection).toHaveBeenCalledTimes(1);
    changeGrant({ ...grant, targetAppId: employee.sourceAppId });
    await expect(source.resolve(localInput)).rejects.toThrow(NotFoundException);
  });
  it('projects only the approved fields and pins grant/source version', async () => {
    const { source, c2 } = setup();
    await expect(source.resolve(input)).resolves.toEqual({
      ref: employee,
      membershipId: 'member-a',
      approverMembershipId: 'manager-a',
      status: 'active',
      effectiveFrom: fields.effectiveFrom,
      effectiveTo: null,
      sourceVersion: 4,
      grantId: grant.id,
      departmentRef: fields.departmentRef,
    });
    expect(c2.readProjection).toHaveBeenCalledWith({
      ...input,
      grantId: grant.id,
      grantRevision: 1,
    });
    expect(c2.currentGrant).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['missing', null],
    ['revoked', { ...grant, status: 'revoked' }],
    ['expired', { ...grant, expiresAt: '2020-01-01T00:00:00Z' }],
    ['wrong tenant', { ...grant, tenantId: 'tenant-b' }],
    ['wrong target', { ...grant, targetAppId: 'payroll-app' }],
    ['wrong source', { ...grant, sourceAppId: 'another-employee-app' }],
    ['other employee', { ...grant, recordIds: ['employee-b'] }],
    ['no actor role', { ...grant, actorAuthorized: false }],
    ['no read permission', { ...grant, allowedActions: ['write'] }],
    [
      'missing approver field',
      {
        ...grant,
        fields: grant.fields.filter(
          (field) => field !== 'approverMembershipId',
        ),
      },
    ],
  ] as Array<[string, EmployeeReadGrant | null]>)(
    'hides %s without reading the employee',
    async (_case, invalid) => {
      const { source, c2, changeGrant } = setup();
      changeGrant(invalid);
      await expect(source.resolve(input)).rejects.toThrow(NotFoundException);
      expect(c2.readProjection).not.toHaveBeenCalled();
    },
  );

  it('blocks a revoked or changed grant while projection read is in flight', async () => {
    const { source, changeGrant, duringRead } = setup();
    duringRead(() => changeGrant({ ...grant, status: 'revoked' }));
    await expect(source.resolve(input)).rejects.toThrow(NotFoundException);
    changeGrant({ ...grant });
    duringRead(() => changeGrant({ ...grant, revision: 2 }));
    await expect(source.resolve(input)).rejects.toThrow(NotFoundException);
  });

  it('blocks an inconsistent source identity and maps inactive employment safely', async () => {
    const { source, c2 } = setup();
    jest.mocked(c2.readProjection).mockResolvedValueOnce({
      ...fields,
      ref: { ...employee, employeeId: 'someone-else' },
    });
    await expect(source.resolve(input)).rejects.toThrow(NotFoundException);
    jest.mocked(c2.readProjection).mockResolvedValueOnce({
      ...fields,
      employmentStatus: 'terminated',
    });
    await expect(source.resolve(input)).resolves.toMatchObject({
      status: 'inactive',
    });
  });

  it('fails closed in the Attendance service after a synthetic revoke', async () => {
    const { source, changeGrant } = setup();
    const repository = {
      shift: jest.fn().mockResolvedValue({
        id: 'shift-a',
        startsAt: input.at,
        endsAt: '2026-12-06T17:00:00Z',
      }),
      transaction: jest.fn(),
    };
    const service = new AttendanceService(
      repository as unknown as AttendanceRepository,
      new EmployeeSourceAdapter(source),
    );
    changeGrant({ ...grant, status: 'revoked' });
    await expect(
      service.assign(
        {
          tenantId: employee.tenantId,
          applicationId: input.targetAppId,
          actorMembershipId: input.actorMembershipId,
        },
        'shift-a',
        employee,
      ),
    ).rejects.toThrow(NotFoundException);
    expect(repository.transaction).not.toHaveBeenCalled();
  });
});
