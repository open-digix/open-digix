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

import { BadRequestException } from '@nestjs/common';
import type { TenantContext } from './identity.types';
import { AppRoleController } from './app-role.controller';
import { AppRoleManagementService } from './app-role-management.service';

describe('AppRoleController', () => {
  const tenantId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const applicationId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const membershipId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const context: TenantContext = {
    user: {
      id: '11111111-1111-4111-8111-111111111111',
      subject: 'keycloak-subject',
      email: 'admin@example.test',
      displayName: 'Tenant Admin',
      status: 'active',
    },
    membership: {
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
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

  let roles: {
    assign: jest.Mock;
    revoke: jest.Mock;
    listRoles: jest.Mock;
  };
  let controller: AppRoleController;

  beforeEach(() => {
    roles = {
      listRoles: jest.fn().mockResolvedValue([
        {
          id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
          code: 'buyer',
          name: 'Người mua',
          is_system: false,
        },
      ]),
      assign: jest.fn().mockResolvedValue({
        applicationId,
        membershipId,
        roleCode: 'designer',
        status: 'assigned',
      }),
      revoke: jest.fn().mockResolvedValue({
        applicationId,
        membershipId,
        roleCode: 'designer',
        status: 'revoked',
      }),
    };
    controller = new AppRoleController(
      roles as unknown as AppRoleManagementService,
    );
  });

  it('returns role ids so the web can choose AI source reader roles', async () => {
    await expect(controller.listRoles(applicationId, context)).resolves.toEqual(
      {
        roles: [
          {
            id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
            code: 'buyer',
            name: 'Người mua',
            isSystem: false,
          },
        ],
      },
    );
    expect(roles.listRoles).toHaveBeenCalledWith(tenantId, applicationId);
  });

  it('uses the selected tenant context when assigning a role', async () => {
    await expect(
      controller.assign(
        applicationId.toUpperCase(),
        membershipId.toUpperCase(),
        { roleCode: ' DESIGNER ' },
        context,
      ),
    ).resolves.toEqual({
      appId: applicationId,
      membershipId,
      roleCode: 'designer',
      status: 'assigned',
    });

    expect(roles.assign).toHaveBeenCalledWith({
      tenantId,
      applicationId,
      membershipId,
      roleCode: 'designer',
      assignedByMembershipId: context.membership.id,
    });
  });

  it('uses the selected tenant context when revoking a role', async () => {
    await expect(
      controller.revoke(
        applicationId,
        membershipId,
        { roleCode: 'designer' },
        context,
      ),
    ).resolves.toMatchObject({
      appId: applicationId,
      membershipId,
      roleCode: 'designer',
      status: 'revoked',
    });

    expect(roles.revoke).toHaveBeenCalledWith({
      tenantId,
      applicationId,
      membershipId,
      roleCode: 'designer',
      assignedByMembershipId: context.membership.id,
    });
  });

  it('rejects client-supplied tenant and app fields in the body', async () => {
    await expect(
      controller.assign(
        applicationId,
        membershipId,
        {
          tenantId,
          appId: applicationId,
          roleCode: 'designer',
        },
        context,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(roles.assign).not.toHaveBeenCalled();
  });
});
