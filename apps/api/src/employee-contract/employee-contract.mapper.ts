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
  EmployeeApprovalState,
  EmployeeContractProvenance,
  EmployeeDataContract,
  EmployeeEmploymentStatus,
} from './employee-contract.types';
import { validateEmployeeDataContract } from './employee-contract.validator';

export interface EmployeeSourceRecord {
  readonly sourceAppId: string;
  readonly sourceRecordId: string;
  readonly sourceVersion: number;
  readonly sourceRevision: number;
  readonly schemaVersion: string;
  readonly recordedAt: string;
  readonly data: unknown;
}

export interface EmployeeContractMappingContext {
  readonly effectiveAt: string;
  readonly approvalState: EmployeeApprovalState;
  readonly grantId: string | null;
  readonly requestId: string;
}

/**
 * Maps the allow-listed Employee source fields into the cross-app contract.
 * Sensitive Odoo fields are deliberately not read or copied here.
 */
export function mapEmployeeSourceRecord(
  source: EmployeeSourceRecord,
  context: EmployeeContractMappingContext,
): EmployeeDataContract {
  const data = asObject(source.data);
  const contract: EmployeeDataContract = {
    contractSchemaVersion: '1.0',
    employeeRef: {
      sourceAppId: source.sourceAppId,
      sourceRecordId: source.sourceRecordId,
    },
    employeeCode: requiredString(data.employee_code, 'employee_code'),
    accountRef: mapAccountRef(data.account_ref),
    approverRef: mapApproverRef(data.approver_ref),
    employmentStatus: requiredEnum(
      data.employment_status,
      ['active', 'on_leave', 'suspended', 'terminated'],
      'employment_status',
    ) as EmployeeEmploymentStatus,
    effectiveFrom: requiredString(data.effective_from, 'effective_from'),
    effectiveTo: nullableString(data.effective_to),
    departmentRef: nullableString(data.department_ref),
    positionRef: nullableString(data.position_ref),
    provenance: {
      sourceAppId: source.sourceAppId,
      sourceRecordId: source.sourceRecordId,
      sourceVersion: source.sourceVersion,
      sourceRevision: source.sourceRevision,
      schemaVersion: source.schemaVersion,
      effectiveAt: context.effectiveAt,
      recordedAt: source.recordedAt,
      approvalState: context.approvalState,
      grantId: context.grantId,
      requestId: context.requestId,
    } satisfies EmployeeContractProvenance,
  };

  validateEmployeeDataContract(contract);
  return contract;
}

function mapAccountRef(value: unknown): EmployeeDataContract['accountRef'] {
  if (value === null || value === undefined) return null;
  const object = asObject(value);
  return {
    userId: requiredString(object.user_id, 'account_ref.user_id'),
    membershipId: requiredString(
      object.membership_id,
      'account_ref.membership_id',
    ),
  };
}

function mapApproverRef(value: unknown): EmployeeDataContract['approverRef'] {
  if (value === null || value === undefined) return null;
  const object = asObject(value);
  return {
    employeeRecordId: requiredString(
      object.employee_record_id,
      'approver_ref.employee_record_id',
    ),
    membershipId: nullableString(object.membership_id),
  };
}

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Employee source data must be an object.');
  }
  return value as Record<string, unknown>;
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Employee field ${field} must be a non-empty string.`);
  }
  return value.trim();
}

function nullableString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return requiredString(value, 'nullable employee field');
}

function requiredEnum(
  value: unknown,
  allowed: readonly string[],
  field: string,
): string {
  const normalized = requiredString(value, field);
  if (!allowed.includes(normalized)) {
    throw new Error(`Employee field ${field} has an unsupported value.`);
  }
  return normalized;
}
