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

import type { EmployeeDataContract } from './employee-contract.types';
import { validateEmployeeDataContract } from './employee-contract.validator';

const validContract: EmployeeDataContract = {
  contractSchemaVersion: '1.0',
  employeeRef: { sourceAppId: 'employee-app', sourceRecordId: 'employee-1' },
  employeeCode: 'E-001',
  accountRef: null,
  approverRef: null,
  employmentStatus: 'active',
  effectiveFrom: '2026-01-01T00:00:00.000Z',
  effectiveTo: null,
  departmentRef: null,
  positionRef: null,
  provenance: {
    sourceAppId: 'employee-app',
    sourceRecordId: 'employee-1',
    sourceVersion: 1,
    sourceRevision: 1,
    schemaVersion: '2.5',
    effectiveAt: '2026-01-01T00:00:00.000Z',
    recordedAt: '2026-01-01T00:00:00.000Z',
    approvalState: 'approved',
    grantId: null,
    requestId: 'request-1',
  },
};

describe('Employee data contract validator', () => {
  it('accepts the minimal versioned contract', () => {
    expect(() => validateEmployeeDataContract(validContract)).not.toThrow();
  });

  it('rejects an effective period that runs backwards', () => {
    expect(() =>
      validateEmployeeDataContract({
        ...validContract,
        effectiveTo: '2025-12-31T23:59:59.000Z',
      }),
    ).toThrow('effectiveTo cannot be before effectiveFrom');
  });

  it('rejects a missing provenance request id', () => {
    expect(() =>
      validateEmployeeDataContract({
        ...validContract,
        provenance: { ...validContract.provenance, requestId: '' },
      }),
    ).toThrow('provenance.requestId');
  });

  it('rejects provenance that points to another source record', () => {
    expect(() =>
      validateEmployeeDataContract({
        ...validContract,
        provenance: {
          ...validContract.provenance,
          sourceRecordId: 'another-employee',
        },
      }),
    ).toThrow('sourceRecordId must match employeeRef sourceRecordId');
  });
});
