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

// Disposable synthetic suggestion smoke. Run inside the dedicated API container:
//   docker cp infra/ai/suggestion-smoke.js <api>:/tmp/suggestion-smoke.js
//   docker exec <api> node /tmp/suggestion-smoke.js
// It seeds a synthetic published source plus an editable v2.5 draft, calls the
// live suggestion service, and verifies the draft was not written or published.
const { randomUUID } = require('node:crypto');
const { Pool } = require('/app/node_modules/pg');
const { getDatabaseConfig } = require('/app/dist/database/database.config.js');
const { builderJsonChecksum } = require('/app/dist/builder/builder-checksum.js');
const { NestFactory } = require('/app/node_modules/@nestjs/core');
const { AiModule } = require('/app/dist/ai/ai.module.js');
const { AiSuggestionService } = require('/app/dist/ai/ai-suggestion.service.js');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function seed(pool) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ids = {
      tenant: randomUUID(),
      user: randomUUID(),
      membership: randomUUID(),
      application: randomUUID(),
      publishedVersion: randomUUID(),
      draftVersion: randomUUID(),
      role: randomUUID(),
      source: randomUUID(),
    };
    const published = {
      name: 'Synthetic suggestion policy',
      description: 'Quy trình nghỉ phép cần quản lý duyệt.',
    };
    const draft = {
      schemaVersion: '2.5',
      tenantId: ids.tenant,
      appId: ids.application,
      version: 2,
      name: 'Synthetic suggestion app',
      features: [],
      roles: [],
      pages: [],
    };
    const hash = builderJsonChecksum(published);
    await client.query(
      'INSERT INTO tenants (id, slug, name) VALUES ($1,$2,$3)',
      [ids.tenant, `b14a-suggest-${ids.tenant.slice(0, 8)}`, 'B14a suggestion smoke'],
    );
    await client.query(
      `INSERT INTO identity_users (id, identity_issuer, identity_subject, display_name)
       VALUES ($1,'b14a-smoke',$2,'Synthetic suggestion user')`,
      [ids.user, `synthetic-${ids.user}`],
    );
    await client.query(
      'INSERT INTO tenant_memberships (id, tenant_id, user_id) VALUES ($1,$2,$3)',
      [ids.membership, ids.tenant, ids.user],
    );
    await client.query(
      `INSERT INTO applications (id, tenant_id, app_key, name, status)
       VALUES ($1,$2,'suggestion_smoke','Suggestion smoke app','active')`,
      [ids.application, ids.tenant],
    );
    await client.query(
      `INSERT INTO application_versions
         (id, tenant_id, application_id, version, schema_version, status,
          definition, definition_checksum, created_by_membership_id,
          published_by_membership_id, published_at)
       VALUES ($1,$2,$3,1,'digix-app-v1','published',$4,$5,$6,$6,now())`,
      [ids.publishedVersion, ids.tenant, ids.application, published, hash, ids.membership],
    );
    await client.query(
      `INSERT INTO application_versions
         (id, tenant_id, application_id, version, schema_version, status,
          definition, definition_checksum, created_by_membership_id, lock_version)
       VALUES ($1,$2,$3,2,'2.5','draft',$4,$5,$6,1)`,
      [ids.draftVersion, ids.tenant, ids.application, draft, builderJsonChecksum(draft), ids.membership],
    );
    await client.query(
      `INSERT INTO application_roles (id, tenant_id, application_id, code, name)
       VALUES ($1,$2,$3,'suggestion_writer','Suggestion writer')`,
      [ids.role, ids.tenant, ids.application],
    );
    await client.query(
      `INSERT INTO application_role_permissions
         (tenant_id, application_id, role_id, permission)
       VALUES ($1,$2,$3,'ai.ask'),($1,$2,$3,'app.draft.write'),
              ($1,$2,$3,'app.draft.read'),($1,$2,$3,'ai.sources.manage')`,
      [ids.tenant, ids.application, ids.role],
    );
    await client.query(
      `INSERT INTO app_membership_roles
         (tenant_id, application_id, membership_id, role_id)
       VALUES ($1,$2,$3,$4)`,
      [ids.tenant, ids.application, ids.membership, ids.role],
    );
    await client.query(
      `INSERT INTO knowledge_sources
         (id, tenant_id, application_id, application_version_id,
          selected_by_membership_id, kind, version, content_hash, status)
       VALUES ($1,$2,$3,$4,$5,'published_config',1,$6,'active')`,
      [ids.source, ids.tenant, ids.application, ids.publishedVersion, ids.membership, hash],
    );
    await client.query(
      `INSERT INTO knowledge_source_roles
         (tenant_id, application_id, source_id, role_id)
       VALUES ($1,$2,$3,$4)`,
      [ids.tenant, ids.application, ids.source, ids.role],
    );
    await client.query(
      `INSERT INTO index_jobs
         (tenant_id, application_id, source_id, auth_revision, content_hash,
          kind, model_id, dimensions, pipeline_revision)
       VALUES ($1,$2,$3,1,$4,'index','@cf/baai/bge-m3',1024,
               'unicode-nfc-v1:1200:150:512:1')`,
      [ids.tenant, ids.application, ids.source, hash],
    );
    await client.query('COMMIT');
    return ids;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function waitForIndex(pool, ids) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const result = await pool.query(
      `SELECT s.current_generation_id,
              (SELECT status FROM index_jobs j
               WHERE j.tenant_id = s.tenant_id AND j.application_id = s.application_id
                 AND j.source_id = s.id ORDER BY j.created_at DESC LIMIT 1) AS job_status
       FROM knowledge_sources s
       WHERE s.tenant_id = $1 AND s.application_id = $2 AND s.id = $3`,
      [ids.tenant, ids.application, ids.source],
    );
    const row = result.rows[0];
    if (row?.current_generation_id) return row.job_status;
    if (row?.job_status === 'failed') throw new Error('INDEX_FAILED');
    await sleep(1500);
  }
  throw new Error('INDEX_TIMEOUT');
}

