import type { Pool } from 'pg';
import { RuntimeRepository } from './runtime.repository';

describe('RuntimeRepository', () => {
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
