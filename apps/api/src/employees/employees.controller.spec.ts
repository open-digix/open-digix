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

import type { TenantContext } from '../identity/identity.types';
import { BadRequestException } from '@nestjs/common';
import { EmployeesController } from './employees.controller';
import { EmployeesService } from './employees.service';

describe('EmployeesController.provisionAccount', () => {
  const tenantId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const applicationId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const employeeId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const actorMembershipId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const context: TenantContext = {
    user: {
      id: '11111111-1111-4111-8111-111111111111',
      subject: 'keycloak-subject',
      email: 'admin@example.test',
      displayName: 'Tenant Admin',
      status: 'active',
    },
    membership: {
      id: actorMembershipId,
      status: 'active',
      tenant: {
        id: tenantId,
        slug: 'tenant-alpha',
        name: 'Tenant Alpha',
        status: 'active',
      },
      roles: ['tenant_admin'],
    },
  };

  it('parses a scoped delete request and requires an idempotency key', async () => {
    const softDelete = jest.fn();
    const controller = new EmployeesController({
      softDelete,
    } as unknown as EmployeesService);
    await controller.delete(
      applicationId.toUpperCase(),
      employeeId.toUpperCase(),
      'delete-1',
      { reason: '  Đã nghỉ việc  ', expectedVersion: 2 },
      context,
    );
    expect(softDelete).toHaveBeenCalledWith({
      tenantId,
      applicationId,
      actorMembershipId,
      employeeId,
      idempotencyKey: 'delete-1',
      body: { reason: 'Đã nghỉ việc', expectedVersion: 2 },
    });
    expect(() =>
      controller.delete(
        applicationId,
        employeeId,
        undefined,
        { reason: 'Đã nghỉ việc', expectedVersion: 2 },
        context,
      ),
    ).toThrow();
  });

  it('passes only server-scoped identifiers and parsed provisioning input to the service', async () => {
    const provisionAccount = jest.fn().mockResolvedValue({
      employee: { id: employeeId },
      username: 'employee.a',
      temporaryPassword: 'one-time-password',
    });
    const controller = new EmployeesController({
      provisionAccount,
    } as unknown as EmployeesService);

    await expect(
      controller.provisionAccount(
        applicationId.toUpperCase(),
        employeeId.toUpperCase(),
        'provision-1',
        {
          username: ' Employee.A ',
          roleCode: ' HR_EMPLOYEE ',
          email: 'EMPLOYEE.A@EXAMPLE.TEST',
          expectedVersion: 2,
        },
        context,
      ),
    ).resolves.toEqual({
      employee: { id: employeeId },
      username: 'employee.a',
      temporaryPassword: 'one-time-password',
    });

    expect(provisionAccount).toHaveBeenCalledWith({
      context,
      applicationId,
      actorMembershipId,
      employeeId,
      idempotencyKey: 'provision-1',
      body: {
        username: 'employee.a',
        roleCode: 'hr_employee',
        email: 'employee.a@example.test',
        expectedVersion: 2,
      },
    });
  });

  it('rejects password input before the orchestration service is called', () => {
    const provisionAccount = jest.fn();
    const controller = new EmployeesController({
      provisionAccount,
    } as unknown as EmployeesService);

    try {
      void controller.provisionAccount(
        applicationId,
        employeeId,
        'provision-2',
        {
          username: 'employee.a',
          roleCode: 'employee',
          expectedVersion: 1,
          password: 'must-not-be-accepted',
        },
        context,
      );
      throw new Error('Expected invalid provisioning input to be rejected.');
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        error: { code: 'INVALID_EMPLOYEE_INPUT' },
      });
    }
    expect(provisionAccount).not.toHaveBeenCalled();
  });
});
