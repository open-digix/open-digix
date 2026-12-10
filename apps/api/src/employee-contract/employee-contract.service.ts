/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type {
  EmployeeContractProvider,
  EmployeeContractReadRequest,
  EmployeeDataContract,
} from './employee-contract.types';
import { validateEmployeeContractReadScope } from './employee-contract.scope';
import { validateEmployeeDataContract } from './employee-contract.validator';

export class EmployeeContractScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmployeeContractScopeError';
  }
}

/**
 * Fail-closed facade for all downstream Employee reads.
 * A provider still owns database authorization; this facade verifies that its
 * response matches the request scope before data reaches a consumer.
 */
export class EmployeeContractService {
  constructor(private readonly provider: EmployeeContractProvider) {}

  async read(
    request: EmployeeContractReadRequest,
  ): Promise<readonly EmployeeDataContract[]> {
    validateEmployeeContractReadScope(request);
    const contracts = await this.provider.read(request);

    for (const contract of contracts) {
      try {
        validateEmployeeDataContract(contract);
      } catch {
        throw new EmployeeContractScopeError(
          'Employee provider returned an invalid contract.',
        );
      }
      if (!matchesRequestScope(contract, request)) {
        throw new EmployeeContractScopeError(
          'Employee provider returned data outside the requested scope.',
        );
      }
    }

    return contracts;
  }
}

function matchesRequestScope(
  contract: EmployeeDataContract,
  request: EmployeeContractReadRequest,
): boolean {
  const asOf = Date.parse(request.asOf);
  const effectiveFrom = Date.parse(contract.effectiveFrom);
  const effectiveTo = contract.effectiveTo
    ? Date.parse(contract.effectiveTo)
    : Number.POSITIVE_INFINITY;

  return (
    contract.employeeRef.sourceAppId === request.sourceAppId &&
    contract.provenance.sourceAppId === request.sourceAppId &&
    contract.provenance.grantId === request.grantId &&
    contract.provenance.approvalState === 'approved' &&
    (!request.employeeRecordId ||
      contract.employeeRef.sourceRecordId === request.employeeRecordId) &&
    effectiveFrom <= asOf &&
    asOf <= effectiveTo
  );
}
