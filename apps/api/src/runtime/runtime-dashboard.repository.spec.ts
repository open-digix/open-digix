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
import { RuntimeDashboardRepository } from './runtime-dashboard.repository';

describe('RuntimeDashboardRepository', () => {
  it('uses only tenant and app parameters for app-wide metrics', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [{ count: '4' }] });
    const repository = new RuntimeDashboardRepository({
      query,
    } as unknown as Pool);

    await expect(
      repository.count(
        {
          tenantId: 'tenant-a',
          applicationId: 'app-a',
          membershipId: 'membership-a',
        },
        'erp.materials',
        'materials',
      ),
    ).resolves.toBe(4);
    expect(query).toHaveBeenCalledWith(expect.any(String), [
      'tenant-a',
      'app-a',
    ]);
  });

  it('uses membership scope for opportunity metrics', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [{ count: '2' }] });
    const repository = new RuntimeDashboardRepository({
      query,
    } as unknown as Pool);

    await expect(
      repository.count(
        {
          tenantId: 'tenant-a',
          applicationId: 'app-a',
          membershipId: 'membership-a',
        },
        'crm.opportunities',
        'opportunities',
      ),
    ).resolves.toBe(2);
    expect(query).toHaveBeenCalledWith(expect.any(String), [
      'tenant-a',
      'app-a',
      'membership-a',
    ]);
  });

  it('fails closed for an unsupported metric binding', async () => {
    const query = jest.fn();
    const repository = new RuntimeDashboardRepository({
      query,
    } as unknown as Pool);

    await expect(
      repository.count(
        {
          tenantId: 'tenant-a',
          applicationId: 'app-a',
          membershipId: 'membership-a',
        },
        'erp.materials',
        'unknown',
      ),
    ).resolves.toBeUndefined();
    expect(query).not.toHaveBeenCalled();
  });
});
