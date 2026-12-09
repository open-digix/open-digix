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

import { NotFoundException } from '@nestjs/common';
import type { EmployeeProjection, EmployeeRef } from './attendance.types';
import type { EmployeeProjectionSource } from './attendance.source';

/**
 * C2 must return only this field-scoped read projection, not an EmployeeRecord
 * with PII. It owns role checks, grant/revision lookup, and access audit.
 */
export interface SharedEmployeeFields {
  ref: EmployeeRef;
  accountMembershipId: string | null;
  approverMembershipId: string | null;
  employmentStatus: 'active' | 'on_leave' | 'suspended' | 'terminated';
  effectiveFrom: string;
  effectiveTo: string | null;
  lockVersion: number;
  departmentRef: string | null;
  positionRef: string | null;
}

export interface EmployeeReadGrant {
  id: string;
  revision: number;
  tenantId: string;
  sourceAppId: string;
  targetAppId: string;
  status: 'active' | 'revoked';
  resourceType: 'employees';
  allowedActions: readonly string[];
  /** C2 must authorize actor roles before returning this grant. */
  actorAuthorized: boolean;
  recordIds: readonly string[];
  fields: readonly string[];
  expiresAt: string | null;
}

type ReadInput = {
  targetAppId: string;
  actorMembershipId: string;
  employee: EmployeeRef;
  at: string;
};

/**
 * Integration-only C2 port: implementations must check current tenant/app,
 * target role and record scope, return minimal fields, and audit access.
 * Never implement this by joining an Employee table from Attendance.
 */
export interface C2EmployeeReadPort {
  selfEmployeeRef?(input: {
    tenantId: string;
    targetAppId: string;
    actorMembershipId: string;
  }): Promise<EmployeeRef | null>;
  currentGrant(this: void, input: ReadInput): Promise<EmployeeReadGrant | null>;
  readProjection(
    this: void,
    input: ReadInput & {
      grantId: string;
      grantRevision: number;
    },
  ): Promise<SharedEmployeeFields | null>;
}

const requiredFields = [
  'accountMembershipId',
  'approverMembershipId',
  'employmentStatus',
  'effectiveFrom',
  'effectiveTo',
  'lockVersion',
  'departmentRef',
  'positionRef',
] as const;

function denied(): never {
  throw new NotFoundException({
    error: {
      code: 'EMPLOYEE_SHARE_NOT_FOUND',
      message: 'Employee projection is not shared with this application.',
    },
  });
}

function validGrant(
  grant: EmployeeReadGrant | null,
  input: ReadInput,
): grant is EmployeeReadGrant {
  return (
    grant !== null &&
    grant.status === 'active' &&
    grant.actorAuthorized === true &&
    grant.tenantId === input.employee.tenantId &&
    grant.sourceAppId === input.employee.sourceAppId &&
    grant.targetAppId === input.targetAppId &&
    (grant.sourceAppId !== grant.targetAppId ||
      grant.id === grant.targetAppId) &&
    grant.resourceType === 'employees' &&
    grant.allowedActions.includes('read') &&
    grant.recordIds.includes(input.employee.employeeId) &&
    Number.isSafeInteger(grant.revision) &&
    grant.revision > 0 &&
    requiredFields.every((field) => grant.fields.includes(field)) &&
    (grant.expiresAt === null ||
      (Number.isFinite(Date.parse(grant.expiresAt)) &&
        Date.parse(grant.expiresAt) > Date.now()))
  );
}

/**
 * Registered through HrEmployeeReadService when the Attendance runtime is on.
 * Same-app reads use the application ID as a local marker; cross-app reads
 * still require a revocable, field-scoped grant.
 */
export class C2EmployeeProjectionSource implements EmployeeProjectionSource {
  constructor(private readonly c2: C2EmployeeReadPort) {}

  selfEmployeeRef(input: {
    tenantId: string;
    targetAppId: string;
    actorMembershipId: string;
  }): Promise<EmployeeRef | null> {
    return this.c2.selfEmployeeRef?.(input) ?? Promise.resolve(null);
  }

  async resolve(input: ReadInput): Promise<EmployeeProjection> {
    const grant = await this.c2.currentGrant(input);
    if (!validGrant(grant, input)) return denied();
    const fields = await this.c2.readProjection({
      ...input,
      grantId: grant.id,
      grantRevision: grant.revision,
    });
    // Do not return a cached projection after revoke or a grant revision
    // change while the source read was in flight.
    const current = await this.c2.currentGrant(input);
    if (
      !validGrant(current, input) ||
      current.id !== grant.id ||
      current.revision !== grant.revision ||
      !fields ||
      fields.ref.tenantId !== input.employee.tenantId ||
      fields.ref.sourceAppId !== input.employee.sourceAppId ||
      fields.ref.employeeId !== input.employee.employeeId ||
      !Number.isSafeInteger(fields.lockVersion) ||
      fields.lockVersion < 1
    ) {
      return denied();
    }
    return {
      ref: fields.ref,
      membershipId: fields.accountMembershipId,
      approverMembershipId: fields.approverMembershipId,
      status: fields.employmentStatus === 'active' ? 'active' : 'inactive',
      effectiveFrom: fields.effectiveFrom,
      effectiveTo: fields.effectiveTo,
      sourceVersion: fields.lockVersion,
      grantId: current.id,
      departmentRef: fields.departmentRef,
    };
  }
}
