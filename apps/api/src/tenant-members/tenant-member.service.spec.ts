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
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  KeycloakAdminUnavailableError,
  KeycloakPasswordPolicyError,
  KeycloakUserConflictError,
} from '../auth/keycloak-admin.client';
import type { TenantContext } from '../identity/identity.types';
import {
  LastTenantAdminError,
  TenantMemberNotFoundError,
  TenantMemberStatusConflictError,
  type TenantMemberTarget,
} from './tenant-member.repository';
import { TenantMemberService } from './tenant-member.service';

const ISSUER = 'http://localhost:8080/realms/digix';
const TENANT_ID = '01f19ae4-a31e-4fa4-a807-5ceda90fad71';
const ADMIN_MEMBERSHIP = '11111111-1111-4111-8111-111111111111';
const TARGET = '22222222-2222-4222-8222-222222222222';

const context: TenantContext = {
  user: {
    id: 'u-admin',
    subject: 'sub-admin',
    email: 'admin@example.com',
    displayName: 'Admin',
    status: 'active',
  },
  membership: {
    id: ADMIN_MEMBERSHIP,
    status: 'active',
    roles: ['tenant_admin'],
    tenant: { id: TENANT_ID, slug: 'demo-a', name: 'Demo A', status: 'active' },
  },
};

function setup() {
  const keycloak = {
    createUser: jest.fn().mockResolvedValue('new-subject'),
    deleteUser: jest.fn().mockResolvedValue(undefined),
    resetTemporaryPassword: jest.fn().mockResolvedValue(undefined),
  };
  const repository = {
    list: jest.fn().mockResolvedValue([]),
    findTarget: jest.fn(),
    create: jest.fn().mockResolvedValue(TARGET),
    updateStatus: jest
      .fn()
      .mockResolvedValue({ fromStatus: 'active', changed: true }),
    recordPasswordReset: jest.fn().mockResolvedValue(undefined),
  };
  const service = new TenantMemberService(keycloak, repository, ISSUER);
  return { keycloak, repository, service };
}

const body = {
  lastName: 'Nguyễn Văn',
  firstName: 'Bình',
  email: 'binh@example.com',
  username: 'binh',
  role: 'member' as const,
};

function target(
  overrides: Partial<TenantMemberTarget> = {},
): TenantMemberTarget {
  return {
    membership_id: TARGET,
    status: 'active',
    user_id: 'u-target',
    identity_issuer: ISSUER,
    identity_subject: 'sub-target',
    is_admin: false,
    other_memberships: 0,
    ...overrides,
  };
}

function errorCode(error: unknown): string {
  return (
    (error as ConflictException).getResponse() as { error: { code: string } }
  ).error.code;
}

