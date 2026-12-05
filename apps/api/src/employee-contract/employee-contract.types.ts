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

export const EMPLOYEE_DATA_CONTRACT_SCHEMA_VERSION = '1.0' as const;

export type EmployeeEmploymentStatus =
  'active' | 'on_leave' | 'suspended' | 'terminated';

export type EmployeeApprovalState = 'approved' | 'pending' | 'revoked';

export interface EmployeeRef {
  readonly sourceAppId: string;
  readonly sourceRecordId: string;
}

export interface EmployeeAccountRef {
  readonly userId: string;
  readonly membershipId: string;
}

export interface EmployeeApproverRef {
  readonly employeeRecordId: string;
  readonly membershipId: string | null;
}

export interface EmployeeContractProvenance {
  readonly sourceAppId: string;
  readonly sourceRecordId: string;
  readonly sourceVersion: number;
  readonly sourceRevision: number;
  readonly schemaVersion: string;
  readonly effectiveAt: string;
  readonly recordedAt: string;
  readonly approvalState: EmployeeApprovalState;
  readonly grantId: string | null;
  readonly requestId: string;
}

/** Minimal, non-sensitive Employee read contract for downstream apps. */
export interface EmployeeDataContract {
  readonly contractSchemaVersion: typeof EMPLOYEE_DATA_CONTRACT_SCHEMA_VERSION;
  readonly employeeRef: EmployeeRef;
  readonly employeeCode: string;
  readonly accountRef: EmployeeAccountRef | null;
  readonly approverRef: EmployeeApproverRef | null;
  readonly employmentStatus: EmployeeEmploymentStatus;
  readonly effectiveFrom: string;
  readonly effectiveTo: string | null;
  readonly departmentRef: string | null;
  readonly positionRef: string | null;
  readonly provenance: EmployeeContractProvenance;
}

export interface EmployeeContractReadScope {
  readonly tenantId: string;
  readonly sourceAppId: string;
  readonly targetAppId: string;
  readonly membershipId: string;
  readonly purpose: 'attendance' | 'payroll' | 'directory';
  readonly asOf: string;
  readonly grantId: string;
  readonly requestId: string;
}

export interface EmployeeContractReadRequest extends EmployeeContractReadScope {
  readonly employeeRecordId?: string;
}

export interface EmployeeContractProvider {
  read(
    request: EmployeeContractReadRequest,
  ): Promise<readonly EmployeeDataContract[]>;
}
