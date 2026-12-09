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
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Inject } from '@nestjs/common';
import type { Pool, QueryResultRow } from 'pg';
import { DATABASE_POOL } from '../database/database.module';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import { EmployeesService } from '../employees/employees.service';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  AuditResult,
} from '../audit/constants/audit-policy.constants';
import type {
  C2EmployeeReadPort,
  EmployeeReadGrant,
  SharedEmployeeFields,
} from '../attendance/attendance.c2-source';
import type { EmployeeRef } from '../attendance/attendance.types';

const fieldsRequired = [
  'accountMembershipId',
  'approverMembershipId',
  'employmentStatus',
  'effectiveFrom',
  'effectiveTo',
  'lockVersion',
  'departmentRef',
  'positionRef',
] as const;
const payrollIdentityFields = ['employeeCode', 'fullName'] as const;

// Local attendance uses the app ID as its stable source marker, rather than
// creating a cross-application grant for data owned by the same app.
const localGrantExpiry = '9999-12-31T23:59:59.000Z';

type ReadInput = {
  targetAppId: string;
  actorMembershipId: string;
  employee: EmployeeRef;
  at: string;
};

interface GrantRow extends QueryResultRow {
  id: string;
  revision: number;
  tenant_id: string;
  source_application_id: string;
  target_application_id: string;
  status: 'active' | 'revoked';
  resource_type: 'employees';
  allowed_actions: string[];
  record_ids: string[];
  fields: string[];
  target_roles: string[];
  expires_at: Date;
}

function grantFrom(row: GrantRow, actorAuthorized: boolean): EmployeeReadGrant {
  return {
    id: row.id,
    revision: row.revision,
    tenantId: row.tenant_id,
    sourceAppId: row.source_application_id,
    targetAppId: row.target_application_id,
    status: row.status,
    resourceType: row.resource_type,
    allowedActions: row.allowed_actions,
    actorAuthorized,
    recordIds: row.record_ids,
    fields: row.fields,
    expiresAt: row.expires_at.toISOString(),
  };
}

/**
 * C2 implementation used by Attendance when enabled. It uses the
 * source-owned EmployeesService, never a cross-app Attendance SQL join.
 */
