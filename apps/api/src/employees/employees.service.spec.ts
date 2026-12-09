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
    findByCode: jest.Mock;
    history: jest.Mock;
    updateIfVersionMatches: jest.Mock;
    softDeleteIfVersionMatches: jest.Mock;
    restoreIfDeleted: jest.Mock;
    currentVersion: jest.Mock;
    linkExistingMembership: jest.Mock;
  };
  let idempotency: { claim: jest.Mock; complete: jest.Mock; fail: jest.Mock };
  let optimisticVersion: { update: jest.Mock };
  let audit: { record: jest.Mock };
  let tenantMembers: { create: jest.Mock; compensateCreatedMember: jest.Mock };
  let appRoles: { assign: jest.Mock; revoke: jest.Mock; listRoles: jest.Mock };

  beforeEach(() => {
    repository = {
      getPublishedFeatureStatus: jest.fn().mockResolvedValue('enabled'),
      create: jest.fn().mockResolvedValue(employee),
      list: jest
        .fn()
        .mockResolvedValue({ items: [employee], nextCursor: null }),
      findById: jest.fn().mockResolvedValue(employee),
      findByCode: jest.fn().mockResolvedValue(employee),
      history: jest
        .fn()
        .mockResolvedValue({ assignments: [], membershipLinks: [] }),
      updateIfVersionMatches: jest.fn().mockResolvedValue(employee),
      softDeleteIfVersionMatches: jest.fn().mockResolvedValue(employee),
      restoreIfDeleted: jest.fn().mockResolvedValue(employee),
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
      listRoles: jest.fn().mockResolvedValue([{ code: 'hr_manager' }]),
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

  it('looks up an employee code only after checking update permission', async () => {
    const requirePermission = jest.fn().mockResolvedValue(undefined);
    const authorizedService = new EmployeesService(
      repository as unknown as EmployeesRepository,
      idempotency as unknown as IdempotencyService,
      optimisticVersion,
      { requirePermission } as never,
    );
    const input = {
      tenantId: employee.tenantId,
      applicationId: employee.applicationId,
      employeeCode: employee.employeeCode,
      actorMembershipId: employee.createdByMembershipId,
    };
    await expect(authorizedService.getByCode(input)).resolves.toBe(employee);
    expect(requirePermission).toHaveBeenCalledWith(
      {
        tenantId: input.tenantId,
        applicationId: input.applicationId,
        membershipId: input.actorMembershipId,
      },
      'hr.employees.employees.update',
    );
    expect(repository.findByCode).toHaveBeenCalledWith(
      input.tenantId,
      input.applicationId,
      input.employeeCode,
    );

    repository.findByCode.mockClear();
    requirePermission.mockRejectedValueOnce(new Error('permission denied'));
    await expect(authorizedService.getByCode(input)).rejects.toThrow(
      'permission denied',
    );
    expect(repository.findByCode).not.toHaveBeenCalled();
    requirePermission.mockResolvedValue(undefined);
    repository.findByCode.mockResolvedValueOnce(null);
    await expect(authorizedService.getByCode(input)).rejects.toBeInstanceOf(
      NotFoundException,
    );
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

  it('normalizes duplicate employee code and marks the idempotency claim failed', async () => {
    repository.create.mockRejectedValueOnce({
      code: '23505',
      constraint: 'employee_records_tenant_app_code_unique',
    });
    await expect(
      service.create({
        tenantId: employee.tenantId,
        applicationId: employee.applicationId,
        actorMembershipId: employee.createdByMembershipId,
        idempotencyKey: 'duplicate-code',
        body: {
          employeeCode: employee.employeeCode,
          fullName: employee.fullName,
          workEmail: null,
          workPhone: null,
          departmentRef: null,
          positionRef: null,
          approverMembershipId: null,
          employmentStatus: 'active',
          effectiveFrom: '2026-12-01T00:00:00.000Z',
          effectiveTo: null,
        },
      }),
    ).rejects.toMatchObject({
      response: {
        error: {
          code: 'EMPLOYEE_CODE_TAKEN',
          message: 'Mã nhân viên đã tồn tại trong ứng dụng này.',
        },
      },
    });
    expect(idempotency.fail).toHaveBeenCalledTimes(1);
    const failure = idempotency.fail.mock.calls[0] as unknown[];
    expect(failure[2]).toBe(409);
    expect(failure[3]).toMatchObject({
      error: { code: 'EMPLOYEE_CODE_TAKEN' },
    });
  });

  it('creates the same employee code in two different application scopes', async () => {
    const otherApplicationId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    repository.create.mockResolvedValueOnce(employee).mockResolvedValueOnce({
      ...employee,
      applicationId: otherApplicationId,
    });
    const body = {
      employeeCode: employee.employeeCode,
      fullName: employee.fullName,
      workEmail: null,
      workPhone: null,
      departmentRef: null,
      positionRef: null,
      approverMembershipId: null,
      employmentStatus: 'active' as const,
      effectiveFrom: employee.effectiveFrom.toISOString(),
      effectiveTo: null,
    };
    const common = {
      tenantId: employee.tenantId,
      actorMembershipId: employee.createdByMembershipId,
      body,
      idempotencyKey: 'same-code',
    };
    await expect(
      service.create({ ...common, applicationId: employee.applicationId }),
    ).resolves.toMatchObject({ applicationId: employee.applicationId });
    await expect(
      service.create({ ...common, applicationId: otherApplicationId }),
    ).resolves.toMatchObject({ applicationId: otherApplicationId });
    expect(idempotency.claim).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ applicationId: employee.applicationId }),
      expect.any(Object),
    );
    expect(idempotency.claim).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ applicationId: otherApplicationId }),
      expect.any(Object),
    );
    expect(repository.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ applicationId: employee.applicationId }),
    );
    expect(repository.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ applicationId: otherApplicationId }),
    );
  });

  it('normalizes one duplicate from two concurrent creates and finalizes both claims', async () => {
    let inserted = false;
    repository.create.mockImplementation(async () => {
      await Promise.resolve();
      if (inserted)
        throw Object.assign(new Error('duplicate code'), {
          code: '23505',
          constraint: 'employee_records_tenant_app_code_unique',
        });
      inserted = true;
      return employee;
    });
    const body = {
      employeeCode: employee.employeeCode,
      fullName: employee.fullName,
      workEmail: null,
      workPhone: null,
      departmentRef: null,
      positionRef: null,
      approverMembershipId: null,
      employmentStatus: 'active' as const,
      effectiveFrom: employee.effectiveFrom.toISOString(),
      effectiveTo: null,
    };
    const common = {
      tenantId: employee.tenantId,
      applicationId: employee.applicationId,
      actorMembershipId: employee.createdByMembershipId,
      body,
    };
    const results = await Promise.allSettled([
      service.create({ ...common, idempotencyKey: 'concurrent-1' }),
      service.create({ ...common, idempotencyKey: 'concurrent-2' }),
    ]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      results.filter((result) => result.status === 'rejected'),
    ).toHaveLength(1);
    expect(
      results.find((result) => result.status === 'rejected'),
    ).toMatchObject({
      reason: { response: { error: { code: 'EMPLOYEE_CODE_TAKEN' } } },
    });
    expect(idempotency.complete).toHaveBeenCalledTimes(1);
    expect(idempotency.fail).toHaveBeenCalledTimes(1);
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

  it('soft-deletes with optimistic locking, idempotency and scoped audit', async () => {
    const input = {
      tenantId: employee.tenantId,
      applicationId: employee.applicationId,
      actorMembershipId: employee.createdByMembershipId,
      employeeId: employee.id,
      idempotencyKey: 'employee-delete-1',
      body: { reason: 'Đã nghỉ việc', expectedVersion: 1 },
    };
    await expect(service.softDelete(input)).resolves.toBe(employee);
    expect(optimisticVersion.update).toHaveBeenCalledWith(
      expect.objectContaining({ expectedVersion: 1 }),
    );
    const updateCalls: unknown = optimisticVersion.update.mock.calls;
    const update = (
      updateCalls as Array<
        [
          {
            updateIfVersionMatches: (
              version: number,
            ) => Promise<EmployeeRecord | null>;
          },
        ]
      >
    )[0][0];
    await update.updateIfVersionMatches(1);
    expect(repository.softDeleteIfVersionMatches).toHaveBeenCalledWith({
      tenantId: employee.tenantId,
      applicationId: employee.applicationId,
      employeeId: employee.id,
      expectedVersion: 1,
      deletedByMembershipId: employee.createdByMembershipId,
    });
    expect(idempotency.complete).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'hr.employees.employees.delete' }),
      expect.objectContaining({ reason: 'Đã nghỉ việc' }),
      200,
      employee,
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'employee.deleted',
        resourceId: employee.id,
        metadata: expect.objectContaining({
          reason: 'Đã nghỉ việc',
        }) as unknown,
      }),
    );
    idempotency.claim.mockResolvedValueOnce({
      kind: 'replay',
      status: 'completed',
      responseStatus: 200,
      responseBody: employee,
    });
    await expect(service.softDelete(input)).resolves.toBe(employee);
    expect(optimisticVersion.update).toHaveBeenCalledTimes(1);
  });

  it('restores a deleted employee through the scoped repository and audits it', async () => {
    await expect(
      service.restore({
        tenantId: employee.tenantId,
        applicationId: employee.applicationId,
        actorMembershipId: employee.createdByMembershipId,
        employeeId: employee.id,
        idempotencyKey: 'employee-restore-1',
      }),
    ).resolves.toBe(employee);
    expect(repository.restoreIfDeleted).toHaveBeenCalledWith({
      tenantId: employee.tenantId,
      applicationId: employee.applicationId,
      employeeId: employee.id,
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'employee.restored',
        resourceId: employee.id,
      }),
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

  it('rejects unknown app roles before creating a Keycloak account', async () => {
    appRoles.listRoles.mockResolvedValueOnce([]);
    await expect(
      service.provisionAccount({
        context: {
          user: {
            id: 'admin',
            subject: 'admin',
            email: null,
            displayName: null,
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
        idempotencyKey: 'invalid-role',
        body: {
          username: 'employee.a',
          roleCode: 'unknown',
          expectedVersion: 1,
        },
      }),
    ).rejects.toMatchObject({
      response: { error: { code: 'APP_ROLE_NOT_FOUND' } },
    });
    expect(tenantMembers.create).not.toHaveBeenCalled();
    expect(idempotency.fail).toHaveBeenCalled();
  });

  it('rejects role assignment by a non-admin actor before creating an account', async () => {
    await expect(
      service.provisionAccount({
        context: {
          user: {
            id: 'user',
            subject: 'user',
            email: null,
            displayName: null,
            status: 'active',
          },
          membership: {
            id: employee.createdByMembershipId,
            status: 'active',
            roles: ['member'],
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
        idempotencyKey: 'role-forbidden',
        body: {
          username: 'employee.a',
          roleCode: 'hr_manager',
          expectedVersion: 1,
        },
      }),
    ).rejects.toMatchObject({ response: { error: { code: 'FORBIDDEN' } } });
    expect(tenantMembers.create).not.toHaveBeenCalled();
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
