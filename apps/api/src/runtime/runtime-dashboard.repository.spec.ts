/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
