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
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  KeycloakAdminUnavailableError,
  KeycloakPasswordPolicyError,
  KeycloakUserConflictError,
  type KeycloakAdminClient,
} from '../auth/keycloak-admin.client';
import type { TenantContext } from '../identity/identity.types';
import type {
  CreateTenantMemberBody,
  TenantMemberTargetStatus,
} from './tenant-member.input';
import {
  LastTenantAdminError,
  TenantMemberNotFoundError,
  TenantMemberStatusConflictError,
  type TenantMemberRepository,
  type TenantMemberRow,
} from './tenant-member.repository';
import { generateTemporaryPassword } from './temporary-password';

export const TENANT_MEMBER_KEYCLOAK = Symbol('TENANT_MEMBER_KEYCLOAK');
export const TENANT_MEMBER_REPOSITORY = Symbol('TENANT_MEMBER_REPOSITORY');
export const TENANT_MEMBER_IDENTITY_ISSUER = Symbol(
  'TENANT_MEMBER_IDENTITY_ISSUER',
);

type KeycloakMemberAdmin = Pick<
  KeycloakAdminClient,
  'createUser' | 'deleteUser' | 'resetTemporaryPassword'
>;
type MemberPersistence = Pick<
  TenantMemberRepository,
  'list' | 'findTarget' | 'create' | 'updateStatus' | 'recordPasswordReset'
>;

export interface TenantMemberView {
  readonly membershipId: string;
  readonly name: string | null;
  readonly email: string | null;
  readonly status: string;
  readonly roles: string[];
  readonly joinedAt: string;
}

export interface CreatedTenantMember {
  readonly member: TenantMemberView;
  readonly username: string;
  /** Chỉ trả một lần; không lưu, không log. */
  readonly temporaryPassword: string;
}

@Injectable()
export class TenantMemberService {
  private readonly logger = new Logger(TenantMemberService.name);

  constructor(
    @Inject(TENANT_MEMBER_KEYCLOAK)
    private readonly keycloak: KeycloakMemberAdmin,
    @Inject(TENANT_MEMBER_REPOSITORY)
    private readonly repository: MemberPersistence,
    @Inject(TENANT_MEMBER_IDENTITY_ISSUER)
    private readonly identityIssuer: string,
  ) {}

  async list(context: TenantContext): Promise<TenantMemberView[]> {
    const rows = await this.repository.list(context.membership.tenant.id);
    return rows.map(toView);
  }

  async create(
    context: TenantContext,
    input: CreateTenantMemberBody,
  ): Promise<CreatedTenantMember> {
    const temporaryPassword = generateTemporaryPassword();
    let subject: string;
    try {
      subject = await this.keycloak.createUser({
        username: input.username,
        email: input.email,
        // Giữ quy ước của luồng đăng ký: firstName Keycloak = Họ, lastName = Tên.
        firstName: input.lastName,
        lastName: input.firstName,
        password: temporaryPassword,
        temporaryPassword: true,
      });
    } catch (error) {
      throw mapKeycloakError(error);
    }

    const displayName = `${input.lastName} ${input.firstName}`;
    let membershipId: string;
    try {
      membershipId = await this.repository.create({
        tenantId: context.membership.tenant.id,
        actorMembershipId: context.membership.id,
        identityIssuer: this.identityIssuer,
        identitySubject: subject,
        email: input.email,
        displayName,
        role: input.role,
      });
    } catch (error) {
      await this.cleanupKeycloakUser(subject, context.membership.tenant.id);
      throw error;
    }

    return {
      member: {
        membershipId,
        name: displayName,
        email: input.email,
        status: 'active',
        roles: input.role === 'tenant_admin' ? ['tenant_admin'] : [],
        joinedAt: new Date().toISOString(),
      },
      username: input.username,
      temporaryPassword,
    };
  }

  async updateStatus(
    context: TenantContext,
    membershipId: string,
    status: TenantMemberTargetStatus,
  ): Promise<{ membershipId: string; status: string; changed: boolean }> {
    if (membershipId === context.membership.id) {
      throw conflict(
        'CANNOT_CHANGE_OWN_MEMBERSHIP',
        'Administrators cannot change their own membership status.',
      );
    }
    try {
      const result = await this.repository.updateStatus({
        tenantId: context.membership.tenant.id,
        membershipId,
        actorMembershipId: context.membership.id,
        status,
      });
      return { membershipId, status, changed: result.changed };
    } catch (error) {
      throw mapRepositoryError(error);
    }
  }

