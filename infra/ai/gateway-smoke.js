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

// Disposable synthetic Gateway smoke. Run inside the dedicated API container:
//   docker cp infra/ai/gateway-smoke.js <api>:/tmp/gateway-smoke.js
//   docker exec <api> node /tmp/gateway-smoke.js
// It creates and deletes its own Keycloak user/client and seeds synthetic rows.
// No provider token, account ID or tenant data is printed.
const { randomUUID, randomBytes } = require('node:crypto');
const { Pool } = require('/app/node_modules/pg');
const { getDatabaseConfig } = require('/app/dist/database/database.config.js');
const { builderJsonChecksum } = require('/app/dist/builder/builder-checksum.js');

const keycloak = process.env.KEYCLOAK_INTERNAL_URL;
const realm = process.env.KEYCLOAK_REALM;
const gateway = 'http://gateway:9080';
const issuer = process.env.OIDC_ISSUER;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const adminHeaders = (token) => ({
  authorization: `Bearer ${token}`,
  'content-type': 'application/json',
});

async function request(url, options, expected) {
  const response = await fetch(url, options);
  if (!expected.includes(response.status)) {
    const detail = await response.json().catch(() => ({}));
    throw new Error(
      `${url.split('?')[0]} returned ${response.status}; expected ${expected}; ` +
        `code=${String(detail.error || 'none')}; ` +
        `description=${String(detail.error_description || 'none')}`,
    );
  }
  return response;
}

async function token(url, fields) {
  const response = await request(
    url,
    {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields),
    },
    [200],
  );
  return (await response.json()).access_token;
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
      name: 'Synthetic gateway leave policy',
      description: 'Nhân viên có 12 ngày phép năm.',
    };
    const hash = builderJsonChecksum(definition);
    await client.query(
      'INSERT INTO tenants (id, slug, name) VALUES ($1,$2,$3)',
      [ids.tenant, `b14a-gateway-${ids.tenant.slice(0, 8)}`, 'B14a Gateway smoke'],
    );
    await client.query(
      `INSERT INTO identity_users (id, identity_issuer, identity_subject, display_name)
       VALUES ($1,'b14a-smoke',$2,'Synthetic Gateway user')`,
      [ids.user, `synthetic-${ids.user}`],
    );
    await client.query(
      'INSERT INTO tenant_memberships (id, tenant_id, user_id) VALUES ($1,$2,$3)',
      [ids.membership, ids.tenant, ids.user],
    );
    await client.query(
      `INSERT INTO applications (id, tenant_id, app_key, name, status)
       VALUES ($1,$2,'gateway_smoke','Gateway smoke app','active')`,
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
       VALUES ($1,$2,$3,'gateway_reader','Gateway reader')`,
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
    return { ...ids, roleId: ids.role };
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
              (SELECT count(*) FROM knowledge_chunks c
               WHERE c.tenant_id = s.tenant_id AND c.application_id = s.application_id
                 AND c.source_id = s.id)::int AS chunks,
              (SELECT status FROM index_jobs j
               WHERE j.tenant_id = s.tenant_id AND j.application_id = s.application_id
                 AND j.source_id = s.id ORDER BY j.created_at DESC LIMIT 1) AS job_status,
              (SELECT error_code FROM index_jobs j
               WHERE j.tenant_id = s.tenant_id AND j.application_id = s.application_id
                 AND j.source_id = s.id ORDER BY j.created_at DESC LIMIT 1) AS error_code
       FROM knowledge_sources s
       WHERE s.tenant_id = $1 AND s.application_id = $2 AND s.id = $3`,
      [ids.tenant, ids.application, ids.source],
    );
    const row = result.rows[0];
    if (row?.current_generation_id)
      return { chunks: row.chunks, jobStatus: row.job_status };
    if (row?.job_status === 'failed')
      throw new Error(`INDEX_FAILED ${row.error_code}`);
    await sleep(1500);
  }
  throw new Error('INDEX_TIMEOUT');
}

async function ask(applicationId, question, jwt, tenantId) {
  const response = await fetch(
    `${gateway}/v1/apps/${applicationId}/ai/ask`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-tenant-id': tenantId,
        ...(jwt ? { authorization: `Bearer ${jwt}` } : {}),
      },
      body: JSON.stringify({ question }),
    },
  );
  const data = await response.json().catch(() => ({}));
  return {
    http: response.status,
    status: data.status,
    error: data.error,
    citations: data.citations?.length || 0,
    answer: data.answer,
  };
}

