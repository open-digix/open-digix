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
  EmployeeDataContract,
  EmployeeEmploymentStatus,
} from './employee-contract.types';

const EMPLOYMENT_STATUSES: readonly EmployeeEmploymentStatus[] = [
  'active',
  'on_leave',
  'suspended',
  'terminated',
];

export function validateEmployeeDataContract(
  value: EmployeeDataContract,
): asserts value is EmployeeDataContract {
  requireNonEmpty(value.contractSchemaVersion, 'contractSchemaVersion');
  requireNonEmpty(value.employeeRef.sourceAppId, 'employeeRef.sourceAppId');
  requireNonEmpty(
    value.employeeRef.sourceRecordId,
    'employeeRef.sourceRecordId',
  );
  requireNonEmpty(value.employeeCode, 'employeeCode');

  if (value.accountRef) {
    requireNonEmpty(value.accountRef.userId, 'accountRef.userId');
    requireNonEmpty(value.accountRef.membershipId, 'accountRef.membershipId');
  }
  if (value.approverRef) {
    requireNonEmpty(
      value.approverRef.employeeRecordId,
      'approverRef.employeeRecordId',
    );
    if (value.approverRef.membershipId !== null) {
      requireNonEmpty(
        value.approverRef.membershipId,
        'approverRef.membershipId',
      );
    }
  }

  if (!EMPLOYMENT_STATUSES.includes(value.employmentStatus)) {
    throw new Error('Employee employmentStatus is not supported.');
  }
  requireIsoDate(value.effectiveFrom, 'effectiveFrom');
  if (value.effectiveTo !== null) {
    requireIsoDate(value.effectiveTo, 'effectiveTo');
    if (Date.parse(value.effectiveTo) < Date.parse(value.effectiveFrom)) {
      throw new Error('Employee effectiveTo cannot be before effectiveFrom.');
    }
  }
  validateProvenance(value);
}

function validateProvenance(value: EmployeeDataContract): void {
  const provenance = value.provenance;
  if (provenance.sourceAppId !== value.employeeRef.sourceAppId) {
    throw new Error(
      'Employee provenance sourceAppId must match employeeRef sourceAppId.',
    );
  }
  if (provenance.sourceRecordId !== value.employeeRef.sourceRecordId) {
    throw new Error(
      'Employee provenance sourceRecordId must match employeeRef sourceRecordId.',
    );
  }
  requireNonEmpty(provenance.sourceAppId, 'provenance.sourceAppId');
  requireNonEmpty(provenance.sourceRecordId, 'provenance.sourceRecordId');
  requirePositiveInteger(provenance.sourceVersion, 'provenance.sourceVersion');
  requirePositiveInteger(
    provenance.sourceRevision,
    'provenance.sourceRevision',
  );
  requireNonEmpty(provenance.schemaVersion, 'provenance.schemaVersion');
  requireIsoDate(provenance.effectiveAt, 'provenance.effectiveAt');
  requireIsoDate(provenance.recordedAt, 'provenance.recordedAt');
  requireNonEmpty(provenance.requestId, 'provenance.requestId');
  if (provenance.grantId !== null) {
    requireNonEmpty(provenance.grantId, 'provenance.grantId');
  }
}

function requireNonEmpty(value: string, field: string): void {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Employee contract field ${field} is required.`);
  }
}

function requirePositiveInteger(value: number, field: string): void {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`Employee contract field ${field} must be positive.`);
  }
}

function requireIsoDate(value: string, field: string): void {
  if (
    typeof value !== 'string' ||
    Number.isNaN(Date.parse(value)) ||
    !value.includes('T')
  ) {
    throw new Error(
      `Employee contract field ${field} must be an ISO timestamp.`,
    );
  }
}
