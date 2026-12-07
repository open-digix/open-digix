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

import { Pool } from 'pg';
import { getDatabaseConfig } from '../database/database.config';
import { applyMigrations } from '../database/migration-runner';
import { aiIndexMigration } from './ai.migration';
import { aiSourceGrantsMigration } from './ai-source-grants.migration';
import { aiMaterialLinksMigration } from './ai-material-links.migration';
import { aiConversationsMigration } from './ai-conversations.migration';
import { aiEgressPolicyMigration } from './ai-egress-policy.migration';
import { builderAiSourcesMigration } from './builder-ai-sources.migration';
import { aiWriteEgressMigration } from './ai-write-egress.migration';
import { aiActionProposalsMigration } from './ai-action-proposals.migration';
import { aiWriteSoftDeleteMigration } from './ai-write-soft-delete.migration';

export const aiMigrations = [
  aiIndexMigration,
  aiSourceGrantsMigration,
  aiMaterialLinksMigration,
  aiConversationsMigration,
  aiEgressPolicyMigration,
  builderAiSourcesMigration,
  aiWriteEgressMigration,
  aiActionProposalsMigration,
  aiWriteSoftDeleteMigration,
] as const;

export async function migrateAi(pool: Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Same lock as the core runner: do not race shared schema_migrations.
    await client.query('SELECT pg_advisory_xact_lock($1)', [20261107]);
    await applyMigrations(client, aiMigrations);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  const pool = new Pool(getDatabaseConfig());
  void migrateAi(pool)
    .then(() =>
      console.log(
        'AI schema verified: 0200_ai_index, 0201_ai_source_grants, 0202_ai_material_links, 0203_ai_conversations, 0204_ai_egress_policies, 0205_builder_ai_sources, 0206_ai_write_egress, 0207_ai_action_proposals, 0208_ai_write_soft_delete',
      ),
    )
    .catch(() => {
      console.error('AI migration failed; verify core migrations and pgvector');
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
