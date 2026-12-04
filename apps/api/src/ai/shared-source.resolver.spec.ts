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
