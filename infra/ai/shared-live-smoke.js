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

// Synthetic shared-file AI live smoke inside the dedicated API container.
const { readFileSync } = require('node:fs');
const { Pool } = require('/app/node_modules/pg');
const { getDatabaseConfig } = require('/app/dist/database/database.config.js');
const { NestFactory } = require('/app/node_modules/@nestjs/core');
const { AiModule } = require('/app/dist/ai/ai.module.js');
const { AiAskService } = require('/app/dist/ai/ai-ask.service.js');
const { KnowledgeIndexService } = require('/app/dist/ai/knowledge-index.service.js');
const { AiSourceGrantRepository } = require('/app/dist/ai/ai-source-grant.repository.js');
const { SHARED_SOURCE_RESOLVER } = require('/app/dist/ai/ai.types.js');
const { assertGroundedInference } = require('/tmp/assert-grounded-inference.js');

const state = JSON.parse(readFileSync('/tmp/b14a-d3-fixture.json', 'utf8'));
const { tenants, apps, tokens } = state;
const pool = new Pool(getDatabaseConfig());
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const question = 'Nhân viên có bao nhiêu ngày phép năm?';
const text = 'Chính sách nghỉ phép giả lập: Nhân viên có 12 ngày phép năm.';

async function upload() {
  const form = new FormData();
  form.set('file', new Blob([text], { type: 'text/plain' }), 'policy.txt');
  const response = await fetch(
    `http://gateway:9080/v1/files?recordId=${apps.record}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${tokens.owner}`,
        'x-tenant-id': tenants.owner,
      },
      body: form,
    },
  );
  const result = await response.json().catch(() => ({}));
  if (response.status !== 201 || result.scanStatus !== 'clean')
    throw new Error(`File upload/scan HTTP ${response.status} ${result.error?.code || ''}`);
  return result.id;
}
async function waitForIndex(sourceId) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const result = await pool.query(
      `SELECT s.current_generation_id, j.status
       FROM knowledge_sources s
       LEFT JOIN index_jobs j ON j.id = s.current_generation_id
       WHERE s.id = $1`,
      [sourceId],
    );
    if (result.rows[0]?.status === 'succeeded') return;
    await sleep(1500);
  }
  throw new Error('Shared file index timeout');
}
async function main() {
  const app = await NestFactory.createApplicationContext(AiModule, {
    logger: ['error'], abortOnError: false,
  });
  try {
    const owner = (
      await pool.query(
        `SELECT m.id AS membership_id, r.id AS role_id
         FROM app_membership_roles amr
         JOIN application_roles r ON r.tenant_id = amr.tenant_id
           AND r.application_id = amr.application_id AND r.id = amr.role_id
         JOIN tenant_memberships m ON m.tenant_id = amr.tenant_id
           AND m.id = amr.membership_id
         WHERE amr.tenant_id = $1 AND amr.application_id = $2
           AND r.code = 'publisher'`,
        [tenants.owner, apps.erpApp],
      )
    ).rows[0];
    const reader = (
      await pool.query(
        `SELECT amr.membership_id, amr.role_id FROM app_membership_roles amr
         WHERE amr.tenant_id = $1 AND amr.application_id = $2`,
        [tenants.owner, apps.crmApp],
      )
    ).rows[0];
    if (!owner || !reader) throw new Error('Fixture roles not found');
    await pool.query(
      `INSERT INTO application_role_permissions
         (tenant_id, application_id, role_id, permission)
       VALUES ($1,$2,$3,'ai.sources.manage')
       ON CONFLICT DO NOTHING`,
      [tenants.owner, apps.erpApp, owner.role_id],
    );
    await pool.query(
      `INSERT INTO application_role_permissions
         (tenant_id, application_id, role_id, permission)
       VALUES ($1,$2,$3,'ai.ask')
       ON CONFLICT DO NOTHING`,
      [tenants.owner, apps.crmApp, reader.role_id],
    );
    const material = (
      await pool.query(
        `SELECT id FROM materials
         WHERE tenant_id = $1 AND application_id = $2
           AND sku LIKE 'B14A-%'
         ORDER BY created_at DESC LIMIT 1`,
        [tenants.owner, apps.erpApp],
      )
    ).rows[0];
    if (!material) throw new Error('D3 material not found');
    const fileId = await upload();
    const scope = {
      tenantId: tenants.owner, applicationId: apps.erpApp,
      applicationVersionId: apps.erpVersion,
      membershipId: owner.membership_id,
    };
    const source = await app.get(KnowledgeIndexService).selectCleanTextFile(
      scope, fileId, [owner.role_id],
    );
    await waitForIndex(source.sourceId);
    const grants = app.get(AiSourceGrantRepository);
    const share = await pool.query(
      `INSERT INTO app_shares
         (tenant_id, source_application_id, target_application_id,
          resource_type, allowed_actions, record_scope, target_roles,
          created_by_membership_id, approved_by_membership_id)
       VALUES ($1,$2,$3,'materials',ARRAY['read']::text[],$4,
               ARRAY['b14a_reader']::text[],$5,$5)
       RETURNING id`,
      [
        tenants.owner, apps.erpApp, apps.crmApp,
        JSON.stringify({ type: 'ids', ids: [material.id] }),
        owner.membership_id,
      ],
    );
    const shareId = share.rows[0].id;
    await pool.query(
      `INSERT INTO app_share_record_ids
         (tenant_id, share_id, source_application_id, record_id)
       VALUES ($1,$2,$3,$4)`,
      [tenants.owner, shareId, apps.erpApp, material.id],
    );
    await grants.transaction(async (client) => {
      const link = await grants.linkMaterial(client, {
        tenantId: tenants.owner, applicationId: apps.erpApp,
        sourceId: source.sourceId, materialId: material.id,
        membershipId: owner.membership_id,
      });
      if (!link) throw new Error('Material link unavailable');
      await grants.create(client, {
        tenantId: tenants.owner, sourceApplicationId: apps.erpApp,
        sourceId: source.sourceId, targetApplicationId: apps.crmApp,
        targetApplicationVersionId: apps.crmVersion, appShareId: shareId,
        membershipId: owner.membership_id,
      });
    });
    const target = {
      tenantId: tenants.owner, applicationId: apps.crmApp,
      applicationVersionId: apps.crmVersion,
      membershipId: reader.membership_id,
    };
    const resolver = app.get(SHARED_SOURCE_RESOLVER);
    const eligible = await resolver.discover(target);
    console.log('shared_discovered', eligible.length);
    if (eligible.length !== 1 || eligible[0].sourceId !== source.sourceId)
      throw new Error('Shared resolver did not discover source');
    const ask = app.get(AiAskService);
    const first = await ask.ask(
      tenants.owner, apps.crmApp, reader.membership_id, question,
    );
    console.log('shared_answer', first.status, 'citations', first.citations?.length || 0);
    if (
      first.status !== 'answered' ||
      first.citations?.[0]?.sourceType !== 'shared' ||
      first.citations?.[0]?.sourceId !== source.sourceId ||
      !first.answer?.includes('12 ngày')
    ) throw new Error('Shared answer failed');

    const generate = ask.model.generate.bind(ask.model);
    let began = false;
    let groundedInference = false;
    ask.model.generate = async (...args) => {
      began = true;
      const pending = generate(...args);
      let settled = false;
      void pending.then(
        () => { settled = true; },
        () => { settled = true; },
      );
      const changed = await pool.query(
        `UPDATE knowledge_source_grants
         SET status='revoked', revision=revision+1,
             revoked_at=now(), updated_at=now()
         WHERE tenant_id=$1 AND source_id=$2 AND app_share_id=$3`,
        [tenants.owner, source.sourceId, shareId],
      );
      if (changed.rowCount !== 1)
        throw new Error('Expected one shared grant to be revoked');
      if (settled)
        throw new Error('Inference finished before shared grant revocation');
      const raw = await pending;
      assertGroundedInference(raw, args[1]);
      groundedInference = true;
      return raw;
    };
    const revoked = await ask.ask(
      tenants.owner, apps.crmApp, reader.membership_id, question,
    );
    console.log(
      'grant_revoked_during_inference',
      began,
      'grounded_inference',
      groundedInference,
      revoked.status,
      'citations',
      revoked.citations?.length || 0,
    );
    if (
      !began || !groundedInference || revoked.status !== 'no_evidence' ||
      revoked.citations.length !== 0 || 'answer' in revoked ||
      (await resolver.discover(target)).length !== 0
    ) throw new Error('In-flight shared grant revoke failed');
    const auditText = JSON.stringify(
      (await pool.query(
        `SELECT metadata FROM audit_logs
         WHERE tenant_id=$1 AND action='ai.ask'
         ORDER BY occurred_at DESC LIMIT 2`,
        [tenants.owner],
      )).rows,
    );
    if (auditText.includes(text) || auditText.includes(question))
      throw new Error('Shared audit leaked content');
    console.log('shared_audit_content_leak', false);
  } finally {
    await app.close();
    await pool.end();
  }
}
main().catch((error) => {
  console.error('SHARED_LIVE_FAILED', error.message);
  process.exitCode = 1;
});