async function main() {
  const pool = new Pool(getDatabaseConfig());
  const suffix = randomUUID();
  const username = `b14a-gateway-${suffix}`;
  const password = randomBytes(32).toString('base64url');
  const clientId = `b14a-gateway-${suffix}`;
  let adminToken;
  let userId;
  let clientUuid;
  let ids;
  let membershipId;
  try {
    ids = await seed(pool);
    const indexed = await waitForIndex(pool, ids);
    console.log('index_job', indexed.jobStatus, 'chunks', indexed.chunks);
    if (indexed.jobStatus !== 'succeeded' || indexed.chunks < 1)
      throw new Error('Index did not produce chunks');

    adminToken = await token(
      `${keycloak}/realms/master/protocol/openid-connect/token`,
      {
        grant_type: 'password',
        client_id: 'admin-cli',
        username: process.env.KEYCLOAK_ADMIN,
        password: process.env.KEYCLOAK_ADMIN_PASSWORD,
      },
    );
    const realmUrl = `${keycloak}/admin/realms/${realm}`;
    const users = `${realmUrl}/users`;
    const createdUser = await request(
      users,
      {
        method: 'POST',
        headers: adminHeaders(adminToken),
        body: JSON.stringify({
          username,
          enabled: true,
          email: `${username}@example.test`,
          emailVerified: true,
          firstName: 'Synthetic',
          lastName: 'Gateway',
          requiredActions: [],
        }),
      },
      [201],
    );
    userId = createdUser.headers.get('location').split('/').at(-1);
    await request(
      `${users}/${userId}/reset-password`,
      {
        method: 'PUT',
        headers: adminHeaders(adminToken),
        body: JSON.stringify({ type: 'password', value: password, temporary: false }),
      },
      [204],
    );

    const clients = `${realmUrl}/clients`;
    const createdClient = await request(
      clients,
      {
        method: 'POST',
        headers: adminHeaders(adminToken),
        body: JSON.stringify({
          clientId,
          enabled: true,
          publicClient: true,
          standardFlowEnabled: false,
          directAccessGrantsEnabled: true,
          protocol: 'openid-connect',
          protocolMappers: [
            {
              name: 'digix-api-audience',
              protocol: 'openid-connect',
              protocolMapper: 'oidc-audience-mapper',
              config: {
                'included.client.audience': 'digix-api',
                'access.token.claim': 'true',
                'id.token.claim': 'false',
              },
            },
          ],
        }),
      },
      [201],
    );
    clientUuid = createdClient.headers.get('location').split('/').at(-1);

    const identity = await pool.query(
      `INSERT INTO identity_users (identity_issuer, identity_subject, display_name)
       VALUES ($1,$2,'Synthetic Gateway reader') RETURNING id`,
      [issuer, userId],
    );
    const membership = await pool.query(
      `INSERT INTO tenant_memberships (tenant_id, user_id) VALUES ($1,$2) RETURNING id`,
      [ids.tenant, identity.rows[0].id],
    );
    membershipId = membership.rows[0].id;
    await pool.query(
      `INSERT INTO app_membership_roles
         (tenant_id, application_id, membership_id, role_id)
       VALUES ($1,$2,$3,$4)`,
      [ids.tenant, ids.application, membershipId, ids.roleId],
    );

    const jwt = await token(
      `${keycloak}/realms/${realm}/protocol/openid-connect/token`,
      { grant_type: 'password', client_id: clientId, username, password },
    );
    const claims = JSON.parse(
      Buffer.from(jwt.split('.')[1], 'base64url').toString(),
    );
    if (claims.iss !== issuer)
      throw new Error('Keycloak issuer does not match OIDC_ISSUER');

    const question = 'Nhân viên có bao nhiêu ngày phép năm?';
    const answered = await ask(ids.application, question, jwt, ids.tenant);
    const unknown = await ask(
      ids.application,
      'Mức lương tháng của nhân viên là bao nhiêu?',
      jwt,
      ids.tenant,
    );
    const anonymous = await ask(ids.application, question, null, ids.tenant);
    const wrongTenant = await ask(
      ids.application,
      question,
      jwt,
      randomUUID(),
    );
    const wrongApp = await ask(
      randomUUID(),
      question,
      jwt,
      ids.tenant,
    );
    const invalidToken = await ask(
      ids.application,
      question,
      `${jwt.slice(0, -10)}invalidjwt`,
      ids.tenant,
    );

    // True expiry: issue a 1-second token from this client, restore it, wait.
    const clientUrl = `${clients}/${clientUuid}`;
    const clientConfig = await (
      await request(clientUrl, { headers: adminHeaders(adminToken) }, [200])
    ).json();
    const originalAttributes = clientConfig.attributes || {};
    await request(
      clientUrl,
      {
        method: 'PUT',
        headers: adminHeaders(adminToken),
        body: JSON.stringify({
          ...clientConfig,
          attributes: { ...originalAttributes, 'access.token.lifespan': '1' },
        }),
      },
      [204],
    );
    const shortLived = await token(
      `${keycloak}/realms/${realm}/protocol/openid-connect/token`,
      { grant_type: 'password', client_id: clientId, username, password },
    );
    const shortClaims = JSON.parse(
      Buffer.from(shortLived.split('.')[1], 'base64url').toString(),
    );
    console.log('short_token_ttl', shortClaims.exp - shortClaims.iat);
    await request(
      clientUrl,
      {
        method: 'PUT',
        headers: adminHeaders(adminToken),
        body: JSON.stringify({
          ...clientConfig,
          attributes: originalAttributes,
        }),
      },
      [204],
    );
    // The verifier allows 5 seconds of clock skew, so wait past that window.
    await sleep(6500);
    const expiredToken = await ask(
      ids.application,
      question,
      shortLived,
      ids.tenant,
    );

    await pool.query(
      `DELETE FROM app_membership_roles
       WHERE tenant_id = $1 AND application_id = $2 AND membership_id = $3`,
      [ids.tenant, ids.application, membershipId],
    );
    const revokedRole = await ask(ids.application, question, jwt, ids.tenant);

    // Gateway rate limit is 10 r/s with burst 20 per remote address.
    const bursts = await Promise.all(
      Array.from({ length: 40 }, () =>
        fetch(`${gateway}/v1/me`, {
          headers: { authorization: `Bearer ${jwt}` },
        }).then((response) => response.status),
      ),
    );
    const rateLimited = bursts.filter((status) => status === 429).length;

    const audit = await pool.query(
      `SELECT result, metadata FROM audit_logs
       WHERE tenant_id = $1 AND action = 'ai.ask'
       ORDER BY occurred_at DESC LIMIT 4`,
      [ids.tenant],
    );
    const auditText = JSON.stringify(audit.rows);
    const leaked =
      auditText.includes('12 ngày') ||
      auditText.includes(question) ||
      auditText.includes('Mức lương');
    const statuses = audit.rows.map((row) => row.metadata.status);

    const results = {
      answered,
      unknown,
      anonymous,
      wrongTenant,
      wrongApp,
      invalidToken,
      expiredToken,
      revokedRole,
    };
    for (const [name, result] of Object.entries(results))
      console.log(name, JSON.stringify(result));
    console.log('rate_limited', rateLimited, 'of', bursts.length);
    console.log('audit_statuses', JSON.stringify(statuses), 'content_leak', leaked);

    if (
      answered.http !== 200 ||
      answered.status !== 'answered' ||
      answered.citations < 1 ||
      !answered.answer?.includes('12 ngày') ||
      unknown.http !== 200 ||
      unknown.status !== 'no_evidence' ||
      anonymous.http !== 401 ||
      wrongTenant.http !== 403 ||
      wrongApp.http !== 404 ||
      invalidToken.http !== 401 ||
      expiredToken.http !== 401 ||
      revokedRole.http !== 403 ||
      rateLimited < 1 ||
      leaked ||
      !statuses.includes('answered') ||
      !statuses.includes('no_evidence')
    )
      throw new Error('Gateway assertion failed');
  } finally {
    if (adminToken && userId)
      await fetch(`${keycloak}/admin/realms/${realm}/users/${userId}`, {
        method: 'DELETE',
        headers: adminHeaders(adminToken),
      }).catch(() => {});
    if (adminToken && clientUuid)
      await fetch(`${keycloak}/admin/realms/${realm}/clients/${clientUuid}`, {
        method: 'DELETE',
        headers: adminHeaders(adminToken),
      }).catch(() => {});
    await pool.end();
  }
}

main().catch((error) => {
  console.error('GATEWAY_SMOKE_FAILED', error.message);
  process.exitCode = 1;
});
