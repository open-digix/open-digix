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

import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import { DATABASE_POOL } from '../database/database.module';
import { encodeEmployeeCursor } from './employees.cursor';
import type {
  CreateEmployeeBody,
  ListEmployeesQuery,
  UpdateEmployeeBody,
} from './employees.input';
import type {
  EmployeeAssignment,
  EmployeeHistory,
  EmployeeListResult,
  EmployeeMembershipLink,
  EmployeeRecord,
} from './employees.types';

interface EmployeeRow extends QueryResultRow {
  id: string;
  tenant_id: string;
  application_id: string;
  application_version_id: string | null;
  employee_code: string;
  full_name: string;
  work_email: string | null;
  work_phone: string | null;
  department_ref: string | null;
  position_ref: string | null;
  account_membership_id: string | null;
  account_user_id: string | null;
  approver_membership_id: string | null;
  employment_status: EmployeeRecord['employmentStatus'];
  effective_from: Date;
  effective_to: Date | null;
  created_by_membership_id: string;
  lock_version: number;
  created_at: Date;
  created_at_cursor: string;
  updated_at: Date;
}

interface EmployeeAssignmentRow extends QueryResultRow {
  id: string;
  tenant_id: string;
  application_id: string;
  employee_id: string;
  department_ref: string | null;
  position_ref: string | null;
  effective_from: Date;
  effective_to: Date | null;
  created_by_membership_id: string;
  created_at: Date;
}

interface EmployeeMembershipLinkRow extends QueryResultRow {
  id: string;
  tenant_id: string;
  application_id: string;
  employee_id: string;
  membership_id: string;
  status: EmployeeMembershipLink['status'];
  failure_code: string | null;
  linked_at: Date | null;
  revoked_at: Date | null;
  created_by_membership_id: string;
  created_at: Date;
  updated_at: Date;
}

const EMPLOYEE_COLUMNS = `
  e.id,
  e.tenant_id,
  e.application_id,
  e.application_version_id,
  e.employee_code,
  e.full_name,
  e.work_email,
  e.work_phone,
  e.department_ref,
  e.position_ref,
  e.account_membership_id,
  account.user_id AS account_user_id,
  e.approver_membership_id,
  e.employment_status,
  e.effective_from,
  e.effective_to,
  e.created_by_membership_id,
  e.lock_version,
  e.created_at,
  e.created_at::text AS created_at_cursor,
  e.updated_at
`;

@Injectable()
export class EmployeesRepository {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  async listActiveApprovers(
    tenantId: string,
  ): Promise<
    { membershipId: string; name: string | null; email: string | null }[]
  > {
    const result = await this.pool.query<{
      membership_id: string;
      name: string | null;
      email: string | null;
    }>(
      `SELECT tm.id AS membership_id, iu.display_name AS name, iu.email
       FROM tenant_memberships tm
       JOIN identity_users iu ON iu.id = tm.user_id
       WHERE tm.tenant_id = $1 AND tm.status = 'active'
       ORDER BY iu.display_name NULLS LAST, iu.email NULLS LAST`,
      [tenantId],
    );
    return result.rows.map((row) => ({
      membershipId: row.membership_id,
      name: row.name,
      email: row.email,
    }));
  }

  async getPublishedFeatureStatus(
    tenantId: string,
    applicationId: string,
    featureId: string,
  ): Promise<'missing' | 'disabled' | 'enabled'> {
    const result = await this.pool.query<{ feature_enabled: boolean }>(
      `
        SELECT definition @> $3::jsonb AS feature_enabled
        FROM application_versions
        WHERE tenant_id = $1
          AND application_id = $2
          AND status = 'published'
        ORDER BY version DESC
        LIMIT 1
      `,
      [
        tenantId,
        applicationId,
        JSON.stringify({ features: [{ id: featureId, version: 1 }] }),
      ],
    );
    const row = result.rows[0];
    if (!row) return 'missing';
    return row.feature_enabled ? 'enabled' : 'disabled';
  }

