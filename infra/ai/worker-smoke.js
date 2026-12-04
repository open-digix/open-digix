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

// Synthetic index-worker stop/start smoke. Driven by infra/ai/worker-smoke.sh.
// Runs inside the dedicated API container; it never prints provider secrets.
const { randomUUID } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const { Pool } = require('/app/node_modules/pg');
const { getDatabaseConfig } = require('/app/dist/database/database.config.js');
const { builderJsonChecksum } = require('/app/dist/builder/builder-checksum.js');
const { NestFactory } = require('/app/node_modules/@nestjs/core');
const { AiModule } = require('/app/dist/ai/ai.module.js');
const { AiAskService } = require('/app/dist/ai/ai-ask.service.js');
const { assertGroundedInference } = require('/tmp/assert-grounded-inference.js');

const statePath = '/tmp/worker-smoke-state.json';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const question = 'Nhân viên có bao nhiêu ngày phép năm?';

function loadState() {
  return JSON.parse(readFileSync(statePath, 'utf8'));
}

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
      source: randomUUID(),
    };
    const definition = {
      name: 'Synthetic worker smoke',
      description: 'Nhân viên có 12 ngày phép năm.',
    };
    const hash = builderJsonChecksum(definition);
    await client.query(
      'INSERT INTO tenants (id, slug, name) VALUES ($1,$2,$3)',
      [ids.tenant, `b14a-worker-${ids.tenant.slice(0, 8)}`, 'B14a worker smoke'],
    );
    await client.query(
      `INSERT INTO identity_users (id, identity_issuer, identity_subject, display_name)
       VALUES ($1,'b14a-smoke',$2,'Synthetic worker user')`,
      [ids.user, `synthetic-${ids.user}`],
    );
    await client.query(
      'INSERT INTO tenant_memberships (id, tenant_id, user_id) VALUES ($1,$2,$3)',
      [ids.membership, ids.tenant, ids.user],
    );
    await client.query(
      `INSERT INTO applications (id, tenant_id, app_key, name, status)
       VALUES ($1,$2,'worker_smoke','Worker smoke app','active')`,
      [ids.application, ids.tenant],
    );
    await client.query(
      `INSERT INTO application_versions
         (id, tenant_id, application_id, version, schema_version, status,
          definition, definition_checksum, created_by_membership_id,
          published_by_membership_id, published_at)
       VALUES ($1,$2,$3,1,'digix-app-v1','published',$4,$5,$6,$6,now())`,
      [ids.version, ids.tenant, ids.application, definition, hash, ids.membership],
    );
    await client.query(
      `INSERT INTO application_roles (id, tenant_id, application_id, code, name)
       VALUES ($1,$2,$3,'worker_reader','Worker reader')`,
      [ids.role, ids.tenant, ids.application],
    );
    await client.query(
      `INSERT INTO application_role_permissions
         (tenant_id, application_id, role_id, permission)
       VALUES ($1,$2,$3,'ai.ask'),($1,$2,$3,'app.draft.read'),
              ($1,$2,$3,'ai.sources.manage')`,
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
      [ids.source, ids.tenant, ids.application, ids.version, ids.membership, hash],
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
    writeFileSync(statePath, JSON.stringify(ids));
    console.log('seeded', ids.application);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function jobState(pool, ids) {
  const result = await pool.query(
    `SELECT s.current_generation_id,
            (SELECT status FROM index_jobs j
             WHERE j.tenant_id = s.tenant_id AND j.application_id = s.application_id
               AND j.source_id = s.id ORDER BY j.created_at DESC LIMIT 1) AS status,
            (SELECT count(*) FROM knowledge_chunks c
             WHERE c.tenant_id = s.tenant_id AND c.application_id = s.application_id
               AND c.source_id = s.id)::int AS chunks
     FROM knowledge_sources s
     WHERE s.tenant_id = $1 AND s.application_id = $2 AND s.id = $3`,
    [ids.tenant, ids.application, ids.source],
  );
  return result.rows[0];
}

async function health() {
  const response = await fetch('http://127.0.0.1:3000/health');
  if (!response.ok) throw new Error(`HEALTH_${response.status}`);
  return response.status;
}

async function withAsk(callback) {
  const app = await NestFactory.createApplicationContext(AiModule, {
    logger: ['error'],
    abortOnError: false,
  });
  try {
    const ask = app.get(AiAskService);
    const ids = loadState();
    return await callback(ask, ids);
  } finally {
    await app.close();
  }
}

async function checkPending(pool) {
  const ids = loadState();
  await sleep(3000);
  const state = await jobState(pool, ids);
  const healthStatus = await health();
  const answer = await withAsk((ask, ids) =>
    ask.ask(ids.tenant, ids.application, ids.membership, question),
  );
  console.log('pending_job', state.status, 'chunks', state.chunks);
  console.log('health', healthStatus);
  console.log('pending_answer', answer.status);
  if (
    state.current_generation_id ||
    state.status === 'succeeded' ||
    state.chunks !== 0 ||
    healthStatus !== 200 ||
    answer.status !== 'no_evidence'
  )
    throw new Error('Pending assertion failed');
}

async function checkIndexed(pool) {
  const ids = loadState();
  let state;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    state = await jobState(pool, ids);
    if (state.current_generation_id && state.chunks > 0) break;
    await sleep(1500);
  }
  const healthStatus = await health();
  const answer = await withAsk((ask, ids) =>
    ask.ask(ids.tenant, ids.application, ids.membership, question),
  );
  console.log('indexed_job', state.status, 'chunks', state.chunks);
  console.log('indexed_answer', answer.status, 'citations', answer.citations?.length || 0);
  if (
    state.status !== 'succeeded' ||
    state.chunks < 1 ||
    healthStatus !== 200 ||
    answer.status !== 'answered' ||
    (answer.citations?.length || 0) < 1 ||
    !answer.answer?.includes('12 ngày')
  )
    throw new Error('Indexed assertion failed');
}