@Injectable()
export class HrEmployeeReadService implements C2EmployeeReadPort {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: Pool,
    private readonly authorization: AppAuthorizationService,
    private readonly employees: EmployeesService,
    private readonly audit: AuditService,
  ) {}

  async selfEmployeeRef(input: {
    tenantId: string;
    targetAppId: string;
    actorMembershipId: string;
  }): Promise<{
    tenantId: string;
    sourceAppId: string;
    employeeId: string;
  } | null> {
    const access = await this.authorization.requireAppAccess({
      tenantId: input.tenantId,
      applicationId: input.targetAppId,
      membershipId: input.actorMembershipId,
    });
    const result = await this.pool.query<{
      source_application_id: string;
      employee_id: string;
      is_local: boolean;
    }>(
      `SELECT DISTINCT e.application_id AS source_application_id,
              e.id AS employee_id,
              (e.application_id=$2) AS is_local
       FROM employee_records e
        LEFT JOIN hr_employee_read_grants g
         ON g.tenant_id=e.tenant_id
        AND g.source_application_id=e.application_id
        AND g.target_application_id=$2
        AND e.id=ANY(g.record_ids)
       WHERE e.tenant_id=$1
         AND e.account_membership_id=$3
         AND e.employment_status='active'
         AND e.effective_from <= now()
         AND (e.effective_to IS NULL OR e.effective_to > now())
          AND (e.application_id=$2 OR (
            g.status='active'
            AND g.effective_from <= now()
            AND g.expires_at > now()
            AND g.fields @> $4::text[]
            AND g.target_roles && $5::text[]
          ))
        ORDER BY is_local DESC, e.application_id, e.id
        LIMIT 3`,
      [
        input.tenantId,
        input.targetAppId,
        input.actorMembershipId,
        [...fieldsRequired],
        access.roleCodes,
      ],
    );
    // A local HR record wins over shared records. Multiple local (or multiple
    // shared without a local) account links are ambiguous and fail closed.
    const local = result.rows.filter(
      (row) => row.source_application_id === input.targetAppId,
    );
    const selected =
      local.length === 1
        ? local[0]
        : local.length > 1 || result.rows.length !== 1
          ? null
          : result.rows[0];
    if (!selected) return null;
    if (selected.source_application_id === input.targetAppId) {
      await this.employees.get({
        tenantId: input.tenantId,
        applicationId: input.targetAppId,
        employeeId: selected.employee_id,
      });
    }
    return {
      tenantId: input.tenantId,
      sourceAppId: selected.source_application_id,
      employeeId: selected.employee_id,
    };
  }

  currentGrant = async (
    input: ReadInput,
  ): Promise<EmployeeReadGrant | null> => {
    const access = await this.authorization.requireAppAccess({
      tenantId: input.employee.tenantId,
      applicationId: input.targetAppId,
      membershipId: input.actorMembershipId,
    });
    if (input.employee.sourceAppId === input.targetAppId) {
      await this.employees.get({
        tenantId: input.employee.tenantId,
        applicationId: input.targetAppId,
        employeeId: input.employee.employeeId,
      });
      return {
        id: input.targetAppId,
        revision: 1,
        tenantId: input.employee.tenantId,
        sourceAppId: input.targetAppId,
        targetAppId: input.targetAppId,
        status: 'active',
        resourceType: 'employees',
        allowedActions: ['read'],
        actorAuthorized: access.permissions.some((permission) =>
          permission.startsWith('hr.attendance.'),
        ),
        recordIds: [input.employee.employeeId],
        fields: [...fieldsRequired],
        expiresAt: localGrantExpiry,
      };
    }
    const result = await this.pool.query<GrantRow>(
      `SELECT * FROM hr_employee_read_grants
       WHERE tenant_id=$1 AND source_application_id=$2
         AND target_application_id=$3 AND $4::uuid = ANY(record_ids)
         AND status='active' AND effective_from <= now()
         AND expires_at > now()
         AND fields @> $5::text[]
       ORDER BY created_at DESC, id LIMIT 100`,
      [
        input.employee.tenantId,
        input.employee.sourceAppId,
        input.targetAppId,
        input.employee.employeeId,
        [...fieldsRequired],
      ],
    );
    const row = result.rows.find((candidate) =>
      candidate.target_roles.some((role) => access.roleCodes.includes(role)),
    );
    return row ? grantFrom(row, true) : null;
  };

  readProjection = async (
    input: ReadInput & { grantId: string; grantRevision: number },
  ): Promise<SharedEmployeeFields | null> => {
    const access = await this.authorization.requireAppAccess({
      tenantId: input.employee.tenantId,
      applicationId: input.targetAppId,
      membershipId: input.actorMembershipId,
    });
    if (input.employee.sourceAppId === input.targetAppId) {
      if (
        input.grantId !== input.targetAppId ||
        input.grantRevision !== 1 ||
        !access.permissions.some((permission) =>
          permission.startsWith('hr.attendance.'),
        )
      )
        return null;
      const employee = await this.employees.get({
        tenantId: input.employee.tenantId,
        applicationId: input.targetAppId,
        employeeId: input.employee.employeeId,
      });
      await this.audit.record({
        tenantId: input.employee.tenantId,
        actorMembershipId: input.actorMembershipId,
        action: AuditAction.SHARE_ACCESSED,
        resourceType: 'local_employee_attendance',
        resourceId: input.employee.employeeId,
        result: AuditResult.SUCCESS,
        metadata: { applicationId: input.targetAppId },
      });
      return {
        ref: input.employee,
        accountMembershipId: employee.accountMembershipId,
        approverMembershipId: employee.approverMembershipId,
        employmentStatus: employee.employmentStatus,
        effectiveFrom: employee.effectiveFrom.toISOString(),
        effectiveTo: employee.effectiveTo?.toISOString() ?? null,
        lockVersion: employee.lockVersion,
        departmentRef: employee.departmentRef,
        positionRef: employee.positionRef,
      };
    }
    const result = await this.pool.query<GrantRow>(
      `SELECT * FROM hr_employee_read_grants
       WHERE id=$1 AND revision=$2 AND tenant_id=$3
         AND source_application_id=$4 AND target_application_id=$5
         AND $6::uuid = ANY(record_ids)
         AND status='active' AND effective_from <= now()
         AND expires_at > now() AND fields @> $7::text[]`,
      [
        input.grantId,
        input.grantRevision,
        input.employee.tenantId,
        input.employee.sourceAppId,
        input.targetAppId,
        input.employee.employeeId,
        [...fieldsRequired],
      ],
    );
    const grant = result.rows[0];
    if (
      !grant ||
      !grant.target_roles.some((role) => access.roleCodes.includes(role))
    ) {
      return null;
    }
    // The C2 side invokes the source service after grant authorization and
    // returns only the approved projection (no name, contact or private notes).
    const employee = await this.employees.get({
      tenantId: input.employee.tenantId,
      applicationId: input.employee.sourceAppId,
      employeeId: input.employee.employeeId,
    });
    const projection: SharedEmployeeFields = {
      ref: input.employee,
      accountMembershipId: employee.accountMembershipId,
      approverMembershipId: employee.approverMembershipId,
      employmentStatus: employee.employmentStatus,
      effectiveFrom: employee.effectiveFrom.toISOString(),
      effectiveTo: employee.effectiveTo?.toISOString() ?? null,
      lockVersion: employee.lockVersion,
      departmentRef: employee.departmentRef,
      positionRef: employee.positionRef,
    };
    await this.audit.record({
      tenantId: input.employee.tenantId,
      actorMembershipId: input.actorMembershipId,
      action: AuditAction.SHARE_ACCESSED,
      resourceType: 'shared_employee',
      resourceId: input.employee.employeeId,
      result: AuditResult.SUCCESS,
      metadata: {
        grantId: grant.id,
        revision: grant.revision,
        sourceAppId: input.employee.sourceAppId,
        targetAppId: input.targetAppId,
      },
    });
    return projection;
  };

  async grant(
    actor: { tenantId: string; membershipId: string },
    input: {
      sourceAppId: string;
      targetAppId: string;
      employeeIds: string[];
      targetRoles: string[];
      expiresAt: string;
    },
  ): Promise<string> {
    if (
      input.sourceAppId === input.targetAppId ||
      input.employeeIds.length === 0 ||
      input.targetRoles.length === 0 ||
      !Number.isFinite(Date.parse(input.expiresAt)) ||
      Date.parse(input.expiresAt) <= Date.now()
    ) {
      throw new UnprocessableEntityException('Invalid employee read grant.');
    }
    const sourceAccess = await this.authorization.requirePermission(
      {
        tenantId: actor.tenantId,
        applicationId: input.sourceAppId,
        membershipId: actor.membershipId,
      },
      'hr.employees.employees.update',
    );
    if (
      !sourceAccess.roleCodes.some((role) =>
        ['publisher', 'tenant_admin'].includes(role),
      )
    ) {
      throw new ForbiddenException('Source owner approval required.');
    }
    await this.authorization.requireApplication(
      actor.tenantId,
      input.targetAppId,
    );
    const payrollTarget = await this.pool.query<{ enabled: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM (
           SELECT definition FROM application_versions
           WHERE tenant_id=$1 AND application_id=$2 AND status='published'
           ORDER BY version DESC LIMIT 1
         ) published
         WHERE definition->'features' @> '[{"id":"hr.payroll"}]'::jsonb
       ) AS enabled`,
      [actor.tenantId, input.targetAppId],
    );
    for (const employeeId of input.employeeIds) {
      await this.employees.get({
        tenantId: actor.tenantId,
        applicationId: input.sourceAppId,
        employeeId,
      });
    }
    const result = await this.pool.query<{ id: string }>(
      `INSERT INTO hr_employee_read_grants
        (tenant_id, source_application_id, target_application_id,
         record_ids, fields, target_roles, expires_at,
         created_by_membership_id)
       VALUES ($1,$2,$3,$4::uuid[],$5::text[],$6::text[],$7,$8)
       RETURNING id`,
      [
        actor.tenantId,
        input.sourceAppId,
        input.targetAppId,
        input.employeeIds,
        [
          ...fieldsRequired,
          ...(payrollTarget.rows[0]?.enabled ? payrollIdentityFields : []),
        ],
        input.targetRoles,
        input.expiresAt,
        actor.membershipId,
      ],
    );
    return result.rows[0].id;
  }

  async revoke(
    actor: { tenantId: string; membershipId: string },
    sourceAppId: string,
    grantId: string,
    expectedRevision: number,
  ): Promise<void> {
    const current = await this.pool.query<{
      source_application_id: string;
    }>(
      `SELECT source_application_id FROM hr_employee_read_grants
       WHERE tenant_id=$1 AND source_application_id=$2 AND id=$3`,
      [actor.tenantId, sourceAppId, grantId],
    );
    if (!current.rows[0]) throw new NotFoundException('Grant not found.');
    const access = await this.authorization.requirePermission(
      {
        tenantId: actor.tenantId,
        applicationId: current.rows[0].source_application_id,
        membershipId: actor.membershipId,
      },
      'hr.employees.employees.update',
    );
    if (
      !access.roleCodes.some((role) =>
        ['publisher', 'tenant_admin'].includes(role),
      )
    ) {
      throw new ForbiddenException('Source owner approval required.');
    }
    const changed = await this.pool.query(
      `UPDATE hr_employee_read_grants
       SET status='revoked', revision=revision+1,
           revoked_by_membership_id=$4, revoked_at=now()
       WHERE tenant_id=$1 AND id=$2 AND revision=$3 AND status='active'
       RETURNING id`,
      [actor.tenantId, grantId, expectedRevision, actor.membershipId],
    );
    if (changed.rowCount !== 1) {
      throw new ConflictException('Grant revision changed or already revoked.');
    }
  }
}
