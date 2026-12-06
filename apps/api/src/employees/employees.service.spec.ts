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

import { ConflictException, NotFoundException } from '@nestjs/common';
import type { IdempotencyService } from '../idempotency/idempotency.service';
import {
  EmployeeAssignmentConflictError,
  EmployeesRepository,
} from './employees.repository';
import { EmployeesService } from './employees.service';
import type { EmployeeRecord } from './employees.types';

const employee: EmployeeRecord = {
  id: '11111111-1111-4111-8111-111111111111',
  tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  applicationId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  applicationVersionId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  employeeCode: 'EMP-001',
  fullName: 'Nguyễn Văn A',
  workEmail: 'a@example.test',
  workPhone: null,
  departmentRef: 'dept-1',
  positionRef: 'developer',
  accountMembershipId: null,
  accountUserId: null,
  approverMembershipId: null,
  employmentStatus: 'active',
  effectiveFrom: new Date('2026-12-01T00:00:00.000Z'),
  effectiveTo: null,
  createdByMembershipId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  lockVersion: 1,
  createdAt: new Date('2026-12-01T00:00:00.000Z'),
  updatedAt: new Date('2026-12-01T00:00:00.000Z'),
};

describe('EmployeesService', () => {
  let service: EmployeesService;
  let repository: {
    getPublishedFeatureStatus: jest.Mock;
    create: jest.Mock;
    list: jest.Mock;
    findById: jest.Mock;
    history: jest.Mock;
    updateIfVersionMatches: jest.Mock;
    currentVersion: jest.Mock;
    linkExistingMembership: jest.Mock;
  };
  let idempotency: { claim: jest.Mock; complete: jest.Mock; fail: jest.Mock };
  let optimisticVersion: { update: jest.Mock };
  let audit: { record: jest.Mock };
  let tenantMembers: { create: jest.Mock; compensateCreatedMember: jest.Mock };
  let appRoles: { assign: jest.Mock; revoke: jest.Mock };

  beforeEach(() => {
    repository = {
      getPublishedFeatureStatus: jest.fn().mockResolvedValue('enabled'),
      create: jest.fn().mockResolvedValue(employee),
      list: jest
        .fn()
        .mockResolvedValue({ items: [employee], nextCursor: null }),
      findById: jest.fn().mockResolvedValue(employee),
      history: jest
        .fn()
        .mockResolvedValue({ assignments: [], membershipLinks: [] }),
      updateIfVersionMatches: jest.fn().mockResolvedValue(employee),
      currentVersion: jest.fn().mockResolvedValue(1),
      linkExistingMembership: jest.fn().mockResolvedValue(employee),
    };
    idempotency = {
      claim: jest
        .fn()
        .mockResolvedValue({ kind: 'claimed', requestHash: 'hash' }),
      complete: jest.fn().mockResolvedValue(undefined),
      fail: jest.fn().mockResolvedValue(undefined),
    };
    optimisticVersion = { update: jest.fn().mockResolvedValue(employee) };
    audit = { record: jest.fn().mockResolvedValue(undefined) };
    tenantMembers = {
      create: jest.fn(),
      compensateCreatedMember: jest.fn().mockResolvedValue(undefined),
    };
    appRoles = {
      assign: jest.fn(),
      revoke: jest.fn(),
    };
    service = new EmployeesService(
      repository as unknown as EmployeesRepository,
      idempotency as unknown as IdempotencyService,
      optimisticVersion,
      undefined,
      audit as never,
      tenantMembers as never,
      appRoles as never,
    );
  });

  it('requires the published HR feature before reading or writing', async () => {
    repository.getPublishedFeatureStatus.mockResolvedValueOnce('disabled');
    await expect(
      service.list({
        tenantId: employee.tenantId,
        applicationId: employee.applicationId,
        query: { limit: 20 },
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(repository.list).not.toHaveBeenCalled();
  });

  it('creates with tenant and application idempotency scope', async () => {
    await expect(
      service.create({
        tenantId: employee.tenantId,
        applicationId: employee.applicationId,
        actorMembershipId: employee.createdByMembershipId,
        idempotencyKey: 'employee-create-1',
        body: {
          employeeCode: employee.employeeCode,
          fullName: employee.fullName,
          workEmail: employee.workEmail,
          workPhone: employee.workPhone,
          departmentRef: employee.departmentRef,
          positionRef: employee.positionRef,
          accountMembershipId: employee.accountMembershipId,
          approverMembershipId: employee.approverMembershipId,
          employmentStatus: employee.employmentStatus,
          effectiveFrom: employee.effectiveFrom.toISOString(),
          effectiveTo: employee.effectiveTo?.toISOString() ?? null,
        },
      }),
    ).resolves.toBe(employee);
    expect(idempotency.claim).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: employee.tenantId,
        applicationId: employee.applicationId,
        action: 'hr.employees.employees.create',
      }),
      expect.any(Object),
    );
  });

  it('uses optimistic locking for updates and preserves tenant scope', async () => {
    await service.update({
      tenantId: employee.tenantId,
      applicationId: employee.applicationId,
      actorMembershipId: employee.createdByMembershipId,
      employeeId: employee.id,
      idempotencyKey: 'employee-update-1',
      body: {
        employeeCode: employee.employeeCode,
        fullName: employee.fullName,
        workEmail: employee.workEmail,
        workPhone: employee.workPhone,
        departmentRef: employee.departmentRef,
        positionRef: employee.positionRef,
        accountMembershipId: employee.accountMembershipId,
        approverMembershipId: employee.approverMembershipId,
        employmentStatus: employee.employmentStatus,
        effectiveFrom: employee.effectiveFrom.toISOString(),
        effectiveTo: employee.effectiveTo?.toISOString() ?? null,
        expectedVersion: 1,
      },
    });
    expect(optimisticVersion.update).toHaveBeenCalled();
    expect(idempotency.complete).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: employee.tenantId,
        applicationId: employee.applicationId,
      }),
      expect.any(Object),
      200,
      employee,
    );
  });

  it('audits mutations without storing employee PII', async () => {
    await service.create({
      tenantId: employee.tenantId,
      applicationId: employee.applicationId,
      actorMembershipId: employee.createdByMembershipId,
      idempotencyKey: 'employee-audit-create-1',
      body: {
        employeeCode: employee.employeeCode,
        fullName: employee.fullName,
        workEmail: employee.workEmail,
        workPhone: employee.workPhone,
        departmentRef: employee.departmentRef,
        positionRef: employee.positionRef,
        accountMembershipId: employee.accountMembershipId,
        approverMembershipId: employee.approverMembershipId,
        employmentStatus: employee.employmentStatus,
        effectiveFrom: employee.effectiveFrom.toISOString(),
        effectiveTo: employee.effectiveTo?.toISOString() ?? null,
      },
    });

    expect(audit.record).toHaveBeenCalledTimes(1);
    const rawAuditCalls: unknown = audit.record.mock.calls;
    const auditCalls = rawAuditCalls as Array<
      [
        {
          tenantId: string;
          actorMembershipId: string;
          resourceType: string;
          resourceId: string;
          metadata: Record<string, unknown>;
        },
      ]
    >;
    const auditInput = auditCalls[0]?.[0];
    if (!auditInput) throw new Error('Expected an employee audit event.');
    expect(auditInput.tenantId).toBe(employee.tenantId);
    expect(auditInput.actorMembershipId).toBe(employee.createdByMembershipId);
    expect(auditInput.resourceType).toBe('employee');
    expect(auditInput.resourceId).toBe(employee.id);
    expect(auditInput.metadata.applicationId).toBe(employee.applicationId);
    expect(auditInput.metadata.employeeCode).toBe(employee.employeeCode);
    expect(auditInput.metadata).not.toHaveProperty('fullName');
    expect(auditInput.metadata).not.toHaveProperty('workEmail');
    expect(auditInput.metadata).not.toHaveProperty('workPhone');
  });

  it('returns a scoped not-found error', async () => {
    repository.findById.mockResolvedValueOnce(null);
    await expect(
      service.get({
        tenantId: employee.tenantId,
        applicationId: employee.applicationId,
        employeeId: employee.id,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.findById).toHaveBeenCalledWith(
      employee.tenantId,
      employee.applicationId,
      employee.id,
    );
  });

  it('returns assignment and membership-link history in the same app scope', async () => {
    const history = { assignments: [], membershipLinks: [] };
    repository.history.mockResolvedValueOnce(history);

    await expect(
      service.history({
        tenantId: employee.tenantId,
        applicationId: employee.applicationId,
        employeeId: employee.id,
      }),
    ).resolves.toBe(history);
    expect(repository.history).toHaveBeenCalledWith(
      employee.tenantId,
      employee.applicationId,
      employee.id,
    );
  });

  it('links an existing membership with idempotency and app scope', async () => {
    await expect(
      service.linkExistingMembership({
        tenantId: employee.tenantId,
        applicationId: employee.applicationId,
        actorMembershipId: employee.createdByMembershipId,
        employeeId: employee.id,
        idempotencyKey: 'employee-link-1',
        body: {
          membershipId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
          expectedVersion: 1,
        },
      }),
    ).resolves.toBe(employee);
    expect(repository.linkExistingMembership).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: employee.tenantId,
        applicationId: employee.applicationId,
        employeeId: employee.id,
      }),
    );
    expect(idempotency.complete).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'hr.employees.employees.link_account',
      }),
      expect.any(Object),
      200,
      employee,
    );
  });

  it('creates a Keycloak account, assigns the app role, and links the employee', async () => {
    const membership = {
      membershipId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      name: 'Nguyá»…n VÄƒn A',
      email: 'a@example.test',
      status: 'active',
      roles: [],
      joinedAt: '2026-12-07T00:00:00.000Z',
    };
    tenantMembers.create.mockResolvedValue({
      member: membership,
      username: 'nguyen.a',
      temporaryPassword: 'temporary-only',
    });
    appRoles.assign.mockResolvedValue({
      applicationId: employee.applicationId,
      membershipId: membership.membershipId,
      roleCode: 'hr_manager',
      status: 'assigned',
    });

    const result = await service.provisionAccount({
      context: {
        user: {
          id: 'user-admin',
          subject: 'subject-admin',
          email: 'admin@example.test',
          displayName: 'Admin',
          status: 'active',
        },
        membership: {
          id: employee.createdByMembershipId,
          status: 'active',
          roles: ['tenant_admin'],
          tenant: {
            id: employee.tenantId,
            slug: 'demo',
            name: 'Demo',
            status: 'active',
          },
        },
      },
      applicationId: employee.applicationId,
      actorMembershipId: employee.createdByMembershipId,
      employeeId: employee.id,
      idempotencyKey: 'employee-provision-1',
      body: {
        username: 'nguyen.a',
        roleCode: 'hr_manager',
        expectedVersion: 1,
      },
    });

    expect(result).toMatchObject({
      employee,
      membership,
      appRole: { roleCode: 'hr_manager', status: 'assigned' },
      username: 'nguyen.a',
      temporaryPassword: 'temporary-only',
    });
    expect(tenantMembers.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        firstName: 'A',
        lastName: employee.fullName.replace(/\s+\S+$/, ''),
        email: 'a@example.test',
        username: 'nguyen.a',
        role: 'member',
      }),
    );
    expect(appRoles.assign).toHaveBeenCalledWith({
      tenantId: employee.tenantId,
      applicationId: employee.applicationId,
      membershipId: membership.membershipId,
      roleCode: 'hr_manager',
      assignedByMembershipId: employee.createdByMembershipId,
    });
    expect(idempotency.complete).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'hr.employees.employees.provision_account',
      }),
      expect.any(Object),
      201,
      expect.objectContaining({
        username: 'nguyen.a',
        temporaryPassword: null,
      }),
    );
  });

  it('compensates the created account when linking the employee fails', async () => {
    const membership = {
      membershipId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      name: 'Nguyá»…n VÄƒn A',
      email: 'a@example.test',
      status: 'active',
      roles: [],
      joinedAt: '2026-12-07T00:00:00.000Z',
    };
    tenantMembers.create.mockResolvedValue({
      member: membership,
      username: 'nguyen.a',
      temporaryPassword: 'temporary-only',
    });
    appRoles.assign.mockResolvedValue({
      applicationId: employee.applicationId,
      membershipId: membership.membershipId,
      roleCode: 'hr_manager',
      status: 'assigned',
    });
    repository.linkExistingMembership.mockRejectedValueOnce(
      new ConflictException({
        error: { code: 'VERSION_CONFLICT', message: 'changed' },
      }),
    );

    await expect(
      service.provisionAccount({
        context: {
          user: {
            id: 'user-admin',
            subject: 'subject-admin',
            email: 'admin@example.test',
            displayName: 'Admin',
            status: 'active',
          },
          membership: {
            id: employee.createdByMembershipId,
            status: 'active',
            roles: ['tenant_admin'],
            tenant: {
              id: employee.tenantId,
              slug: 'demo',
              name: 'Demo',
              status: 'active',
            },
          },
        },
        applicationId: employee.applicationId,
        actorMembershipId: employee.createdByMembershipId,
        employeeId: employee.id,
        idempotencyKey: 'employee-provision-2',
        body: {
          username: 'nguyen.a',
          roleCode: 'hr_manager',
          expectedVersion: 1,
        },
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(appRoles.revoke).toHaveBeenCalledWith(
      expect.objectContaining({
        membershipId: membership.membershipId,
        roleCode: 'hr_manager',
      }),
    );
    expect(tenantMembers.compensateCreatedMember).toHaveBeenCalledWith(
      expect.any(Object),
      membership.membershipId,
    );
  });

  it('does not create another account for an already-linked employee', async () => {
    repository.findById.mockResolvedValueOnce({
      ...employee,
      accountMembershipId: 'existing',
    });

    await expect(
      service.provisionAccount({
        context: {
          user: {
            id: 'user-admin',
            subject: 'subject-admin',
            email: 'admin@example.test',
            displayName: 'Admin',
            status: 'active',
          },
          membership: {
            id: employee.createdByMembershipId,
            status: 'active',
            roles: ['tenant_admin'],
            tenant: {
              id: employee.tenantId,
              slug: 'demo',
              name: 'Demo',
              status: 'active',
            },
          },
        },
        applicationId: employee.applicationId,
        actorMembershipId: employee.createdByMembershipId,
        employeeId: employee.id,
        idempotencyKey: 'employee-provision-3',
        body: {
          username: 'nguyen.a',
          roleCode: 'hr_manager',
          expectedVersion: 1,
        },
      }),
    ).rejects.toMatchObject({
      response: { error: { code: 'ALREADY_LINKED' } },
    });
    expect(tenantMembers.create).not.toHaveBeenCalled();
  });

  it('projects self and manager reads, and hides unrelated employee rows', async () => {
    const authorization = {
      requireAppAccess: jest.fn().mockResolvedValue({
        roleCodes: ['employee'],
        permissions: ['hr.employees.employees.read'],
      }),
    };
    const actorMembershipId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const ownEmployee = {
      ...employee,
      accountMembershipId: actorMembershipId,
      accountUserId: 'user-secret',
    };
    const otherEmployee = {
      ...employee,
      id: '22222222-2222-4222-8222-222222222222',
      employeeCode: 'EMP-002',
      accountMembershipId: null,
      approverMembershipId: null,
    };
    repository.findById.mockResolvedValue(ownEmployee);
    repository.list.mockResolvedValue({
      items: [ownEmployee, otherEmployee],
      nextCursor: null,
    });
    const scopedService = new EmployeesService(
      repository as unknown as EmployeesRepository,
      idempotency as unknown as IdempotencyService,
      optimisticVersion,
      authorization as never,
      undefined,
      tenantMembers as never,
      appRoles as never,
    );

    const own = await scopedService.get({
      tenantId: employee.tenantId,
      applicationId: employee.applicationId,
      employeeId: ownEmployee.id,
      actorMembershipId,
    });
    expect(own).toMatchObject({
      id: ownEmployee.id,
      employeeCode: ownEmployee.employeeCode,
      accountLinked: true,
      visibility: 'self',
    });
    expect(own).not.toHaveProperty('tenantId');
    expect(own).not.toHaveProperty('accountMembershipId');

    const list = await scopedService.list({
      tenantId: employee.tenantId,
      applicationId: employee.applicationId,
      actorMembershipId,
      query: { limit: 20 },
    });
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ visibility: 'self' });
    expect(repository.list).toHaveBeenCalledWith(
      employee.tenantId,
      employee.applicationId,
      { limit: 20 },
      actorMembershipId,
    );

    repository.findById.mockResolvedValue(otherEmployee);
    await expect(
      scopedService.get({
        tenantId: employee.tenantId,
        applicationId: employee.applicationId,
        employeeId: otherEmployee.id,
        actorMembershipId,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps full fields for HR readers with the update permission', async () => {
    const authorization = {
      requireAppAccess: jest.fn().mockResolvedValue({
        roleCodes: ['hr_manager'],
        permissions: [
          'hr.employees.employees.read',
          'hr.employees.employees.update',
        ],
      }),
    };
    const scopedService = new EmployeesService(
      repository as unknown as EmployeesRepository,
      idempotency as unknown as IdempotencyService,
      optimisticVersion,
      authorization as never,
      undefined,
      tenantMembers as never,
      appRoles as never,
    );

    await expect(
      scopedService.get({
        tenantId: employee.tenantId,
        applicationId: employee.applicationId,
        employeeId: employee.id,
        actorMembershipId: employee.createdByMembershipId,
      }),
    ).resolves.toBe(employee);
    expect(authorization.requireAppAccess).toHaveBeenCalled();
  });

  it('returns a conflict instead of creating overlapping assignment history', async () => {
    optimisticVersion.update.mockRejectedValueOnce(
      new EmployeeAssignmentConflictError(),
    );

    await expect(
      service.update({
        tenantId: employee.tenantId,
        applicationId: employee.applicationId,
        actorMembershipId: employee.createdByMembershipId,
        employeeId: employee.id,
        idempotencyKey: 'employee-update-backdated-1',
        body: {
          employeeCode: employee.employeeCode,
          fullName: employee.fullName,
          workEmail: employee.workEmail,
          workPhone: employee.workPhone,
          departmentRef: 'old-dept',
          positionRef: employee.positionRef,
          accountMembershipId: employee.accountMembershipId,
          approverMembershipId: employee.approverMembershipId,
          employmentStatus: employee.employmentStatus,
          effectiveFrom: '2026-11-01T00:00:00.000Z',
          effectiveTo: null,
          expectedVersion: 1,
        },
      }),
    ).rejects.toMatchObject({
      response: {
        error: { code: 'ASSIGNMENT_EFFECTIVE_DATE_CONFLICT' },
      },
    });
    expect(idempotency.fail).toHaveBeenCalled();
  });
});
