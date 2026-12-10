/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
