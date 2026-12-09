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
import { RuntimeRepository } from './runtime.repository';

describe('RuntimeRepository', () => {
  it('lists only the latest published runtime per app for an active membership', async () => {
    const query = jest.fn().mockResolvedValue({
      rows: [
        {
          application_id: 'app-a',
          app_key: 'nhan-su',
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
        appKey: 'nhan-su',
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
    expect(queryText).toContain('a.app_key');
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
