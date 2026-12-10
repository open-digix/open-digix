/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { Pool } from 'pg';
import { RuntimeRepository } from './runtime.repository';

describe('RuntimeRepository', () => {
  it('lists only the latest published runtime per app for an active membership', async () => {
    const query = jest.fn().mockResolvedValue({
      rows: [
        {
          application_id: 'app-a',
          version: 2,
          schema_version: '2.5',
          pinned_catalog_version: 'catalog-v1',
          definition_checksum: 'a'.repeat(64),
          definition: { name: 'ERP app' },
        },
      ],
    });
    const repository = new RuntimeRepository({ query } as unknown as Pool);

    await expect(
      repository.listAccessiblePublished('tenant-a', 'membership-a'),
    ).resolves.toEqual([
      {
        applicationId: 'app-a',
        version: 2,
        schemaVersion: '2.5',
        pinnedCatalogVersion: 'catalog-v1',
        snapshotChecksum: 'a'.repeat(64),
        definition: { name: 'ERP app' },
      },
    ]);

    const [queryText, parameters] = query.mock.calls[0] as [string, unknown[]];
    expect(queryText).toContain("v.status = 'published'");
    expect(queryText).toContain("tm.status = 'active'");
    expect(queryText).not.toContain('app.draft.read');
    expect(parameters).toEqual(['tenant-a', 'membership-a']);
  });

  it('loads the published definition without using the mutable application name', async () => {
    const query = jest.fn().mockResolvedValue({
      rows: [
        {
          application_id: 'app-a',
          version: 1,
          schema_version: '2.5',
          pinned_catalog_version: 'catalog-v1',
          definition_checksum: 'a'.repeat(64),
          definition: { name: 'Published app name' },
        },
      ],
    });
    const repository = new RuntimeRepository({ query } as unknown as Pool);

    await expect(
      repository.findPublished('tenant-a', 'app-a'),
    ).resolves.toEqual({
      applicationId: 'app-a',
      version: 1,
      schemaVersion: '2.5',
      pinnedCatalogVersion: 'catalog-v1',
      snapshotChecksum: 'a'.repeat(64),
      definition: { name: 'Published app name' },
    });
    const [queryText] = query.mock.calls[0] as [string, unknown[]];
    expect(queryText).not.toContain('a.name');
  });
});
