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

/**
 * AI write smoke test (dev/smoke disposable stack only).
 *
 * Usage (from the repo root, API running with AI_WRITE_ENABLED=true and
 * the AI migrations applied):
 *
 *   AI_WRITE_BASE=http://localhost:3001 \
 *   AI_WRITE_TOKEN=<session cookie or bearer> \
 *   AI_WRITE_APP_ID=<published app id> \
 *   node infra/ai/ai-write-smoke.js
 *
 * The script only exercises the proposal flow with an explicit plan;
 * it never touches a real tenant. It exits non-zero on the first
 * failed expectation.
 *
 * NOTE: this script is not run by CI here; run it by hand on the
 * disposable stack after `make ai-up` and the 0206-0208 migrations.
 */
const base = process.env.AI_WRITE_BASE ?? 'http://localhost:3001';
const token = process.env.AI_WRITE_TOKEN;
const appId = process.env.AI_WRITE_APP_ID;
// Direct API calls (no APISIX gateway) need the tenant header explicitly;
// the gateway injects it from the JWT. Optional for gateway runs.
const tenantId = process.env.AI_WRITE_TENANT_ID;

if (!token || !appId) {
  console.error('Set AI_WRITE_TOKEN and AI_WRITE_APP_ID first.');
  process.exit(2);
}

function check(name, condition) {
  if (!condition) {
    console.error(`FAIL: ${name}`);
    process.exit(1);
  }
  console.log(`ok: ${name}`);
}

async function call(path, method, body) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      ...(tenantId ? { 'x-tenant-id': tenantId } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: response.status, data };
}

async function main() {
  // 1. Propose a materials.create with an explicit plan.
  const propose = await call(`/v1/apps/${appId}/ai/actions`, 'POST', {
    plan: {
      tool: 'materials.create',
      payload: { sku: 'SMOKE-1', name: 'Vật tư smoke', unit: 'cái' },
    },
  });
  check('propose returns 201', propose.status === 201);
  const proposal = propose.data;
  check('proposal is proposed', proposal.status === 'proposed');
  check('checksum is sha256 hex', /^[0-9a-f]{64}$/.test(proposal.proposalChecksum));
  check('preview shows the new record', proposal.preview.after.sku === 'SMOKE-1');
  check('TTL is 15 minutes', Date.parse(proposal.expiresAt) - Date.now() > 14 * 60_000);

  // 2. Wrong checksum must be rejected and must not execute.
  const wrong = await call(
    `/v1/apps/${appId}/ai/actions/${proposal.id}/confirm`,
    'POST',
    { proposalChecksum: '0'.repeat(64) },
  );
  check('wrong checksum rejected', wrong.status === 409);
  check(
    'wrong checksum code',
    wrong.data?.error?.code === 'AI_ACTION_CHECKSUM_MISMATCH',
  );

  // 3. Correct confirm executes exactly once.
  const confirm = await call(
    `/v1/apps/${appId}/ai/actions/${proposal.id}/confirm`,
    'POST',
    {
      proposalChecksum: proposal.proposalChecksum,
      idempotencyKey: proposal.idempotencyKey,
    },
  );
  check('confirm returns 200', confirm.status === 200);
  check('proposal executed', confirm.data.status === 'executed');
  check('result record id present', typeof confirm.data.resultRecordId === 'string');

  // 4. A second confirm of the same proposal must not execute again.
  const again = await call(
    `/v1/apps/${appId}/ai/actions/${proposal.id}/confirm`,
    'POST',
    {
      proposalChecksum: proposal.proposalChecksum,
      idempotencyKey: proposal.idempotencyKey,
    },
  );
  check('second confirm rejected', again.status === 409);

  // 5. Undo within 15 minutes soft-deletes the created record.
  const restore = await call(
    `/v1/apps/${appId}/ai/actions/${proposal.id}/restore`,
    'POST',
    {},
  );
  check('restore returns 200', restore.status === 200);
  check('proposal restored', restore.data.status === 'restored');

  console.log('AI write smoke: all checks passed.');
}

main().catch((error) => {
  console.error('FAIL:', error);
  process.exit(1);
});
