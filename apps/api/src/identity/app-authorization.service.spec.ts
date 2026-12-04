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

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AppAuthorizationService } from './app-authorization.service';

describe('AppAuthorizationService', () => {
  const input = {
    tenantId: 'tenant-a',
    applicationId: 'app-a',
    membershipId: 'membership-a',
  };

  let findApplication: jest.Mock;
  let findMembershipAccess: jest.Mock;
  let service: AppAuthorizationService;

  beforeEach(() => {
    findApplication = jest.fn().mockResolvedValue({
      id: input.applicationId,
      status: 'draft',
    });
    findMembershipAccess = jest.fn().mockResolvedValue({
      roleCodes: ['designer'],
      permissions: ['app.draft.read'],
    });

    service = new AppAuthorizationService({
      findApplication,
      findMembershipAccess,
    });
  });

  it('returns an app-scoped authorization result for an assigned role', async () => {
    await expect(service.requireAppAccess(input)).resolves.toEqual({
      tenantId: input.tenantId,
      applicationId: input.applicationId,
      membershipId: input.membershipId,
      applicationStatus: 'draft',
      roleCodes: ['designer'],
      permissions: ['app.draft.read'],
    });
    expect(findApplication).toHaveBeenCalledWith(
      input.tenantId,
      input.applicationId,
    );
    expect(findMembershipAccess).toHaveBeenCalledWith(
      input.tenantId,
      input.applicationId,
      input.membershipId,
    );
  });

  it('hides an application outside the selected tenant', async () => {
    findApplication.mockResolvedValue(null);

    await expect(service.requireAppAccess(input)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(findMembershipAccess).not.toHaveBeenCalled();
  });

  it('does not reuse a role from another application', async () => {
    findMembershipAccess.mockImplementation(
      (_tenantId: string, applicationId: string) =>
        Promise.resolve(
          applicationId === 'app-a'
            ? { roleCodes: ['designer'], permissions: ['app.draft.read'] }
            : { roleCodes: [], permissions: [] },
        ),
    );

    await expect(
      service.requireAppAccess({
        ...input,
        applicationId: 'app-a',
      }),
    ).resolves.toMatchObject({ applicationId: 'app-a' });

    await expect(
      service.requireAppAccess({
        ...input,
        applicationId: 'app-b',
      }),
    ).rejects.toMatchObject({
      response: {
        error: {
          code: 'APP_ROLE_REQUIRED',
        },
      },
    });
  });

  it('hides retired applications', async () => {
    findApplication.mockResolvedValue({
      id: input.applicationId,
      status: 'retired',
    });

    await expect(service.requireAppAccess(input)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects a membership without an app role', async () => {
    findMembershipAccess.mockResolvedValue({
      roleCodes: [],
      permissions: [],
    });

    await expect(service.requireAppAccess(input)).rejects.toMatchObject({
      response: {
        error: {
          code: 'APP_ROLE_REQUIRED',
        },
      },
    });
  });

  it('checks a permission after checking app membership', async () => {
    await expect(
      service.requirePermission(input, 'app.draft.read'),
    ).resolves.toMatchObject({
      applicationId: input.applicationId,
      roleCodes: ['designer'],
    });

    await expect(
      service.requirePermission(input, 'app.publish'),
    ).rejects.toMatchObject({
      response: {
        error: {
          code: 'APP_PERMISSION_REQUIRED',
        },
      },
    });
  });

  it('does not treat a tenant role as an app permission', async () => {
    findMembershipAccess.mockResolvedValue({
      roleCodes: [],
      permissions: [],
    });

    await expect(
      service.requirePermission(input, 'app.draft.read'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('observes a revoked role on the next authorization check', async () => {
    findMembershipAccess
      .mockResolvedValueOnce({
        roleCodes: ['designer'],
        permissions: ['app.draft.read'],
      })
      .mockResolvedValueOnce({ roleCodes: [], permissions: [] });

    await expect(service.requireAppAccess(input)).resolves.toMatchObject({
      roleCodes: ['designer'],
    });

    await expect(service.requireAppAccess(input)).rejects.toMatchObject({
      response: {
        error: {
          code: 'APP_ROLE_REQUIRED',
        },
      },
    });
    expect(findMembershipAccess).toHaveBeenCalledTimes(2);
  });
});
