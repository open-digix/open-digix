/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { EmployeeContractReadRequest } from './employee-contract.types';
import { validateEmployeeContractReadScope } from './employee-contract.scope';

const validRequest: EmployeeContractReadRequest = {
  tenantId: 'tenant-1',
  sourceAppId: 'employee-app',
  targetAppId: 'attendance-app',
  membershipId: 'membership-1',
  purpose: 'attendance',
  asOf: '2026-12-06T08:00:00.000Z',
  grantId: 'grant-1',
  requestId: 'request-1',
};

describe('Employee contract read scope', () => {
  it('accepts a server-scoped cross-app request', () => {
    expect(() => validateEmployeeContractReadScope(validRequest)).not.toThrow();
  });

  it('rejects a request that tries to read the same app', () => {
    expect(() =>
      validateEmployeeContractReadScope({
        ...validRequest,
        targetAppId: validRequest.sourceAppId,
      }),
    ).toThrow('source and target applications must differ');
  });

  it('requires an explicit grant and request trace', () => {
    expect(() =>
      validateEmployeeContractReadScope({ ...validRequest, grantId: '' }),
    ).toThrow('grantId');
    expect(() =>
      validateEmployeeContractReadScope({ ...validRequest, requestId: '' }),
    ).toThrow('requestId');
  });

  it('rejects an invalid effective time', () => {
    expect(() =>
      validateEmployeeContractReadScope({ ...validRequest, asOf: 'today' }),
    ).toThrow('asOf');
  });
});
