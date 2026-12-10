/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
