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
import type { Pool, QueryResultRow } from 'pg';
import { AuditService, type RecordAuditInput } from '../audit/audit.service';
import {
  AuditAction,
  AuditResult,
} from '../audit/constants/audit-policy.constants';
import { DATABASE_POOL } from '../database/database.module';

export class AppRoleAssignmentConflictError extends Error {
  constructor() {
    super('The app role is already assigned to this membership');
    this.name = 'AppRoleAssignmentConflictError';
  }
}

interface RoleRow extends QueryResultRow {
  id: string;
  code: string;
}

export interface ApplicationRoleListRow extends QueryResultRow {
  id: string;
  code: string;
  name: string;
  is_system: boolean;
}

export interface ApplicationMembershipListRow extends QueryResultRow {
  membership_id: string;
  display_name: string | null;
  email: string | null;
  roles: string[];
}

const FIND_ACTIVE_MEMBERSHIP_QUERY = `
  SELECT 1
  FROM tenant_memberships
  WHERE tenant_id = $1 AND id = $2 AND status = 'active'
`;

const FIND_ROLE_QUERY = `
  SELECT id, code
  FROM application_roles
  WHERE tenant_id = $1 AND application_id = $2 AND code = $3
`;

const ASSIGN_ROLE_QUERY = `
  INSERT INTO app_membership_roles (
    tenant_id,
    application_id,
    membership_id,
    role_id,
    assigned_by_membership_id
  )
  VALUES ($1, $2, $3, $4, $5)
`;

const REVOKE_ROLE_QUERY = `
  DELETE FROM app_membership_roles
  WHERE tenant_id = $1
    AND application_id = $2
    AND membership_id = $3
    AND role_id = $4
`;

@Injectable()
export class AppRoleManagementRepository {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: Pool,
    private readonly audit: AuditService,
  ) {}

  async listApplicationRoles(
    tenantId: string,
    applicationId: string,
  ): Promise<ApplicationRoleListRow[]> {
    const result = await this.pool.query<ApplicationRoleListRow>(
      `SELECT id, code, name, is_system
       FROM application_roles
       WHERE tenant_id = $1 AND application_id = $2
       ORDER BY is_system DESC, name, code`,
      [tenantId, applicationId],
    );
    return result.rows;
  }

  async listApplicationMemberships(
    tenantId: string,
    applicationId: string,
  ): Promise<ApplicationMembershipListRow[]> {
    const result = await this.pool.query<ApplicationMembershipListRow>(
      `SELECT tm.id AS membership_id, iu.display_name, iu.email,
              COALESCE(
                array_agg(ar.code ORDER BY ar.code)
                  FILTER (WHERE ar.code IS NOT NULL),
                ARRAY[]::text[]
              ) AS roles
       FROM tenant_memberships tm
       JOIN identity_users iu ON iu.id = tm.user_id
       LEFT JOIN app_membership_roles amr
         ON amr.tenant_id = tm.tenant_id
        AND amr.membership_id = tm.id
        AND amr.application_id = $2
       LEFT JOIN application_roles ar
         ON ar.tenant_id = amr.tenant_id
        AND ar.application_id = amr.application_id
        AND ar.id = amr.role_id
       WHERE tm.tenant_id = $1 AND tm.status = 'active'
       GROUP BY tm.id, iu.display_name, iu.email
       ORDER BY iu.display_name NULLS LAST, iu.email NULLS LAST, tm.id`,
      [tenantId, applicationId],
    );
    return result.rows;
  }

  async hasActiveMembership(
    tenantId: string,
    membershipId: string,
  ): Promise<boolean> {
    const result = await this.pool.query(FIND_ACTIVE_MEMBERSHIP_QUERY, [
      tenantId,
      membershipId,
    ]);
    return result.rows.length > 0;
  }

  async findRole(
    tenantId: string,
    applicationId: string,
    roleCode: string,
  ): Promise<RoleRow | null> {
    const result = await this.pool.query<RoleRow>(FIND_ROLE_QUERY, [
      tenantId,
      applicationId,
      roleCode,
    ]);
    return result.rows[0] ?? null;
  }

  async assignRole(input: {
    tenantId: string;
    applicationId: string;
    membershipId: string;
    roleId: string;
    roleCode: string;
    assignedByMembershipId: string;
  }): Promise<void> {
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      await client.query(ASSIGN_ROLE_QUERY, [
        input.tenantId,
        input.applicationId,
        input.membershipId,
        input.roleId,
        input.assignedByMembershipId,
      ]);

      await this.audit.record(
        createRoleAuditInput(input, AuditAction.ROLE_ASSIGNED),
        client,
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      if (isUniqueViolation(error)) {
        throw new AppRoleAssignmentConflictError();
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async revokeRole(input: {
    tenantId: string;
    applicationId: string;
    membershipId: string;
    roleId: string;
    roleCode: string;
    assignedByMembershipId: string;
  }): Promise<boolean> {
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      const result = await client.query(REVOKE_ROLE_QUERY, [
        input.tenantId,
        input.applicationId,
        input.membershipId,
        input.roleId,
      ]);
      const revoked = result.rowCount === 1;

      if (revoked) {
        await this.audit.record(
          createRoleAuditInput(input, AuditAction.ROLE_REVOKED),
          client,
        );
      }

      await client.query('COMMIT');
      return revoked;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

function createRoleAuditInput(
  input: {
    tenantId: string;
    applicationId: string;
    membershipId: string;
    roleCode?: string;
    roleId?: string;
    assignedByMembershipId: string;
  },
  action: typeof AuditAction.ROLE_ASSIGNED | typeof AuditAction.ROLE_REVOKED,
): RecordAuditInput {
  return {
    tenantId: input.tenantId,
    actorMembershipId: input.assignedByMembershipId,
    action,
    resourceType: 'app_membership_role',
    resourceId: input.membershipId,
    result: AuditResult.SUCCESS,
    metadata: {
      targetMembershipId: input.membershipId,
      roleCode: input.roleCode,
      scope: input.applicationId,
    },
  };
}

function isUniqueViolation(error: unknown): error is { code: string } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === '23505'
  );
}
