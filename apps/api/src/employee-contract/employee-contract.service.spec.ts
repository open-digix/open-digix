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
import {
  EmployeeContractScopeError,
  EmployeeContractService,
} from './employee-contract.service';

const request: EmployeeContractReadRequest = {
  tenantId: 'tenant-1',
  sourceAppId: 'employee-app',
  targetAppId: 'attendance-app',
  membershipId: 'membership-1',
  purpose: 'attendance',
  asOf: '2026-06-01T00:00:00.000Z',
  grantId: 'grant-1',
  requestId: 'request-1',
};

const contract: EmployeeDataContract = {
  contractSchemaVersion: '1.0',
  employeeRef: { sourceAppId: 'employee-app', sourceRecordId: 'employee-1' },
  employeeCode: 'E-001',
  accountRef: null,
  approverRef: null,
  employmentStatus: 'active',
  effectiveFrom: '2026-01-01T00:00:00.000Z',
  effectiveTo: null,
  departmentRef: 'department-1',
  positionRef: 'position-1',
  provenance: {
    sourceAppId: 'employee-app',
    sourceRecordId: 'employee-1',
    sourceVersion: 3,
    sourceRevision: 4,
    schemaVersion: '2.5',
    effectiveAt: '2026-06-01T00:00:00.000Z',
    recordedAt: '2026-06-01T00:00:00.000Z',
    approvalState: 'approved',
    grantId: 'grant-1',
    requestId: 'request-1',
  },
};

function providerReturning(
  value: readonly EmployeeDataContract[],
): EmployeeContractProvider {
  return { read: () => Promise.resolve(value) };
}

describe('Employee contract service', () => {
  it('returns an approved contract inside the requested effective period', async () => {
    const service = new EmployeeContractService(providerReturning([contract]));

    await expect(service.read(request)).resolves.toEqual([contract]);
  });

  it('supports an exact record read without accepting another record', async () => {
    const service = new EmployeeContractService(providerReturning([contract]));

    await expect(
      service.read({ ...request, employeeRecordId: 'employee-2' }),
    ).rejects.toBeInstanceOf(EmployeeContractScopeError);
  });

  it('rejects a provider response from another app or grant', async () => {
    const service = new EmployeeContractService(
      providerReturning([
        {
          ...contract,
          employeeRef: {
            sourceAppId: 'other-app',
            sourceRecordId: 'employee-1',
          },
          provenance: { ...contract.provenance, grantId: 'other-grant' },
        },
      ]),
    );

    await expect(service.read(request)).rejects.toBeInstanceOf(
      EmployeeContractScopeError,
    );
  });

  it('rejects pending data instead of treating it as an approved snapshot', async () => {
    const service = new EmployeeContractService(
      providerReturning([
        {
          ...contract,
          provenance: { ...contract.provenance, approvalState: 'pending' },
        },
      ]),
    );

    await expect(service.read(request)).rejects.toBeInstanceOf(
      EmployeeContractScopeError,
    );
  });

  it('rejects a record that is not effective at the requested time', async () => {
    const service = new EmployeeContractService(
      providerReturning([
        {
          ...contract,
          effectiveFrom: '2026-07-01T00:00:00.000Z',
        },
      ]),
    );

    await expect(service.read(request)).rejects.toBeInstanceOf(
      EmployeeContractScopeError,
    );
  });
});
