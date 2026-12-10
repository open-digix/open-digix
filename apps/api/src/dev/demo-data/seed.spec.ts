/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { assertDemoDataAllowed, formatDemoDataSummary } from './seed';

describe('demo data seed guard', () => {
  it('requires an explicit local-only opt in', () => {
    expect(() => assertDemoDataAllowed({})).toThrow('DEMO_DATA_ENABLED=true');
  });

  it('blocks production even when explicitly enabled', () => {
    expect(() =>
      assertDemoDataAllowed({
        DEMO_DATA_ENABLED: 'true',
        APP_ENV: 'production',
      }),
    ).toThrow('blocked in production');
  });

  it('formats a concise demo result', () => {
    expect(
      formatDemoDataSummary({
        dryRun: false,
        tenant: 'demo_a',
        application: 'erp-a + crm-a',
        version: 2,
        materials: 3,
        purchaseRequests: 1,
        receipts: 1,
        customers: 1,
        contacts: 1,
        opportunities: 1,
      }),
    ).toContain('materials=3');
  });
});
