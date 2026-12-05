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

import type { EmployeeContractReadRequest } from './employee-contract.types';

/**
 * Validates the non-negotiable scope of a server-created Employee read.
 * Authorization and grant lookup remain responsibilities of the provider.
 */
export function validateEmployeeContractReadScope(
  request: EmployeeContractReadRequest,
): void {
  required(request.tenantId, 'tenantId');
  required(request.sourceAppId, 'sourceAppId');
  required(request.targetAppId, 'targetAppId');
  required(request.membershipId, 'membershipId');
  required(request.grantId, 'grantId');
  required(request.requestId, 'requestId');

  if (request.sourceAppId === request.targetAppId) {
    throw new Error('Employee source and target applications must differ.');
  }
  if (!['attendance', 'payroll', 'directory'].includes(request.purpose)) {
    throw new Error('Employee contract read purpose is not supported.');
  }
  requireIsoTimestamp(request.asOf, 'asOf');
  if (request.employeeRecordId !== undefined) {
    required(request.employeeRecordId, 'employeeRecordId');
  }
}

function required(value: string | undefined, field: string): void {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Employee contract read field ${field} is required.`);
  }
}

function requireIsoTimestamp(value: string, field: string): void {
  if (
    typeof value !== 'string' ||
    Number.isNaN(Date.parse(value)) ||
    !value.includes('T')
  ) {
    throw new Error(
      `Employee contract read field ${field} must be an ISO timestamp.`,
    );
  }
}
