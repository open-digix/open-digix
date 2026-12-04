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

import {
  TenantAdminRegistrationService,
  type TenantAdminRegistrationResult,
} from './tenant-admin-registration.service';
import { Logger } from '@nestjs/common';
import type { TenantAdminRegistrationBody } from './tenant-admin-registration.input';
import { KeycloakUserConflictError } from '../auth/keycloak-admin.client';
import { KeycloakAdminUnavailableError } from '../auth/keycloak-admin.client';
import { TenantSlugConflictError } from './tenant-admin.repository';
import { DatabaseUnavailableError } from './tenant-admin.repository';

describe('TenantAdminRegistrationService', () => {
  const input: TenantAdminRegistrationBody = {
    tenantName: 'Acme Corporation',
    tenantSlug: 'acme-corp',
    admin: {
      firstName: 'Claude',
      lastName: 'Mẫu Thử',
      email: 'admin@example.com',
      username: 'admin',
      password: 'correct-horse-battery',
    },
  };
  const created: TenantAdminRegistrationResult = {
    keycloakSubject: 'keycloak-subject',
    tenantId: '11111111-1111-4111-8111-111111111111',
    tenantSlug: 'acme-corp',
    username: 'admin',
    identityUserId: '22222222-2222-4222-8222-222222222222',
    membershipId: '33333333-3333-4333-8333-333333333333',
    roleId: '44444444-4444-4444-8444-444444444444',
  };

  let createUser: jest.Mock;
  let deleteUser: jest.Mock;
  let createTenantAdmin: jest.Mock;
  let service: TenantAdminRegistrationService;

  beforeEach(() => {
    createUser = jest.fn();
    deleteUser = jest.fn();
    createTenantAdmin = jest.fn();
    service = new TenantAdminRegistrationService(
      { createUser, deleteUser },
      { createTenantAdmin },
      'http://localhost:8080/realms/digix',
    );
  });

  it('creates the Keycloak user and then persists the tenant admin', async () => {
    createUser.mockResolvedValue('keycloak-subject');
    createTenantAdmin.mockResolvedValue({
      tenantId: created.tenantId,
      identityUserId: created.identityUserId,
      membershipId: created.membershipId,
      roleId: created.roleId,
    });

    await expect(service.register(input)).resolves.toEqual(created);

    expect(createUser).toHaveBeenCalledWith({
      username: input.admin.username,
      email: input.admin.email,
      firstName: 'Mẫu Thử',
      lastName: 'Claude',
      password: input.admin.password,
    });
    expect(createTenantAdmin).toHaveBeenCalledWith({
      tenantSlug: input.tenantSlug,
      tenantName: input.tenantName,
      identityIssuer: 'http://localhost:8080/realms/digix',
      identitySubject: 'keycloak-subject',
      email: input.admin.email,
      displayName: 'Mẫu Thử Claude',
    });
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('deletes the Keycloak user when PostgreSQL persistence fails', async () => {
    const databaseError = new Error('duplicate tenant slug');
    createUser.mockResolvedValue('keycloak-subject');
    createTenantAdmin.mockRejectedValue(databaseError);
    deleteUser.mockResolvedValue(undefined);

    await expect(service.register(input)).rejects.toBe(databaseError);
    expect(deleteUser).toHaveBeenCalledWith('keycloak-subject');
  });

  it('does not touch PostgreSQL when Keycloak user creation fails', async () => {
    createUser.mockRejectedValue(new Error('Keycloak unavailable'));

    await expect(service.register(input)).rejects.toThrow(
      'Keycloak unavailable',
    );
    expect(createTenantAdmin).not.toHaveBeenCalled();
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('maps a duplicate Keycloak username to the public API error contract', async () => {
    createUser.mockRejectedValue(new KeycloakUserConflictError('username'));

    await expect(service.register(input)).rejects.toMatchObject({
      response: {
        error: {
          code: 'USERNAME_TAKEN',
          message: 'Username is already taken.',
        },
      },
    });
    expect(createTenantAdmin).not.toHaveBeenCalled();
  });

  it('maps Keycloak unavailability to the public API error contract', async () => {
    createUser.mockRejectedValue(
      new KeycloakAdminUnavailableError('Keycloak unavailable'),
    );

    await expect(service.register(input)).rejects.toMatchObject({
      response: {
        error: {
          code: 'UNAVAILABLE',
          message: 'Registration service is temporarily unavailable.',
        },
      },
    });
    expect(createTenantAdmin).not.toHaveBeenCalled();
  });

  it('reports a cleanup failure instead of hiding the orphaned account', async () => {
    createUser.mockResolvedValue('keycloak-subject');
    createTenantAdmin.mockRejectedValue(new Error('database unavailable'));
    deleteUser.mockRejectedValue(new Error('Keycloak delete unavailable'));
    const loggerError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    try {
      await expect(service.register(input)).rejects.toMatchObject({
        response: {
          error: {
            code: 'UNAVAILABLE',
            message: 'Registration service is temporarily unavailable.',
          },
        },
      });
      expect(loggerError).toHaveBeenCalledWith(
        expect.stringContaining(
          'tenant_admin_registration.reconciliation_required',
        ),
      );
      expect(loggerError.mock.calls[0]?.[0]).not.toContain(
        input.admin.password,
      );
    } finally {
      loggerError.mockRestore();
    }
  });

  it('maps a duplicate tenant slug to the public API error contract', async () => {
    createUser.mockResolvedValue('keycloak-subject');
    createTenantAdmin.mockRejectedValue(
      new TenantSlugConflictError('acme-corp'),
    );
    deleteUser.mockResolvedValue(undefined);

    await expect(service.register(input)).rejects.toMatchObject({
      response: {
        error: {
          code: 'TENANT_SLUG_TAKEN',
          message: 'Tenant slug is already taken.',
        },
      },
    });
  });

  it('maps PostgreSQL unavailability to the public API error contract', async () => {
    createUser.mockResolvedValue('keycloak-subject');
    createTenantAdmin.mockRejectedValue(new DatabaseUnavailableError());
    deleteUser.mockResolvedValue(undefined);

    await expect(service.register(input)).rejects.toMatchObject({
      response: {
        error: {
          code: 'UNAVAILABLE',
          message: 'Registration service is temporarily unavailable.',
        },
      },
    });
  });
});
