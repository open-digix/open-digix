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

import type { Pool } from 'pg';
import type { AppAuthorizationService } from '../identity/app-authorization.service';
import {
  classifyRuntimeDomains,
  RuntimeAiContextProvider,
} from './runtime-ai-context.provider';

describe('RuntimeAiContextProvider CRM & TC-HPDI-03', () => {
  it('classifies Vietnamese CRM questions into customers, contacts, opportunities', () => {
    expect(classifyRuntimeDomains('Danh sách khách hàng và liên hệ')).toEqual(
      expect.arrayContaining(['customers', 'contacts']),
    );
    expect(classifyRuntimeDomains('Pipeline cơ hội bán hàng hiện tại')).toEqual(
      expect.arrayContaining(['opportunities']),
    );
  });

  it('TC-HPDI-03: does not leak CRM data when querying an ERP application', async () => {
    const query = jest.fn((sql: string) => {
      if (sql.includes('FROM application_versions')) {
        return Promise.resolve({
          rows: [
            {
              version: 1,
              definition: {
                features: [{ id: 'erp.materials', version: 1 }],
              },
            },
          ],
        });
      }
      return Promise.resolve({ rows: [] });
    });
    const authorization = {
      requirePermission: jest.fn(() => Promise.resolve(undefined)),
    } as unknown as AppAuthorizationService;

    const provider = new RuntimeAiContextProvider(
      { query } as unknown as Pool,
      authorization,
    );

    const evidence = await provider.resolve(
      {
        tenantId: 't-1',
        applicationId: 'erp-app-1',
        applicationVersionId: 'ver-1',
        membershipId: 'm-1',
      },
      'Cho xem danh sách khách hàng và cơ hội bán hàng',
    );

    expect(evidence).toEqual([]);
    // Ensure no CRM tables were queried on the ERP app
    const sqlCalls = query.mock.calls.map((c) => String(c[0]));
    expect(sqlCalls.some((s) => s.includes('FROM customers'))).toBe(false);
    expect(sqlCalls.some((s) => s.includes('FROM opportunities'))).toBe(false);
  });

  it('TC-HPDI-03: resolves CRM opportunities & customers only when permitted in CRM app', async () => {
    const query = jest.fn((sql: string) => {
      if (sql.includes('FROM application_versions')) {
        return Promise.resolve({
          rows: [
            {
              version: 1,
              definition: {
                features: [
                  { id: 'crm.customers', version: 1 },
                  { id: 'crm.opportunities', version: 1 },
                ],
              },
            },
          ],
        });
      }
      if (sql.includes('FROM customers')) {
        return Promise.resolve({
          rows: [{ customer_code: 'KH-01', name: 'Công ty ABC' }],
        });
      }
      if (sql.includes('FROM opportunities o')) {
        return Promise.resolve({
          rows: [
            {
              id: 'opp-1',
              name: 'Hợp đồng Q3',
              stage: 'proposal',
              lock_version: 2,
              customer_name: 'Công ty ABC',
            },
          ],
        });
      }
      return Promise.resolve({ rows: [] });
    });
    const authorization = {
      requirePermission: jest.fn(() => Promise.resolve(undefined)),
    } as unknown as AppAuthorizationService;

    const provider = new RuntimeAiContextProvider(
      { query } as unknown as Pool,
      authorization,
    );

    const evidence = await provider.resolve(
      {
        tenantId: 't-1',
        applicationId: 'crm-app-1',
        applicationVersionId: 'ver-1',
        membershipId: 'm-1',
      },
      'Cho xem khách hàng và cơ hội bán hàng',
    );

    expect(evidence).toHaveLength(2);
    expect(evidence[0].title).toContain('Dữ liệu CRM');
    expect(evidence.map((e) => e.domain)).toEqual(
      expect.arrayContaining(['customers', 'opportunities']),
    );
  });
});
