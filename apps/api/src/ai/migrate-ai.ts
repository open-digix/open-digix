import { Pool } from 'pg';
import { getDatabaseConfig } from '../database/database.config';
import { applyMigrations } from '../database/migration-runner';
import { aiIndexMigration } from './ai.migration';
import { aiSourceGrantsMigration } from './ai-source-grants.migration';
import { aiMaterialLinksMigration } from './ai-material-links.migration';

export const aiMigrations = [
  aiIndexMigration,
  aiSourceGrantsMigration,
  aiMaterialLinksMigration,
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
        'AI schema verified: 0200_ai_index, 0201_ai_source_grants, 0202_ai_material_links',
      ),
    )
    .catch(() => {
      console.error('AI migration failed; verify core migrations and pgvector');
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