  async resetPassword(
    context: TenantContext,
    membershipId: string,
  ): Promise<{ membershipId: string; temporaryPassword: string }> {
    if (membershipId === context.membership.id) {
      throw conflict(
        'USE_ACCOUNT_PAGE',
        'Change your own password from the account page.',
      );
    }
    const target = await this.repository.findTarget(
      context.membership.tenant.id,
      membershipId,
    );
    if (!target || target.status === 'removed') {
      throw notFound();
    }
    if (target.identity_issuer !== this.identityIssuer) {
      throw conflict(
        'MEMBER_EXTERNAL_IDENTITY',
        'This member signs in with an external identity provider.',
      );
    }
    // Không cho quản trị doanh nghiệp này đổi mật khẩu của tài khoản đang
    // thuộc doanh nghiệp khác (tránh chiếm tài khoản chéo doanh nghiệp).
    if (target.other_memberships > 0) {
      throw conflict(
        'MEMBER_SHARED_ACCOUNT',
        'This account also belongs to another tenant; the user must reset it.',
      );
    }

    const temporaryPassword = generateTemporaryPassword();
    try {
      await this.keycloak.resetTemporaryPassword(
        target.identity_subject,
        temporaryPassword,
      );
    } catch (error) {
      throw mapKeycloakError(error);
    }
    await this.repository.recordPasswordReset({
      tenantId: context.membership.tenant.id,
      membershipId,
      actorMembershipId: context.membership.id,
    });
    return { membershipId, temporaryPassword };
  }

  /**
   * Compensates a membership created by a multi-step workflow. This is only
   * for a just-created account: it must not be shared with normal admin
   * removal because it also removes the Keycloak identity.
   */
  async compensateCreatedMember(
    context: TenantContext,
    membershipId: string,
  ): Promise<void> {
    const target = await this.repository.findTarget(
      context.membership.tenant.id,
      membershipId,
    );
    if (!target || target.status === 'removed') return;
    if (target.identity_issuer !== this.identityIssuer) {
      throw new Error('Created membership uses an external identity provider.');
    }
    if (target.other_memberships > 0) {
      throw new Error('Created membership is shared by another tenant.');
    }

    await this.repository.updateStatus({
      tenantId: context.membership.tenant.id,
      membershipId,
      actorMembershipId: context.membership.id,
      status: 'removed',
    });
    try {
      await this.keycloak.deleteUser(target.identity_subject);
    } catch (error) {
      this.logger.error(
        JSON.stringify({
          event: 'tenant_member.compensation.reconciliation_required',
          tenantId: context.membership.tenant.id,
          membershipId,
          keycloakSubject: target.identity_subject,
          cleanupError: error instanceof Error ? error.name : 'unknown',
        }),
      );
      throw error;
    }
  }

  private async cleanupKeycloakUser(
    subject: string,
    tenantId: string,
  ): Promise<void> {
    try {
      await this.keycloak.deleteUser(subject);
    } catch (cleanupError) {
      this.logger.error(
        JSON.stringify({
          event: 'tenant_member.create.reconciliation_required',
          keycloakSubject: subject,
          tenantId,
          cleanupError:
            cleanupError instanceof Error ? cleanupError.name : 'unknown',
        }),
      );
    }
  }
}

function toView(row: TenantMemberRow): TenantMemberView {
  return {
    membershipId: row.membership_id,
    name: row.display_name,
    email: row.email,
    status: row.status,
    roles: row.roles ?? [],
    joinedAt:
      row.joined_at instanceof Date
        ? row.joined_at.toISOString()
        : String(row.joined_at),
  };
}

function mapKeycloakError(error: unknown): unknown {
  if (error instanceof KeycloakUserConflictError) {
    return conflict(
      `${error.field.toUpperCase()}_TAKEN`,
      `${error.field === 'email' ? 'Email' : 'Username'} is already taken.`,
    );
  }
  if (error instanceof KeycloakPasswordPolicyError) {
    return new BadRequestException({
      error: {
        code: 'PASSWORD_POLICY_REJECTED',
        message: 'The identity provider rejected the generated password.',
      },
    });
  }
  if (error instanceof KeycloakAdminUnavailableError) {
    return new ServiceUnavailableException({
      error: {
        code: 'UNAVAILABLE',
        message: 'Account service is temporarily unavailable.',
      },
    });
  }
  return error;
}

function mapRepositoryError(error: unknown): unknown {
  if (error instanceof TenantMemberNotFoundError) return notFound();
  if (error instanceof LastTenantAdminError) {
    return conflict(
      'LAST_TENANT_ADMIN',
      'The tenant must keep at least one active administrator.',
    );
  }
  if (error instanceof TenantMemberStatusConflictError) {
    return conflict(
      'MEMBER_STATUS_LOCKED',
      `A ${error.currentStatus} membership cannot be changed here.`,
    );
  }
  return error;
}

function conflict(code: string, message: string): ConflictException {
  return new ConflictException({ error: { code, message } });
}

function notFound(): NotFoundException {
  return new NotFoundException({
    error: {
      code: 'MEMBERSHIP_NOT_FOUND',
      message: 'Tenant membership was not found.',
    },
  });
}