describe('TenantMemberService.create', () => {
  it('creates a Keycloak user with a temporary password then the membership', async () => {
    const { keycloak, repository, service } = setup();

    const result = await service.create(context, body);

    const kcInput = (
      keycloak.createUser.mock.calls as Array<[Record<string, unknown>]>
    )[0][0];
    expect(kcInput).toMatchObject({
      username: 'binh',
      email: 'binh@example.com',
      firstName: 'Nguyễn Văn',
      lastName: 'Bình',
      temporaryPassword: true,
    });
    expect(kcInput.password).toBe(result.temporaryPassword);
    expect(repository.create).toHaveBeenCalledWith({
      tenantId: TENANT_ID,
      actorMembershipId: ADMIN_MEMBERSHIP,
      identityIssuer: ISSUER,
      identitySubject: 'new-subject',
      email: 'binh@example.com',
      displayName: 'Nguyễn Văn Bình',
      role: 'member',
    });
    expect(result.member).toMatchObject({
      membershipId: TARGET,
      status: 'active',
      roles: [],
    });
    expect(result.username).toBe('binh');
  });

  it('returns the tenant_admin role for admin members', async () => {
    const { service } = setup();
    const result = await service.create(context, {
      ...body,
      role: 'tenant_admin',
    });
    expect(result.member.roles).toEqual(['tenant_admin']);
  });

  it('maps duplicate email to EMAIL_TAKEN without touching the database', async () => {
    const { keycloak, repository, service } = setup();
    keycloak.createUser.mockRejectedValue(
      new KeycloakUserConflictError('email'),
    );

    const error = await service.create(context, body).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ConflictException);
    expect(errorCode(error)).toBe('EMAIL_TAKEN');
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('maps Keycloak outages to 503', async () => {
    const { keycloak, service } = setup();
    keycloak.createUser.mockRejectedValue(
      new KeycloakAdminUnavailableError('x'),
    );
    await expect(service.create(context, body)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('deletes the Keycloak user when the database insert fails', async () => {
    const { keycloak, repository, service } = setup();
    const dbError = new Error('db down');
    repository.create.mockRejectedValue(dbError);

    await expect(service.create(context, body)).rejects.toBe(dbError);
    expect(keycloak.deleteUser).toHaveBeenCalledWith('new-subject');
  });

  it('still surfaces the original error when cleanup fails', async () => {
    const { keycloak, repository, service } = setup();
    const dbError = new Error('db down');
    repository.create.mockRejectedValue(dbError);
    keycloak.deleteUser.mockRejectedValue(new Error('kc down'));

    await expect(service.create(context, body)).rejects.toBe(dbError);
  });
});

describe('TenantMemberService.updateStatus', () => {
  it('refuses to change the caller own membership', async () => {
    const { repository, service } = setup();
    const error = await service
      .updateStatus(context, ADMIN_MEMBERSHIP, 'suspended')
      .catch((e: unknown) => e);
    expect(errorCode(error)).toBe('CANNOT_CHANGE_OWN_MEMBERSHIP');
    expect(repository.updateStatus).not.toHaveBeenCalled();
  });

  it('passes tenant and actor to the repository', async () => {
    const { repository, service } = setup();
    await expect(
      service.updateStatus(context, TARGET, 'suspended'),
    ).resolves.toEqual({
      membershipId: TARGET,
      status: 'suspended',
      changed: true,
    });
    expect(repository.updateStatus).toHaveBeenCalledWith({
      tenantId: TENANT_ID,
      membershipId: TARGET,
      actorMembershipId: ADMIN_MEMBERSHIP,
      status: 'suspended',
    });
  });

  it.each([
    [new LastTenantAdminError(), ConflictException, 'LAST_TENANT_ADMIN'],
    [
      new TenantMemberNotFoundError(),
      NotFoundException,
      'MEMBERSHIP_NOT_FOUND',
    ],
    [
      new TenantMemberStatusConflictError('removed'),
      ConflictException,
      'MEMBER_STATUS_LOCKED',
    ],
  ])('maps %p', async (repoError, type, code) => {
    const { repository, service } = setup();
    repository.updateStatus.mockRejectedValue(repoError);
    const error = await service
      .updateStatus(context, TARGET, 'removed')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(type);
    expect(errorCode(error)).toBe(code);
  });
});

describe('TenantMemberService.compensateCreatedMember', () => {
  it('removes the database membership and Keycloak user for a newly-created member', async () => {
    const { keycloak, repository, service } = setup();
    repository.findTarget.mockResolvedValue(target());

    await expect(
      service.compensateCreatedMember(context, TARGET),
    ).resolves.toBeUndefined();
    expect(repository.updateStatus).toHaveBeenCalledWith({
      tenantId: TENANT_ID,
      membershipId: TARGET,
      actorMembershipId: ADMIN_MEMBERSHIP,
      status: 'removed',
    });
    expect(keycloak.deleteUser).toHaveBeenCalledWith('sub-target');
  });

  it('does not delete an external identity or a shared membership', async () => {
    const { keycloak, repository, service } = setup();
    repository.findTarget.mockResolvedValue(
      target({
        identity_issuer: 'https://external.example',
        other_memberships: 0,
      }),
    );
    await expect(
      service.compensateCreatedMember(context, TARGET),
    ).rejects.toThrow('external identity');
    expect(keycloak.deleteUser).not.toHaveBeenCalled();

    repository.findTarget.mockResolvedValue(target({ other_memberships: 1 }));
    await expect(
      service.compensateCreatedMember(context, TARGET),
    ).rejects.toThrow('shared');
    expect(keycloak.deleteUser).not.toHaveBeenCalled();
  });
});

describe('TenantMemberService.resetPassword', () => {
  it('sets a temporary password and records an audit entry', async () => {
    const { keycloak, repository, service } = setup();
    repository.findTarget.mockResolvedValue(target());

    const result = await service.resetPassword(context, TARGET);

    expect(keycloak.resetTemporaryPassword).toHaveBeenCalledWith(
      'sub-target',
      result.temporaryPassword,
    );
    expect(repository.recordPasswordReset).toHaveBeenCalledWith({
      tenantId: TENANT_ID,
      membershipId: TARGET,
      actorMembershipId: ADMIN_MEMBERSHIP,
    });
  });

  it('refuses own account', async () => {
    const { service } = setup();
    const error = await service
      .resetPassword(context, ADMIN_MEMBERSHIP)
      .catch((e: unknown) => e);
    expect(errorCode(error)).toBe('USE_ACCOUNT_PAGE');
  });

  it('refuses accounts that belong to another tenant', async () => {
    const { keycloak, repository, service } = setup();
    repository.findTarget.mockResolvedValue(target({ other_memberships: 1 }));
    const error = await service
      .resetPassword(context, TARGET)
      .catch((e: unknown) => e);
    expect(errorCode(error)).toBe('MEMBER_SHARED_ACCOUNT');
    expect(keycloak.resetTemporaryPassword).not.toHaveBeenCalled();
  });

  it('refuses external identities', async () => {
    const { repository, service } = setup();
    repository.findTarget.mockResolvedValue(
      target({ identity_issuer: 'https://other.example/realms/x' }),
    );
    const error = await service
      .resetPassword(context, TARGET)
      .catch((e: unknown) => e);
    expect(errorCode(error)).toBe('MEMBER_EXTERNAL_IDENTITY');
  });

  it('returns 404 for missing or removed members', async () => {
    const { repository, service } = setup();
    repository.findTarget.mockResolvedValueOnce(null);
    await expect(service.resetPassword(context, TARGET)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    repository.findTarget.mockResolvedValueOnce(target({ status: 'removed' }));
    await expect(service.resetPassword(context, TARGET)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('maps a password policy rejection to 400 and skips audit', async () => {
    const { keycloak, repository, service } = setup();
    repository.findTarget.mockResolvedValue(target());
    keycloak.resetTemporaryPassword.mockRejectedValue(
      new KeycloakPasswordPolicyError(),
    );
    await expect(service.resetPassword(context, TARGET)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(repository.recordPasswordReset).not.toHaveBeenCalled();
  });
});
