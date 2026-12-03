import type { Pool } from 'pg';
import type { AiScope } from './ai.types';
import { AiSourceGrantRepository } from './ai-source-grant.repository';

describe('AiSourceGrantRepository', () => {
  const scope: AiScope = {
    tenantId: 'tenant-a',
    applicationId: 'target-app',
    applicationVersionId: 'target-version',
    membershipId: 'member-a',
  };

  it('fails closed until material IDs can be linked to AI file records', async () => {
    const query = jest.fn().mockResolvedValue({
      rows: [
        {
          source_id: 'source-1',
          source_version: 2,
          source_auth_revision: 4,
          owner_application_id: 'source-app',
          policy_stamp: 'policy',
        },
      ],
    });
    const repository = new AiSourceGrantRepository({
      query,
    } as unknown as Pool);

    await expect(repository.findEligible(scope, ['source-1'])).resolves.toEqual(
      [],
    );
    expect(query).not.toHaveBeenCalled();
  });

  it('does not query when no source was requested', async () => {
    const query = jest.fn();
    const repository = new AiSourceGrantRepository({
      query,
    } as unknown as Pool);

    await expect(repository.findEligible(scope, [])).resolves.toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it('does not discover shared sources while the mapping is unverified', async () => {
    const query = jest.fn().mockResolvedValue({
      rows: [
        {
          source_id: 'source-1',
          source_version: 1,
          source_auth_revision: 2,
          owner_application_id: 'source-app',
          policy_stamp: 'live',
        },
      ],
    });
    const repository = new AiSourceGrantRepository({
      query,
    } as unknown as Pool);
    await expect(repository.findEligible(scope, null)).resolves.toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it('does not recreate a revoked grant with the same identity', async () => {
    const query = jest.fn().mockResolvedValue({
      rows: [{ status: 'revoked' }],
    });
    const repository = new AiSourceGrantRepository({
      query,
    } as unknown as Pool);
    const writer = { query } as never;

    await expect(
      repository.create(writer, {
        tenantId: 'tenant-a',
        sourceApplicationId: 'source-app',
        sourceId: 'source-a',
        targetApplicationId: 'target-app',
        targetApplicationVersionId: 'target-version',
        appShareId: 'share-a',
        membershipId: 'member-a',
      }),
    ).rejects.toThrow('AI_SOURCE_GRANT_REVOKED');
    expect(query).toHaveBeenCalledTimes(1);
  });
});