async function checkProviderFailures(pool) {
  const ids = loadState();
  const app = await NestFactory.createApplicationContext(AiModule, {
    logger: ['error'],
    abortOnError: false,
  });
  try {
    const ask = app.get(AiAskService);
    const model = ask.model;
    const originalRequest = model.request;
    const originalTimeout = model.config.timeoutMs;
    const results = [];
    try {
      model.request = async () =>
        new Response('synthetic upstream error', { status: 429 });
      results.push(
        await ask.ask(ids.tenant, ids.application, ids.membership, question),
      );
      model.config.timeoutMs = 100;
      model.request = (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener(
            'abort',
            () => reject(new Error('synthetic private upstream body')),
            { once: true },
          );
        });
      results.push(
        await ask.ask(ids.tenant, ids.application, ids.membership, question),
      );
    } finally {
      model.request = originalRequest;
      model.config.timeoutMs = originalTimeout;
    }
    const healthStatus = await health();
    const auditText = JSON.stringify(
      (
        await pool.query(
          `SELECT metadata FROM audit_logs
           WHERE tenant_id = $1 AND action = 'ai.ask'
           ORDER BY occurred_at DESC LIMIT 2`,
          [ids.tenant],
        )
      ).rows,
    );
    console.log(
      'injected_provider_429',
      results[0].status,
      results[0].reason,
    );
    console.log(
      'injected_provider_timeout',
      results[1].status,
      results[1].reason,
      'health',
      healthStatus,
    );
    if (
      results.some(
        (result) =>
          result.status !== 'unavailable' ||
          result.reason !== 'temporarily_unavailable' ||
          result.citations.length !== 0,
      ) ||
      healthStatus !== 200 ||
      auditText.includes('synthetic private upstream body') ||
      auditText.includes(question)
    )
      throw new Error('Provider failure assertion failed');
  } finally {
    await app.close();
  }
}

