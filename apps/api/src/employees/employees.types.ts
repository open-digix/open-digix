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

export type EmployeeStatus = 'active' | 'on_leave' | 'suspended' | 'terminated';

export interface EmployeeRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly applicationId: string;
  /** Optional provenance; ownership is tenantId + applicationId. */
  readonly applicationVersionId: string | null;
  readonly employeeCode: string;
  readonly fullName: string;
  readonly workEmail: string | null;
  readonly workPhone: string | null;
  readonly departmentRef: string | null;
  readonly positionRef: string | null;
  readonly accountMembershipId: string | null;
  readonly accountUserId: string | null;
  readonly approverMembershipId: string | null;
  readonly employmentStatus: EmployeeStatus;
  readonly effectiveFrom: Date;
  readonly effectiveTo: Date | null;
  readonly createdByMembershipId: string;
  readonly lockVersion: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface EmployeeListCursor {
  readonly createdAt: string;
  readonly id: string;
}

export interface EmployeeListResult {
  readonly items: readonly EmployeeRecord[];
  readonly nextCursor: string | null;
}

export interface EmployeeAssignment {
  readonly id: string;
  readonly tenantId: string;
  readonly applicationId: string;
  readonly employeeId: string;
  readonly departmentRef: string | null;
  readonly positionRef: string | null;
  readonly effectiveFrom: Date;
  readonly effectiveTo: Date | null;
  readonly createdByMembershipId: string;
  readonly createdAt: Date;
}

export type EmployeeMembershipLinkStatus =
  'pending' | 'linked' | 'failed' | 'revoked';

export interface EmployeeMembershipLink {
  readonly id: string;
  readonly tenantId: string;
  readonly applicationId: string;
  readonly employeeId: string;
  readonly membershipId: string;
  readonly status: EmployeeMembershipLinkStatus;
  readonly failureCode: string | null;
  readonly linkedAt: Date | null;
  readonly revokedAt: Date | null;
  readonly createdByMembershipId: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface EmployeeHistory {
  readonly assignments: readonly EmployeeAssignment[];
  readonly membershipLinks: readonly EmployeeMembershipLink[];
}
