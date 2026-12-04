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
import {
  AiIndexRepository,
  type SharedSearchChunk,
} from './ai-index.repository';
import type { AiScope, ResolvedSharedSource } from './ai.types';

const scope: AiScope = {
  tenantId: 'tenant-a',
  applicationId: 'target-app',
  applicationVersionId: 'target-version',
  membershipId: 'member-a',
};
const reference: ResolvedSharedSource = {
  sourceId: 'source-a',
  ownerApplicationId: 'owner-app',
  version: 3,
  authRevision: 4,
  policyStamp: 'policy',
};
const chunk: SharedSearchChunk = {
  id: 'chunk-a',
  source_id: reference.sourceId,
  owner_application_id: reference.ownerApplicationId,
  version: reference.version,
  auth_revision: reference.authRevision,
  kind: 'file',
  stored_file_id: 'file-a',
  record_id: 'record-a',
  title: 'Shared record',
  content: 'Shared content',
  score: 0.9,
};

describe('AiIndexRepository shared retrieval', () => {
  const model = { id: 'test-model', dimensions: 2 };

  it('restricts search to resolved sources and discards stale source revisions', async () => {
    const query = jest.fn().mockResolvedValue({
      rows: [chunk, { ...chunk, id: 'stale', auth_revision: 5 }],
    });
    const repository = new AiIndexRepository({ query } as unknown as Pool);

    await expect(
      repository.searchShared(scope, [reference], 'Shared?', model, [1, 0]),
    ).resolves.toEqual([chunk]);
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(params).toEqual([
      scope.tenantId,
      scope.applicationId,
      [reference.sourceId],
      model.id,
      model.dimensions,
      'Shared?',
      '[1,0]',
    ]);
    expect(sql).toContain('s.application_id <> $2');
    expect(sql).toContain('s.id = ANY($3::uuid[])');
    expect(sql).toContain("f.scan_status = 'clean'");
    expect(sql).toContain(
      'r.requester_membership_id = s.selected_by_membership_id',
    );
    expect(sql).toContain(
      'r.application_version_id = s.application_version_id',
    );
    expect(sql).toContain("v.status = 'published'");
    expect(sql).toContain('j.auth_revision = s.auth_revision');
  });

  it('does not query when the resolver found no shared source', async () => {
    const query = jest.fn();
    const repository = new AiIndexRepository({ query } as unknown as Pool);
    await expect(
      repository.searchShared(scope, [], 'Shared?', model),
    ).resolves.toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it('rechecks the exact chunk, source revision, clean file and record', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rowCount: 0 });
    const repository = new AiIndexRepository({ query } as unknown as Pool);
    await expect(repository.isCurrentSharedChunk(scope, chunk)).resolves.toBe(
      true,
    );
    await expect(repository.isCurrentSharedChunk(scope, chunk)).resolves.toBe(
      false,
    );
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(params).toEqual([
      scope.tenantId,
      chunk.owner_application_id,
      chunk.source_id,
      chunk.id,
      chunk.version,
      chunk.auth_revision,
      chunk.record_id,
      chunk.title,
    ]);
    expect(sql).toContain('c.id = $4');
    expect(sql).toContain('s.auth_revision = $6');
    expect(sql).toContain('f.record_id = $7');
    expect(sql).toContain("f.scan_status = 'clean'");
  });
});
