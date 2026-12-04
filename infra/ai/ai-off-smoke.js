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

// Synthetic AI-off regression smoke. Run inside the dedicated API container
// with AI_ENABLED=false:
//   docker exec -e AI_ENABLED=false <api> node /tmp/ai-off-smoke.js
// It verifies ask() short-circuits without any provider call while a non-AI
// Builder read still works and the API health endpoint stays up.
const { randomUUID } = require('node:crypto');
const { Pool } = require('/app/node_modules/pg');
const { getDatabaseConfig } = require('/app/dist/database/database.config.js');
const { NestFactory } = require('/app/node_modules/@nestjs/core');
const { AiModule } = require('/app/dist/ai/ai.module.js');
const { AiAskService } = require('/app/dist/ai/ai-ask.service.js');
const { BuilderApplicationService } = require('/app/dist/builder/builder-application.service.js');

async function seed(pool) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ids = {
      tenant: randomUUID(),
      user: randomUUID(),
      membership: randomUUID(),
      application: randomUUID(),
      version: randomUUID(),
      role: randomUUID(),
    };
    await client.query(
      'INSERT INTO tenants (id, slug, name) VALUES ($1,$2,$3)',
      [ids.tenant, `b14a-off-${ids.tenant.slice(0, 8)}`, 'B14a AI-off smoke'],
    );
    await client.query(
      `INSERT INTO identity_users (id, identity_issuer, identity_subject, display_name)
       VALUES ($1,'b14a-smoke',$2,'Synthetic AI-off user')`,
      [ids.user, `synthetic-${ids.user}`],
    );
    await client.query(
      'INSERT INTO tenant_memberships (id, tenant_id, user_id) VALUES ($1,$2,$3)',
      [ids.membership, ids.tenant, ids.user],
    );
    await client.query(
      `INSERT INTO applications (id, tenant_id, app_key, name, status)
       VALUES ($1,$2,'ai_off_smoke','AI-off smoke app','active')`,
      [ids.application, ids.tenant],
    );
    await client.query(
      `INSERT INTO application_versions
         (id, tenant_id, application_id, version, schema_version, status,
          definition, definition_checksum, created_by_membership_id,
          published_by_membership_id, published_at)
       VALUES ($1,$2,$3,1,'digix-app-v1','published','{}',
               repeat('0', 64), $4, $4, now())`,
      [ids.version, ids.tenant, ids.application, ids.membership],
    );
    await client.query(
      `INSERT INTO application_roles (id, tenant_id, application_id, code, name)
       VALUES ($1,$2,$3,'ai_off_reader','AI-off reader')`,
      [ids.role, ids.tenant, ids.application],
    );
    await client.query(
      `INSERT INTO application_role_permissions
         (tenant_id, application_id, role_id, permission)
       VALUES ($1,$2,$3,'ai.ask'),($1,$2,$3,'app.draft.read')`,
      [ids.tenant, ids.application, ids.role],
    );
    await client.query(
      `INSERT INTO app_membership_roles
         (tenant_id, application_id, membership_id, role_id)
       VALUES ($1,$2,$3,$4)`,
      [ids.tenant, ids.application, ids.membership, ids.role],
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

async function cleanup(pool, ids) {
  await pool.query(`DELETE FROM audit_logs WHERE tenant_id = $1`, [ids.tenant]);
  await pool.query(
    `DELETE FROM app_membership_roles WHERE tenant_id = $1 AND application_id = $2`,
    [ids.tenant, ids.application],
  );
  await pool.query(
    `DELETE FROM application_role_permissions WHERE tenant_id = $1 AND application_id = $2`,
    [ids.tenant, ids.application],
  );
  await pool.query(
    `DELETE FROM application_roles WHERE tenant_id = $1 AND application_id = $2`,
    [ids.tenant, ids.application],
  );
  await pool.query(
    `DELETE FROM application_versions WHERE tenant_id = $1 AND application_id = $2`,
    [ids.tenant, ids.application],
  );
  await pool.query(
    `DELETE FROM applications WHERE tenant_id = $1 AND id = $2`,
    [ids.tenant, ids.application],
  );
  await pool.query(
    `DELETE FROM tenant_memberships WHERE tenant_id = $1 AND id = $2`,
    [ids.tenant, ids.membership],
  );
  await pool.query(`DELETE FROM identity_users WHERE id = $1`, [ids.user]);
  await pool.query(`DELETE FROM tenants WHERE id = $1`, [ids.tenant]);
}

async function main() {
  const health = await fetch('http://127.0.0.1:3000/health');
  if (!health.ok) throw new Error(`HEALTH_${health.status}`);

  const pool = new Pool(getDatabaseConfig());
  const ids = await seed(pool);
  let providerCalls = 0;
  const realFetch = global.fetch;
  global.fetch = (...args) => {
    providerCalls += 1;
    return realFetch(...args);
  };
  const app = await NestFactory.createApplicationContext(AiModule, {
    logger: ['error'],
    abortOnError: false,
  });
  try {
    const ask = app.get(AiAskService);
    const answer = await ask.ask(
      ids.tenant,
      ids.application,
      ids.membership,
      'Nhân viên có bao nhiêu ngày phép năm?',
    );
    const applications = await app
      .get(BuilderApplicationService)
      .listAccessibleApplications(ids.tenant, ids.membership);
    console.log('health', health.status);
    console.log('answer', answer.status, answer.reason);
    console.log('provider_calls', providerCalls);
    console.log('builder_apps', applications.length);
    if (
      answer.status !== 'unavailable' ||
      answer.reason !== 'disabled' ||
      providerCalls !== 0 ||
      applications.length !== 1
    )
      throw new Error('AI-off assertion failed');
  } finally {
    await app.close();
    await cleanup(pool, ids);
    await pool.end();
  }
}

main().catch((error) => {
  console.error('AI_OFF_SMOKE_FAILED', error.message);
  process.exitCode = 1;
});