async function checkInFlightRevocation(pool) {
  const ids = loadState();
  const app = await NestFactory.createApplicationContext(AiModule, {
    logger: ['error'],
    abortOnError: false,
  });
  try {
    const ask = app.get(AiAskService);
    const generate = ask.model.generate.bind(ask.model);
    async function assertRevoked(label, revoke) {
      let startedInference = false;
      let groundedInference = false;
      ask.model.generate = async (...args) => {
        startedInference = true;
        // Start the real provider call, then mutate live DB policy before
        // inference completes. The model response itself is not mocked.
        const pending = generate(...args);
        let settled = false;
        void pending.then(
          () => { settled = true; },
          () => { settled = true; },
        );
        const changed = await revoke();
        if (changed.rowCount !== 1)
          throw new Error(`${label}: expected one live policy row to change`);
        if (settled)
          throw new Error(`${label}: inference finished before revocation`);
        const raw = await pending;
        assertGroundedInference(raw, args[1]);
        groundedInference = true;
        return raw;
      };
      const answer = await ask.ask(
        ids.tenant,
        ids.application,
        ids.membership,
        question,
      );
      console.log(
        label,
        startedInference,
        'grounded_inference',
        groundedInference,
        'answer',
        answer.status,
        'citations',
        answer.citations?.length || 0,
      );
      if (
        !startedInference ||
        !groundedInference ||
        answer.status !== 'no_evidence' ||
        answer.citations.length !== 0 ||
        'answer' in answer
      )
        throw new Error(`${label} assertion failed`);
    }
    await assertRevoked('role_revoked_during_inference', () =>
      pool.query(
        `DELETE FROM application_role_permissions
         WHERE tenant_id = $1 AND application_id = $2
           AND role_id = $3 AND permission = 'ai.ask'`,
        [ids.tenant, ids.application, ids.role],
      ),
    );
    await pool.query(
      `INSERT INTO application_role_permissions
         (tenant_id, application_id, role_id, permission)
       VALUES ($1, $2, $3, 'ai.ask')`,
      [ids.tenant, ids.application, ids.role],
    );
    await assertRevoked('source_revoked_during_inference', () =>
      pool.query(
        `UPDATE knowledge_sources
         SET status = 'revoked', auth_revision = auth_revision + 1
         WHERE tenant_id = $1 AND application_id = $2 AND id = $3`,
        [ids.tenant, ids.application, ids.source],
      ),
    );
  } finally {
    await app.close();
  }
}

async function cleanup(pool) {
  const ids = loadState();
  await pool.query(
    `DELETE FROM audit_logs WHERE tenant_id = $1`,
    [ids.tenant],
  );
  await pool.query(
    `DELETE FROM knowledge_chunks WHERE tenant_id = $1 AND application_id = $2`,
    [ids.tenant, ids.application],
  );
  await pool.query(
    `DELETE FROM knowledge_source_roles WHERE tenant_id = $1 AND application_id = $2`,
    [ids.tenant, ids.application],
  );
  await pool.query(
    `DELETE FROM knowledge_sources WHERE tenant_id = $1 AND application_id = $2`,
    [ids.tenant, ids.application],
  );
  await pool.query(
    `DELETE FROM index_jobs WHERE tenant_id = $1 AND application_id = $2`,
    [ids.tenant, ids.application],
  );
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
  console.log('cleaned');
}

async function main() {
  const command = process.argv[2];
  const pool = new Pool(getDatabaseConfig());
  try {
    if (command === 'seed') await seed(pool);
    else if (command === 'check-pending') await checkPending(pool);
    else if (command === 'check-indexed') await checkIndexed(pool);
    else if (command === 'check-failures') await checkProviderFailures(pool);
    else if (command === 'check-revocation') await checkInFlightRevocation(pool);
    else if (command === 'cleanup') await cleanup(pool);
    else throw new Error(`Unknown command: ${command}`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error('WORKER_SMOKE_FAILED', error.message);
  process.exitCode = 1;
});
