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
import { aiIndexMigration } from './ai.migration';
import { aiSourceGrantsMigration } from './ai-source-grants.migration';
import { aiMaterialLinksMigration } from './ai-material-links.migration';
import { aiConversationsMigration } from './ai-conversations.migration';
import { aiEgressPolicyMigration } from './ai-egress-policy.migration';
import { builderAiSourcesMigration } from './builder-ai-sources.migration';
import { migrateAi } from './migrate-ai';

describe('AI migration runner', () => {
  it('applies dedicated AI migrations under the core lock', async () => {
    const query = jest.fn().mockImplementation((sql: string) => {
      if (sql === 'SELECT id, checksum FROM schema_migrations ORDER BY id')
        return Promise.resolve({ rows: [] });
      return Promise.resolve({ rows: [], rowCount: 1 });
    });
    const client = {
      query,
      release: jest.fn(),
    };
    const pool = {
      connect: jest.fn().mockResolvedValue(client),
    };

    await migrateAi(pool as unknown as Pool);

    expect(query).toHaveBeenCalledWith('BEGIN');
    expect(query).toHaveBeenCalledWith(
      'SELECT pg_advisory_xact_lock($1)',
      [20261107],
    );
    expect(query).toHaveBeenCalledWith(aiIndexMigration.sql);
    expect(query).toHaveBeenCalledWith(aiSourceGrantsMigration.sql);
    expect(query).toHaveBeenCalledWith(aiMaterialLinksMigration.sql);
    expect(query).toHaveBeenCalledWith(aiConversationsMigration.sql);
    expect(query).toHaveBeenCalledWith(aiEgressPolicyMigration.sql);
    expect(query).toHaveBeenCalledWith(builderAiSourcesMigration.sql);
    expect(query).toHaveBeenCalledWith(
      'INSERT INTO schema_migrations (id, checksum) VALUES ($1, $2)',
      ['0200_ai_index', expect.any(String)],
    );
    expect(query).toHaveBeenCalledWith(
      'INSERT INTO schema_migrations (id, checksum) VALUES ($1, $2)',
      ['0201_ai_source_grants', expect.any(String)],
    );
    expect(query).toHaveBeenCalledWith(
      'INSERT INTO schema_migrations (id, checksum) VALUES ($1, $2)',
      ['0202_ai_material_links', expect.any(String)],
    );
    expect(query).toHaveBeenCalledWith(
      'INSERT INTO schema_migrations (id, checksum) VALUES ($1, $2)',
      ['0203_ai_conversations', expect.any(String)],
    );
    expect(query).toHaveBeenCalledWith(
      'INSERT INTO schema_migrations (id, checksum) VALUES ($1, $2)',
      ['0204_ai_egress_policies', expect.any(String)],
    );
    expect(query).toHaveBeenCalledWith(
      'INSERT INTO schema_migrations (id, checksum) VALUES ($1, $2)',
      ['0205_builder_ai_sources', expect.any(String)],
    );
    expect(query).toHaveBeenCalledWith('COMMIT');
    expect(client.release).toHaveBeenCalled();
  });

  it('rolls back the AI migration transaction on failure', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({ rows: [] }) // advisory lock
      .mockResolvedValueOnce({ rows: [] }) // create schema_migrations
      .mockRejectedValueOnce(new Error('migration query failed'));
    const client = { query, release: jest.fn() };
    const pool = { connect: jest.fn().mockResolvedValue(client) };

    await expect(migrateAi(pool as unknown as Pool)).rejects.toThrow(
      'migration query failed',
    );
    expect(query).toHaveBeenCalledWith('ROLLBACK');
    expect(client.release).toHaveBeenCalled();
  });
});