async function main() {
  const pool = new Pool(getDatabaseConfig());
  const app = await NestFactory.createApplicationContext(AiModule, {
    logger: ['error'],
    abortOnError: false,
  });
  try {
    const ids = await seed(pool);
    const jobStatus = await waitForIndex(pool, ids);
    console.log('index_job', jobStatus);
    const before = await pool.query(
      `SELECT count(*)::int AS revisions FROM builder_draft_revisions
       WHERE tenant_id = $1 AND application_id = $2`,
      [ids.tenant, ids.application],
    );
    const service = app.get(AiSuggestionService);
    const response = await service.suggest(
      ids.tenant,
      ids.application,
      ids.membership,
      2,
    );
    const after = await pool.query(
      `SELECT count(*)::int AS revisions FROM builder_draft_revisions
       WHERE tenant_id = $1 AND application_id = $2`,
      [ids.tenant, ids.application],
    );
    const version = await pool.query(
      `SELECT status FROM application_versions
       WHERE tenant_id = $1 AND application_id = $2 AND version = 2`,
      [ids.tenant, ids.application],
    );
    console.log('suggest_status', response.status);
    console.log('citation_count', response.citations?.length || 0);
    console.log('draft_revisions', before.rows[0].revisions, '->', after.rows[0].revisions);
    console.log('draft_status', version.rows[0].status);
    if (
      response.status !== 'suggested' ||
      (response.citations?.length || 0) < 1 ||
      before.rows[0].revisions !== after.rows[0].revisions ||
      version.rows[0].status !== 'draft'
    )
      throw new Error('Suggestion assertion failed');
  } finally {
    await app.close();
    await pool.end();
  }
}

main().catch((error) => {
  console.error('SUGGESTION_SMOKE_FAILED', error.message);
  process.exitCode = 1;
});
