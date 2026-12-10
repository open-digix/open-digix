/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { AiScope, ResolvedSharedSource } from './ai.types';
import { AiSourceGrantRepository } from './ai-source-grant.repository';
import { SharedSourceResolverService } from './shared-source.resolver';

const scope: AiScope = {
  tenantId: 'tenant-a',
  applicationId: 'target-app',
  applicationVersionId: 'target-version',
  membershipId: 'member-a',
};

const sourceId = '11111111-1111-4111-8111-111111111111';
const sourceId2 = '22222222-2222-4222-8222-222222222222';
const allowed: ResolvedSharedSource = {
  sourceId,
  version: 1,
  authRevision: 3,
  ownerApplicationId: 'source-app',
  policyStamp: 'source-policy-3',
};

describe('SharedSourceResolverService', () => {
  it('passes only valid, unique source IDs to the live policy repository', async () => {
    const findEligible = jest.fn().mockResolvedValue([allowed]);
    const repository = {
      findEligible,
    } as unknown as AiSourceGrantRepository;
    const resolver = new SharedSourceResolverService(repository);

    await expect(
      resolver.resolve(scope, [sourceId, 'not-a-uuid', sourceId, sourceId2]),
    ).resolves.toEqual([allowed]);
    expect(findEligible).toHaveBeenCalledWith(scope, [sourceId, sourceId2]);
  });

  it('drops a reference when the live grant/share/source policy changed', async () => {
    const findEligible = jest.fn().mockResolvedValue([
      {
        ...allowed,
        policyStamp: 'new-policy-4',
        authRevision: 4,
      },
    ]);
    const repository = {
      findEligible,
    } as unknown as AiSourceGrantRepository;
    const resolver = new SharedSourceResolverService(repository);

    await expect(resolver.recheck(scope, [allowed])).resolves.toEqual([]);
    expect(findEligible).toHaveBeenCalledWith(scope, [sourceId]);
  });

  it('does not allow a live query to add sources not present in the supplied references', async () => {
    const repository = {
      findEligible: jest.fn().mockResolvedValue([
        allowed,
        {
          ...allowed,
          sourceId: sourceId2,
        },
      ]),
    } as unknown as AiSourceGrantRepository;
    const resolver = new SharedSourceResolverService(repository);

    await expect(resolver.recheck(scope, [allowed])).resolves.toEqual([
      allowed,
    ]);
  });
});
