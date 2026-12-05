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

  it('lists persisted sources with roles and latest index status', async () => {
    const createdAt = new Date('2026-12-05T10:00:00.000Z');
    const updatedAt = new Date('2026-12-05T10:01:00.000Z');
    const query = jest.fn().mockResolvedValue({
      rows: [
        {
          source_id: 'source-a',
          application_version_id: 'version-a',
          kind: 'published_config',
          version: 2,
          status: 'active',
          auth_revision: 3,
          selected_by_membership_id: 'member-a',
          created_at: createdAt,
          updated_at: updatedAt,
          reader_roles: [{ id: 'role-a', code: 'buyer', name: 'Buyer' }],
          job_status: 'succeeded',
          job_generation: 2,
          job_attempts: 1,
          job_error_code: null,
        },
      ],
    });
    const repository = new AiIndexRepository({ query } as unknown as Pool);

    await expect(
      repository.listSources('tenant-a', 'target-app'),
    ).resolves.toEqual([
      {
        sourceId: 'source-a',
        applicationVersionId: 'version-a',
        kind: 'published_config',
        version: 2,
        status: 'active',
        authRevision: 3,
        selectedByMembershipId: 'member-a',
        createdAt: createdAt.toISOString(),
        updatedAt: updatedAt.toISOString(),
        readerRoles: [{ id: 'role-a', code: 'buyer', name: 'Buyer' }],
        latestJob: {
          status: 'succeeded',
          generation: 2,
          attempts: 1,
          errorCode: null,
        },
      },
    ]);
    const [, params] = query.mock.calls[0] as [string, unknown[]];
    expect(params).toEqual(['tenant-a', 'target-app']);
  });

  it('filters assistant source listings by current reader role and source policy', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [] });
    const repository = new AiIndexRepository({ query } as unknown as Pool);

    await expect(
      repository.listSources('tenant-a', 'target-app', 'member-a'),
    ).resolves.toEqual([]);

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(params).toEqual(['tenant-a', 'target-app', 'member-a']);
    expect(sql).toContain("s.status <> 'revoked'");
    expect(sql).toContain('knowledge_source_roles sr');
    expect(sql).toContain("p.permission = 'app.draft.read'");
    expect(sql).toContain('r.requester_membership_id = $3');
    expect(sql).toContain("v.status = 'published'");
  });

  it('returns source metadata and bounded chunk previews for the owner app', async () => {
    const createdAt = new Date('2026-12-05T10:00:00.000Z');
    const updatedAt = new Date('2026-12-05T10:01:00.000Z');
    const query = jest.fn().mockResolvedValue({
      rows: [
        {
          source_id: 'source-a',
          application_version_id: 'version-a',
          kind: 'file',
          stored_file_id: 'file-a',
          version: 2,
          status: 'active',
          auth_revision: 3,
          selected_by_membership_id: 'member-a',
          content_hash: 'a'.repeat(64),
          created_at: createdAt,
          updated_at: updatedAt,
          reader_roles: [{ id: 'role-a', code: 'buyer', name: 'Buyer' }],
          job_status: 'succeeded',
          job_generation: 2,
          job_attempts: 1,
          job_error_code: null,
          chunk_count: 2,
          chunks: [
            {
              id: 'chunk-a',
              ordinal: 0,
              contentHash: 'b'.repeat(64),
              preview: 'first chunk',
            },
          ],
        },
      ],
    });
    const repository = new AiIndexRepository({ query } as unknown as Pool);

    await expect(
      repository.getSourceDetail('tenant-a', 'target-app', 'source-a'),
    ).resolves.toMatchObject({
      sourceId: 'source-a',
      storedFileId: 'file-a',
      chunkCount: 2,
      chunks: [{ id: 'chunk-a', preview: 'first chunk' }],
    });
    const firstCall = query.mock.calls[0] as [string, unknown[]];
    expect(firstCall[1]).toEqual(['tenant-a', 'target-app', 'source-a']);
    expect(String(firstCall[0])).toContain('LIMIT 100');
    expect(String(firstCall[0])).toContain("s.status = 'active'");
  });
});