  async create(input: {
    tenantId: string;
    applicationId: string;
    createdByMembershipId: string;
    body: CreateEmployeeBody;
  }): Promise<EmployeeRecord | null> {
    const client = await this.pool.connect();
    let id: string | undefined;
    try {
      await client.query('BEGIN');
      await this.assertActiveMemberships(client, input.tenantId, [
        input.body.approverMembershipId,
      ]);
      const result = await client.query<{ id: string }>(
        `
          INSERT INTO employee_records (
            tenant_id, application_id, application_version_id,
            employee_code, full_name, work_email, work_phone,
            department_ref, position_ref, account_membership_id,
            approver_membership_id, employment_status, effective_from,
            effective_to, created_by_membership_id
          )
          VALUES (
            $1,
            $2,
            (
              SELECT v.id
              FROM application_versions v
              WHERE v.tenant_id = $1
                AND v.application_id = $2
                AND v.status = 'published'
              ORDER BY v.version DESC
              LIMIT 1
            ),
            $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14
          )
          RETURNING id
        `,
        [
          input.tenantId,
          input.applicationId,
          input.body.employeeCode,
          input.body.fullName,
          input.body.workEmail,
          input.body.workPhone,
          input.body.departmentRef,
          input.body.positionRef,
          null,
          input.body.approverMembershipId,
          input.body.employmentStatus,
          input.body.effectiveFrom,
          input.body.effectiveTo,
          input.createdByMembershipId,
        ],
      );
      id = result.rows[0]?.id;
      if (!id) {
        await client.query('ROLLBACK');
        return null;
      }
      await client.query(
        `
          INSERT INTO employee_assignments (
            tenant_id,
            application_id,
            employee_id,
            department_ref,
            position_ref,
            effective_from,
            effective_to,
            created_by_membership_id
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        `,
        [
          input.tenantId,
          input.applicationId,
          id,
          input.body.departmentRef,
          input.body.positionRef,
          input.body.effectiveFrom,
          input.body.effectiveTo,
          input.createdByMembershipId,
        ],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return id ? this.findById(input.tenantId, input.applicationId, id) : null;
  }

  async list(
    tenantId: string,
    applicationId: string,
    query: ListEmployeesQuery,
    viewerMembershipId?: string,
  ): Promise<EmployeeListResult> {
    const params: unknown[] = [tenantId, applicationId];
    const statusClause = query.status
      ? `AND e.employment_status = $${params.push(query.status)}`
      : '';
    const cursorClause = query.cursor
      ? `AND (e.created_at, e.id) < ($${params.push(query.cursor.createdAt)}::timestamptz, $${params.push(query.cursor.id)}::uuid)`
      : '';
    const viewerClause = viewerMembershipId
      ? `AND (e.account_membership_id = $${params.push(viewerMembershipId)} OR e.approver_membership_id = $${params.push(viewerMembershipId)})`
      : '';
    const result = await this.pool.query<EmployeeRow>(
      `
        SELECT ${EMPLOYEE_COLUMNS}
        FROM employee_records e
        LEFT JOIN tenant_memberships account
          ON account.tenant_id = e.tenant_id
         AND account.id = e.account_membership_id
        WHERE e.tenant_id = $1
          AND e.application_id = $2
          AND e.deleted_at IS NULL
          ${statusClause}
          ${cursorClause}
          ${viewerClause}
        ORDER BY e.created_at DESC, e.id DESC
        LIMIT $${params.push(query.limit + 1)}
      `,
      params,
    );
    const hasNextPage = result.rows.length > query.limit;
    const rows = hasNextPage ? result.rows.slice(0, query.limit) : result.rows;
    const lastRow = rows.at(-1);
    return {
      items: rows.map(toEmployee),
      nextCursor:
        hasNextPage && lastRow
          ? encodeEmployeeCursor({
              createdAt: lastRow.created_at_cursor,
              id: lastRow.id,
            })
          : null,
    };
  }

  async findById(
    tenantId: string,
    applicationId: string,
    employeeId: string,
  ): Promise<EmployeeRecord | null> {
    const result = await this.pool.query<EmployeeRow>(
      `
        SELECT ${EMPLOYEE_COLUMNS}
        FROM employee_records e
        LEFT JOIN tenant_memberships account
          ON account.tenant_id = e.tenant_id
         AND account.id = e.account_membership_id
        WHERE e.tenant_id = $1
          AND e.application_id = $2
          AND e.id = $3
          AND e.deleted_at IS NULL
      `,
      [tenantId, applicationId, employeeId],
    );
    return result.rows[0] ? toEmployee(result.rows[0]) : null;
  }

  async findByCode(
    tenantId: string,
    applicationId: string,
    employeeCode: string,
  ): Promise<EmployeeRecord | null> {
    const result = await this.pool.query<EmployeeRow>(
      `
        SELECT ${EMPLOYEE_COLUMNS}
        FROM employee_records e
        LEFT JOIN tenant_memberships account
          ON account.tenant_id = e.tenant_id
         AND account.id = e.account_membership_id
        WHERE e.tenant_id = $1
          AND e.application_id = $2
          AND e.employee_code = $3
          AND e.deleted_at IS NULL
      `,
      [tenantId, applicationId, employeeCode],
    );
    return result.rows[0] ? toEmployee(result.rows[0]) : null;
  }

  async updateIfVersionMatches(input: {
    tenantId: string;
    applicationId: string;
    employeeId: string;
    updatedByMembershipId: string;
    body: UpdateEmployeeBody;
  }): Promise<EmployeeRecord | null> {
    const client = await this.pool.connect();
    let id: string | undefined;
    try {
      await client.query('BEGIN');
      const current = await client.query<{
        id: string;
        account_membership_id: string | null;
        approver_membership_id: string | null;
        department_ref: string | null;
        position_ref: string | null;
        effective_from: Date;
        effective_to: Date | null;
        lock_version: number;
      }>(
        `
          SELECT id, account_membership_id, approver_membership_id,
                 department_ref, position_ref, effective_from, effective_to,
                 lock_version
          FROM employee_records
          WHERE tenant_id = $1
            AND application_id = $2
            AND id = $3
            AND deleted_at IS NULL
          FOR UPDATE
        `,
        [input.tenantId, input.applicationId, input.employeeId],
      );
      const employee = current.rows[0];
      if (!employee || employee.lock_version !== input.body.expectedVersion) {
        await client.query('ROLLBACK');
        return null;
      }

      const assignmentChanged =
        employee.department_ref !== input.body.departmentRef ||
        employee.position_ref !== input.body.positionRef ||
        employee.effective_from.getTime() !==
          new Date(input.body.effectiveFrom).getTime() ||
        (employee.effective_to?.getTime() ?? null) !==
          (input.body.effectiveTo
            ? new Date(input.body.effectiveTo).getTime()
            : null);
      const approverLinkChanged =
        employee.approver_membership_id !== input.body.approverMembershipId;
      if (
        input.body.approverMembershipId &&
        input.body.approverMembershipId === employee.account_membership_id
      ) {
        throw new BadRequestException({
          error: {
            code: 'INVALID_EMPLOYEE_APPROVER',
            message: 'Tài khoản của nhân viên không thể là người duyệt.',
          },
        });
      }
      if (
        assignmentChanged &&
        new Date(input.body.effectiveFrom).getTime() <
          employee.effective_from.getTime()
      ) {
        throw new EmployeeAssignmentConflictError();
      }
      if (approverLinkChanged) {
        await this.assertActiveMemberships(client, input.tenantId, [
          input.body.approverMembershipId,
        ]);
      }

      const result = await client.query<{ id: string }>(
        `
          UPDATE employee_records
          SET employee_code = $4,
              full_name = $5,
              work_email = $6,
              work_phone = $7,
              department_ref = $8,
              position_ref = $9,
              account_membership_id = $10,
              approver_membership_id = $11,
              employment_status = $12,
              effective_from = $13,
              effective_to = $14,
              lock_version = lock_version + 1,
              updated_at = now()
          WHERE tenant_id = $1
            AND application_id = $2
            AND id = $3
            AND lock_version = $15
            AND deleted_at IS NULL
          RETURNING id
        `,
        [
          input.tenantId,
          input.applicationId,
          input.employeeId,
          input.body.employeeCode,
          input.body.fullName,
          input.body.workEmail,
          input.body.workPhone,
          input.body.departmentRef,
          input.body.positionRef,
          employee.account_membership_id,
          input.body.approverMembershipId,
          input.body.employmentStatus,
          input.body.effectiveFrom,
          input.body.effectiveTo,
          input.body.expectedVersion,
        ],
      );
      id = result.rows[0]?.id;
      if (!id) {
        await client.query('ROLLBACK');
        return null;
      }
      if (assignmentChanged) {
        await client.query(
          `
            UPDATE employee_assignments
            SET effective_to = $4
            WHERE tenant_id = $1
              AND application_id = $2
              AND employee_id = $3
              AND effective_to IS NULL
              AND effective_from <= $4::timestamptz
          `,
          [
            input.tenantId,
            input.applicationId,
            input.employeeId,
            input.body.effectiveFrom,
          ],
        );
        await client.query(
          `
            INSERT INTO employee_assignments (
              tenant_id,
              application_id,
              employee_id,
              department_ref,
              position_ref,
              effective_from,
              effective_to,
              created_by_membership_id
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          `,
          [
            input.tenantId,
            input.applicationId,
            input.employeeId,
            input.body.departmentRef,
            input.body.positionRef,
            input.body.effectiveFrom,
            input.body.effectiveTo,
            input.updatedByMembershipId,
          ],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return id ? this.findById(input.tenantId, input.applicationId, id) : null;
  }

  async currentVersion(
    tenantId: string,
    applicationId: string,
    employeeId: string,
  ): Promise<number | null> {
    const result = await this.pool.query<{ lock_version: number }>(
      `
        SELECT lock_version
        FROM employee_records
        WHERE tenant_id = $1 AND application_id = $2 AND id = $3
          AND deleted_at IS NULL
      `,
      [tenantId, applicationId, employeeId],
    );
    return result.rows[0]?.lock_version ?? null;
  }

  /**
   * Soft-delete a live employee at the expected version. The row stays in
   * the table so it can be restored by an AI undo; reads exclude it.
   */
  async softDeleteIfVersionMatches(input: {
    tenantId: string;
    applicationId: string;
    employeeId: string;
    expectedVersion: number;
    deletedByMembershipId: string;
  }): Promise<EmployeeRecord | null> {
    const result = await this.pool.query<EmployeeRow>(
      `
        WITH deleted AS (
          UPDATE employee_records
          SET deleted_at = now(),
              deleted_by_membership_id = $4,
              lock_version = lock_version + 1,
              updated_at = now()
          WHERE tenant_id = $1
            AND application_id = $2
            AND id = $3
            AND lock_version = $5
            AND deleted_at IS NULL
          RETURNING *
        )
        SELECT ${EMPLOYEE_COLUMNS}
        FROM deleted e
        LEFT JOIN tenant_memberships account
          ON account.tenant_id = e.tenant_id
         AND account.id = e.account_membership_id
      `,
      [
        input.tenantId,
        input.applicationId,
        input.employeeId,
        input.deletedByMembershipId,
        input.expectedVersion,
      ],
    );
    return result.rows[0] ? toEmployee(result.rows[0]) : null;
  }

  /** Restore a soft-deleted employee (AI undo within the restore window). */
  async restoreIfDeleted(input: {
    tenantId: string;
    applicationId: string;
    employeeId: string;
  }): Promise<EmployeeRecord | null> {
    const result = await this.pool.query<EmployeeRow>(
      `
        WITH restored AS (
          UPDATE employee_records
          SET deleted_at = NULL,
              deleted_by_membership_id = NULL,
              lock_version = lock_version + 1,
              updated_at = now()
          WHERE tenant_id = $1
            AND application_id = $2
            AND id = $3
            AND deleted_at IS NOT NULL
          RETURNING *
        )
        SELECT ${EMPLOYEE_COLUMNS}
        FROM restored e
        LEFT JOIN tenant_memberships account
          ON account.tenant_id = e.tenant_id
         AND account.id = e.account_membership_id
      `,
      [input.tenantId, input.applicationId, input.employeeId],
    );
    return result.rows[0] ? toEmployee(result.rows[0]) : null;
  }

  async history(
    tenantId: string,
    applicationId: string,
    employeeId: string,
  ): Promise<EmployeeHistory> {
    const [assignments, membershipLinks] = await Promise.all([
      this.pool.query<EmployeeAssignmentRow>(
        `
          SELECT
            id,
            tenant_id,
            application_id,
            employee_id,
            department_ref,
            position_ref,
            effective_from,
            effective_to,
            created_by_membership_id,
            created_at
          FROM employee_assignments
          WHERE tenant_id = $1
            AND application_id = $2
            AND employee_id = $3
          ORDER BY effective_from DESC, created_at DESC, id DESC
        `,
        [tenantId, applicationId, employeeId],
      ),
      this.pool.query<EmployeeMembershipLinkRow>(
        `
          SELECT
            id,
            tenant_id,
            application_id,
            employee_id,
            membership_id,
            status,
            failure_code,
            linked_at,
            revoked_at,
            created_by_membership_id,
            created_at,
            updated_at
          FROM employee_membership_links
          WHERE tenant_id = $1
            AND application_id = $2
            AND employee_id = $3
          ORDER BY created_at DESC, id DESC
        `,
        [tenantId, applicationId, employeeId],
      ),
    ]);

    return {
      assignments: assignments.rows.map(toEmployeeAssignment),
      membershipLinks: membershipLinks.rows.map(toEmployeeMembershipLink),
    };
  }

  async linkExistingMembership(input: {
    tenantId: string;
    applicationId: string;
    employeeId: string;
    membershipId: string;
    actorMembershipId: string;
    expectedVersion: number;
  }): Promise<EmployeeRecord | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const membership = await client.query<{ id: string }>(
        `
          SELECT id
          FROM tenant_memberships
          WHERE tenant_id = $1
            AND id = $2
            AND status = 'active'
          FOR KEY SHARE
        `,
        [input.tenantId, input.membershipId],
      );
      if (!membership.rows[0]) throw new EmployeeMembershipNotFoundError();

      const current = await client.query<{
        account_membership_id: string | null;
        lock_version: number;
      }>(
        `
          SELECT account_membership_id, lock_version
          FROM employee_records
          WHERE tenant_id = $1
            AND application_id = $2
            AND id = $3
            AND deleted_at IS NULL
          FOR UPDATE
        `,
        [input.tenantId, input.applicationId, input.employeeId],
      );
      const employee = current.rows[0];
      if (!employee) {
        await client.query('ROLLBACK');
        return null;
      }
      if (employee.lock_version !== input.expectedVersion) {
        throw new EmployeeAccountLinkConflictError('VERSION_CONFLICT');
      }
      if (employee.account_membership_id) {
        throw new EmployeeAccountLinkConflictError('ALREADY_LINKED');
      }

      const activeLink = await client.query<{ id: string }>(
        `
          SELECT id
          FROM employee_membership_links
          WHERE tenant_id = $1
            AND application_id = $2
            AND membership_id = $3
            AND status IN ('pending', 'linked')
          FOR UPDATE
        `,
        [input.tenantId, input.applicationId, input.membershipId],
      );
      if (activeLink.rows[0]) {
        throw new EmployeeAccountLinkConflictError('MEMBERSHIP_ALREADY_LINKED');
      }

      await client.query(
        `
          INSERT INTO employee_membership_links (
            tenant_id,
            application_id,
            employee_id,
            membership_id,
            status,
            linked_at,
            created_by_membership_id
          )
          VALUES ($1, $2, $3, $4, 'linked', now(), $5)
        `,
        [
          input.tenantId,
          input.applicationId,
          input.employeeId,
          input.membershipId,
          input.actorMembershipId,
        ],
      );
      await client.query(
        `
          UPDATE employee_records
          SET account_membership_id = $4,
              lock_version = lock_version + 1,
              updated_at = now()
          WHERE tenant_id = $1
            AND application_id = $2
            AND id = $3
            AND lock_version = $5
        `,
        [
          input.tenantId,
          input.applicationId,
          input.employeeId,
          input.membershipId,
          input.expectedVersion,
        ],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return this.findById(input.tenantId, input.applicationId, input.employeeId);
  }

  private async assertActiveMemberships(
    client: PoolClient,
    tenantId: string,
    membershipIds: readonly (string | null)[],
  ): Promise<void> {
    const ids = [...new Set(membershipIds.filter((id): id is string => !!id))];
    if (ids.length === 0) return;
    const result = await client.query<{ id: string }>(
      `
        SELECT id
        FROM tenant_memberships
        WHERE tenant_id = $1
          AND status = 'active'
          AND id = ANY($2::uuid[])
        FOR KEY SHARE
      `,
      [tenantId, ids],
    );
    if (result.rows.length !== ids.length) {
      throw new EmployeeMembershipNotFoundError();
    }
  }
}

export class EmployeeMembershipNotFoundError extends Error {
  constructor() {
    super('The active tenant membership was not found.');
    this.name = 'EmployeeMembershipNotFoundError';
  }
}

export class EmployeeAccountLinkConflictError extends Error {
  constructor(
    readonly reason:
      'VERSION_CONFLICT' | 'ALREADY_LINKED' | 'MEMBERSHIP_ALREADY_LINKED',
  ) {
    super(`Employee account link conflict: ${reason}.`);
    this.name = 'EmployeeAccountLinkConflictError';
  }
}

export class EmployeeAssignmentConflictError extends Error {
  constructor() {
    super(
      'Employee assignments cannot be backdated over the current assignment.',
    );
    this.name = 'EmployeeAssignmentConflictError';
  }
}

function toEmployee(row: EmployeeRow): EmployeeRecord {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    applicationId: row.application_id,
    applicationVersionId: row.application_version_id,
    employeeCode: row.employee_code,
    fullName: row.full_name,
    workEmail: row.work_email,
    workPhone: row.work_phone,
    departmentRef: row.department_ref,
    positionRef: row.position_ref,
    accountMembershipId: row.account_membership_id,
    accountUserId: row.account_user_id,
    approverMembershipId: row.approver_membership_id,
    employmentStatus: row.employment_status,
    effectiveFrom: row.effective_from,
    effectiveTo: row.effective_to,
    createdByMembershipId: row.created_by_membership_id,
    lockVersion: row.lock_version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toEmployeeAssignment(row: EmployeeAssignmentRow): EmployeeAssignment {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    applicationId: row.application_id,
    employeeId: row.employee_id,
    departmentRef: row.department_ref,
    positionRef: row.position_ref,
    effectiveFrom: row.effective_from,
    effectiveTo: row.effective_to,
    createdByMembershipId: row.created_by_membership_id,
    createdAt: row.created_at,
  };
}

function toEmployeeMembershipLink(
  row: EmployeeMembershipLinkRow,
): EmployeeMembershipLink {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    applicationId: row.application_id,
    employeeId: row.employee_id,
    membershipId: row.membership_id,
    status: row.status,
    failureCode: row.failure_code,
    linkedAt: row.linked_at,
    revokedAt: row.revoked_at,
    createdByMembershipId: row.created_by_membership_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
