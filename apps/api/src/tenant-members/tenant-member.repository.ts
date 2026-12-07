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

import { Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import { DATABASE_POOL } from '../database/database.module';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  AuditResult,
} from '../audit/constants/audit-policy.constants';
import type { MembershipStatus } from '../identity/identity.types';
import type { TenantMemberRole } from './tenant-member.input';

export interface TenantMemberRow extends QueryResultRow {
  membership_id: string;
  status: MembershipStatus;
  joined_at: Date | string;
  display_name: string | null;
  email: string | null;
  roles: string[];
}

export interface TenantMemberTarget extends QueryResultRow {
  membership_id: string;
  status: MembershipStatus;
  user_id: string;
  identity_issuer: string;
  identity_subject: string;
  is_admin: boolean;
  other_memberships: number;
}

export interface CreateTenantMemberRecord {
  readonly tenantId: string;
  readonly actorMembershipId: string;
  readonly identityIssuer: string;
  readonly identitySubject: string;
  readonly email: string;
  readonly displayName: string;
  readonly role: TenantMemberRole;
}

export class LastTenantAdminError extends Error {
  constructor() {
    super('The tenant must keep at least one active administrator.');
    this.name = 'LastTenantAdminError';
  }
}

export class TenantMemberNotFoundError extends Error {
  constructor() {
    super('Tenant membership was not found.');
    this.name = 'TenantMemberNotFoundError';
  }
}

export class TenantMemberStatusConflictError extends Error {
  constructor(readonly currentStatus: MembershipStatus) {
    super(`Tenant membership status ${currentStatus} cannot be changed.`);
    this.name = 'TenantMemberStatusConflictError';
  }
}

const LIST_QUERY = `
  SELECT
    m.id AS membership_id,
    m.status,
    m.joined_at,
    u.display_name,
    u.email,
    COALESCE(
      array_agg(r.code ORDER BY r.code) FILTER (WHERE r.code IS NOT NULL),
      '{}'
    ) AS roles
  FROM tenant_memberships m
  JOIN identity_users u ON u.id = m.user_id
  LEFT JOIN membership_roles mr
    ON mr.tenant_id = m.tenant_id AND mr.membership_id = m.id
  LEFT JOIN tenant_roles r
    ON r.tenant_id = mr.tenant_id AND r.id = mr.role_id
  WHERE m.tenant_id = $1 AND m.status <> 'removed'
  GROUP BY m.id, u.id
  ORDER BY m.joined_at ASC, m.id ASC
`;

const FIND_TARGET_QUERY = `
  SELECT
    m.id AS membership_id,
    m.status,
    m.user_id,
    u.identity_issuer,
    u.identity_subject,
    EXISTS (
      SELECT 1
      FROM membership_roles mr
      JOIN tenant_roles r ON r.tenant_id = mr.tenant_id AND r.id = mr.role_id
      WHERE mr.tenant_id = m.tenant_id
        AND mr.membership_id = m.id
        AND r.code = 'tenant_admin'
    ) AS is_admin,
    (
      SELECT count(*)::int
      FROM tenant_memberships o
      WHERE o.user_id = m.user_id
        AND o.tenant_id <> m.tenant_id
        AND o.status <> 'removed'
    ) AS other_memberships
  FROM tenant_memberships m
  JOIN identity_users u ON u.id = m.user_id
  WHERE m.tenant_id = $1 AND m.id = $2
`;

const LOCK_TENANT_QUERY = `SELECT id FROM tenants WHERE id = $1 FOR UPDATE`;

const COUNT_OTHER_ACTIVE_ADMINS_QUERY = `
  SELECT count(*)::int AS count
  FROM tenant_memberships m
  JOIN membership_roles mr
    ON mr.tenant_id = m.tenant_id AND mr.membership_id = m.id
  JOIN tenant_roles r
    ON r.tenant_id = mr.tenant_id AND r.id = mr.role_id
  WHERE m.tenant_id = $1
    AND m.id <> $2
    AND m.status = 'active'
    AND r.code = 'tenant_admin'
`;

const INSERT_IDENTITY_USER_QUERY = `
  INSERT INTO identity_users (
    identity_issuer, identity_subject, email, display_name, status
  )
  VALUES ($1, $2, $3, $4, 'active')
  RETURNING id
`;

const INSERT_MEMBERSHIP_QUERY = `
  INSERT INTO tenant_memberships (tenant_id, user_id, status)
  VALUES ($1, $2, 'active')
  RETURNING id
`;

const FIND_ADMIN_ROLE_QUERY = `
  SELECT id FROM tenant_roles WHERE tenant_id = $1 AND code = 'tenant_admin'
`;

const INSERT_MEMBERSHIP_ROLE_QUERY = `
  INSERT INTO membership_roles (
    tenant_id, membership_id, role_id, assigned_by_membership_id
  )
  VALUES ($1, $2, $3, $4)
`;

const UPDATE_STATUS_QUERY = `
  UPDATE tenant_memberships
  SET status = $3, updated_at = now()
  WHERE tenant_id = $1 AND id = $2
`;

