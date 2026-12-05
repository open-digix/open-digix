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
