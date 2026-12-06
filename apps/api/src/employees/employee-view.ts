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

import type {
  EmployeeAssignment,
  EmployeeHistory,
  EmployeeMembershipLink,
  EmployeeRecord,
} from './employees.types';

export type EmployeeReadVisibility = 'full' | 'self' | 'manager';

/**
 * The runtime projection intentionally excludes tenant/app/version IDs,
 * membership IDs and audit metadata. Those fields are needed by the source
 * service, but are not part of the self/manager Employee contract.
 */
export interface EmployeeRecordProjection {
  readonly id: string;
  readonly employeeCode: string;
  readonly fullName: string;
  readonly workEmail: string | null;
  readonly workPhone: string | null;
  readonly departmentRef: string | null;
  readonly positionRef: string | null;
  readonly employmentStatus: EmployeeRecord['employmentStatus'];
  readonly effectiveFrom: Date;
  readonly effectiveTo: Date | null;
  readonly accountLinked: boolean;
  readonly visibility: Exclude<EmployeeReadVisibility, 'full'>;
}

export interface EmployeeHistoryProjection {
  readonly assignments: readonly Pick<
    EmployeeAssignment,
    'departmentRef' | 'positionRef' | 'effectiveFrom' | 'effectiveTo'
  >[];
  readonly membershipLinks: readonly Pick<
    EmployeeMembershipLink,
    'status' | 'linkedAt' | 'revokedAt'
  >[];
}

export type EmployeeReadResponse = EmployeeRecord | EmployeeRecordProjection;
export type EmployeeHistoryResponse =
  EmployeeHistory | EmployeeHistoryProjection;
export interface EmployeeListResponse {
  readonly items: readonly EmployeeReadResponse[];
  readonly nextCursor: string | null;
}

export function isFullEmployeeAccess(
  roleCodes: readonly string[],
  permissions: readonly string[],
): boolean {
  return (
    permissions.includes('hr.employees.employees.update') ||
    roleCodes.some((role) =>
      ['hr_manager', 'tenant_admin', 'publisher'].includes(role),
    )
  );
}

export function resolveEmployeeVisibility(
  employee: Pick<
    EmployeeRecord,
    'accountMembershipId' | 'approverMembershipId'
  >,
  actorMembershipId: string,
): Exclude<EmployeeReadVisibility, 'full'> | null {
  if (employee.accountMembershipId === actorMembershipId) return 'self';
  if (employee.approverMembershipId === actorMembershipId) return 'manager';
  return null;
}

export function projectEmployee(
  employee: EmployeeRecord,
  visibility: Exclude<EmployeeReadVisibility, 'full'>,
): EmployeeRecordProjection {
  return {
    id: employee.id,
    employeeCode: employee.employeeCode,
    fullName: employee.fullName,
    workEmail: employee.workEmail,
    workPhone: employee.workPhone,
    departmentRef: employee.departmentRef,
    positionRef: employee.positionRef,
    employmentStatus: employee.employmentStatus,
    effectiveFrom: employee.effectiveFrom,
    effectiveTo: employee.effectiveTo,
    accountLinked: employee.accountMembershipId !== null,
    visibility,
  };
}

export function projectEmployeeHistory(
  history: EmployeeHistory,
): EmployeeHistoryProjection {
  return {
    assignments: history.assignments.map(
      ({ departmentRef, positionRef, effectiveFrom, effectiveTo }) => ({
        departmentRef,
        positionRef,
        effectiveFrom,
        effectiveTo,
      }),
    ),
    membershipLinks: history.membershipLinks.map(
      ({ status, linkedAt, revokedAt }) => ({ status, linkedAt, revokedAt }),
    ),
  };
}
