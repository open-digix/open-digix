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
import type { AiScope } from './ai.types';
import { AiSourceGrantRepository } from './ai-source-grant.repository';

describe('AiSourceGrantRepository', () => {
  const scope: AiScope = {
    tenantId: 'tenant-a',
    applicationId: 'target-app',
    applicationVersionId: 'target-version',
    membershipId: 'member-a',
  };

  it('discovers only explicitly linked materials in the live share scope', async () => {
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
      [
        {
          sourceId: 'source-1',
          version: 2,
          authRevision: 4,
          ownerApplicationId: 'source-app',
          policyStamp: 'policy',
        },
      ],
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('JOIN ai_material_source_links link'),
      [
        scope.tenantId,
        scope.applicationId,
        scope.applicationVersionId,
        scope.membershipId,
        ['source-1'],
      ],
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('shared_record.record_id = link.material_id'),
      expect.any(Array),
    );
  });

  it('does not query when no source was requested', async () => {
    const query = jest.fn();
    const repository = new AiSourceGrantRepository({
      query,
    } as unknown as Pool);

    await expect(repository.findEligible(scope, [])).resolves.toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it('discovers eligible sources for the target app without trusting a client source ID', async () => {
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
    await expect(repository.findEligible(scope, null)).resolves.toHaveLength(1);
    expect(query).toHaveBeenCalledWith(expect.any(String), [
      scope.tenantId,
      scope.applicationId,
      scope.applicationVersionId,
      scope.membershipId,
      null,
    ]);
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