@Injectable()
export class TenantMemberRepository {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: Pool,
    private readonly audit: AuditService,
  ) {}

  async list(tenantId: string): Promise<TenantMemberRow[]> {
    const result = await this.pool.query<TenantMemberRow>(LIST_QUERY, [
      tenantId,
    ]);
    return result.rows;
  }

  async findTarget(
    tenantId: string,
    membershipId: string,
  ): Promise<TenantMemberTarget | null> {
    const result = await this.pool.query<TenantMemberTarget>(
      FIND_TARGET_QUERY,
      [tenantId, membershipId],
    );
    return result.rows[0] ?? null;
  }

  async create(input: CreateTenantMemberRecord): Promise<string> {
    return this.transaction(async (client) => {
      await client.query(LOCK_TENANT_QUERY, [input.tenantId]);
      const user = await insertId(client, INSERT_IDENTITY_USER_QUERY, [
        input.identityIssuer,
        input.identitySubject,
        input.email,
        input.displayName,
      ]);
      const membership = await insertId(client, INSERT_MEMBERSHIP_QUERY, [
        input.tenantId,
        user.id,
      ]);
      if (input.role === 'tenant_admin') {
        const role = await client.query<{ id: string }>(FIND_ADMIN_ROLE_QUERY, [
          input.tenantId,
        ]);
        const roleId = role.rows[0]?.id;
        if (!roleId) {
          throw new Error('Tenant administrator role is missing.');
        }
        await client.query(INSERT_MEMBERSHIP_ROLE_QUERY, [
          input.tenantId,
          membership.id,
          roleId,
          input.actorMembershipId,
        ]);
        await client.query(
          `
            INSERT INTO app_membership_roles (
              tenant_id,
              application_id,
              membership_id,
              role_id,
              assigned_by_membership_id
            )
            SELECT
              $1,
              a.id,
              $2,
              ar.id,
              $3
            FROM applications a
            JOIN application_roles ar
              ON ar.tenant_id = a.tenant_id
             AND ar.application_id = a.id
             AND ar.code = 'publisher'
            WHERE a.tenant_id = $1
              AND a.status <> 'retired'
            ON CONFLICT DO NOTHING
          `,
          [input.tenantId, membership.id, input.actorMembershipId],
        );
      }
      await this.audit.record(
        {
          tenantId: input.tenantId,
          actorMembershipId: input.actorMembershipId,
          action: AuditAction.TENANT_MEMBER_CREATED,
          resourceType: 'tenant_membership',
          resourceId: membership.id,
          result: AuditResult.SUCCESS,
          metadata: {
            targetMembershipId: membership.id,
            roleCode: input.role,
          },
        },
        client,
      );
      return membership.id;
    });
  }

  /**
   * Đổi trạng thái thành viên trong một giao dịch có khóa dòng tenant,
   * để hai quản trị không thể cùng khóa nhau làm doanh nghiệp mất quản trị.
   */
  async updateStatus(input: {
    tenantId: string;
    membershipId: string;
    actorMembershipId: string;
    status: 'active' | 'suspended' | 'removed';
  }): Promise<{ fromStatus: MembershipStatus; changed: boolean }> {
    return this.transaction(async (client) => {
      await client.query(LOCK_TENANT_QUERY, [input.tenantId]);
      const found = await client.query<TenantMemberTarget>(FIND_TARGET_QUERY, [
        input.tenantId,
        input.membershipId,
      ]);
      const target = found.rows[0];
      if (!target) throw new TenantMemberNotFoundError();
      if (target.status === 'removed' || target.status === 'invited') {
        throw new TenantMemberStatusConflictError(target.status);
      }
      if (target.status === input.status) {
        return { fromStatus: target.status, changed: false };
      }
      if (target.is_admin && input.status !== 'active') {
        const others = await client.query<{ count: number }>(
          COUNT_OTHER_ACTIVE_ADMINS_QUERY,
          [input.tenantId, input.membershipId],
        );
        if ((others.rows[0]?.count ?? 0) < 1) {
          throw new LastTenantAdminError();
        }
      }
      await client.query(UPDATE_STATUS_QUERY, [
        input.tenantId,
        input.membershipId,
        input.status,
      ]);
      await this.audit.record(
        {
          tenantId: input.tenantId,
          actorMembershipId: input.actorMembershipId,
          action: AuditAction.TENANT_MEMBER_STATUS_CHANGED,
          resourceType: 'tenant_membership',
          resourceId: input.membershipId,
          result: AuditResult.SUCCESS,
          metadata: {
            targetMembershipId: input.membershipId,
            fromStatus: target.status,
            toStatus: input.status,
          },
        },
        client,
      );
      return { fromStatus: target.status, changed: true };
    });
  }

  async recordPasswordReset(input: {
    tenantId: string;
    membershipId: string;
    actorMembershipId: string;
  }): Promise<void> {
    await this.audit.record({
      tenantId: input.tenantId,
      actorMembershipId: input.actorMembershipId,
      action: AuditAction.TENANT_MEMBER_PASSWORD_RESET,
      resourceType: 'tenant_membership',
      resourceId: input.membershipId,
      result: AuditResult.SUCCESS,
      metadata: { targetMembershipId: input.membershipId },
    });
  }

  private async transaction<T>(
    work: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

async function insertId(
  client: PoolClient,
  query: string,
  values: readonly unknown[],
): Promise<{ id: string }> {
  const result = await client.query<{ id: string }>(query, [...values]);
  const row = result.rows[0];
  if (!row) throw new Error('Database did not return the created row');
  return row;
}
