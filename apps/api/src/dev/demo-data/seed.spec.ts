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
