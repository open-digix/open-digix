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

// Runs only inside the dedicated API container. Writes temporary JWTs to a
// mode-600 file there; never prints tokens, credentials or response bodies.
const { randomUUID, randomBytes } = require('node:crypto');
const { writeFileSync, readFileSync, unlinkSync } = require('node:fs');
const { Pool } = require('/app/node_modules/pg');
const { getDatabaseConfig } = require('/app/dist/database/database.config.js');

const file = '/tmp/b14a-d3-fixture.json';
const keycloak = process.env.KEYCLOAK_INTERNAL_URL;
const realm = process.env.KEYCLOAK_REALM;
const issuer = process.env.OIDC_ISSUER;
const adminUrl = `${keycloak}/admin/realms/${realm}`;
const adminHeaders = (jwt) => ({
  authorization: `Bearer ${jwt}`,
  'content-type': 'application/json',
});
async function req(url, options, statuses) {
  const result = await fetch(url, options);
  if (!statuses.includes(result.status))
    throw new Error(`Keycloak HTTP ${result.status} on ${new URL(url).pathname}`);
  return result;
}
async function token(url, fields) {
  const response = await req(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields),
  }, [200]);
  return (await response.json()).access_token;
}
async function admin() {
  return token(`${keycloak}/realms/master/protocol/openid-connect/token`, {
    client_id: 'admin-cli', grant_type: 'password',
    username: process.env.KEYCLOAK_ADMIN,
    password: process.env.KEYCLOAK_ADMIN_PASSWORD,
  });
}
async function createIdentity(adminToken, clientId, label, tenantId, pool) {
  const username = `b14a-d3-${label}-${randomUUID()}`;
  const password = randomBytes(24).toString('base64url');
  const created = await req(`${adminUrl}/users`, {
    method: 'POST',
    headers: adminHeaders(adminToken),
    body: JSON.stringify({
      username, enabled: true, emailVerified: true,
      email: `${username}@example.test`,
      firstName: 'Synthetic', lastName: label, requiredActions: [],
    }),
  }, [201]);
  const userId = created.headers.get('location').split('/').at(-1);
  await req(`${adminUrl}/users/${userId}/reset-password`, {
    method: 'PUT', headers: adminHeaders(adminToken),
    body: JSON.stringify({ type: 'password', value: password, temporary: false }),
  }, [204]);
  const jwt = await token(
    `${keycloak}/realms/${realm}/protocol/openid-connect/token`,
    { grant_type: 'password', client_id: clientId, username, password },
  );
  const identity = await pool.query(
    `INSERT INTO identity_users (identity_issuer, identity_subject, display_name)
     VALUES ($1, $2, 'B14a synthetic D3') RETURNING id`,
    [issuer, userId],
  );
  const membership = await pool.query(
    `INSERT INTO tenant_memberships (tenant_id, user_id)
     VALUES ($1, $2) RETURNING id`,
    [tenantId, identity.rows[0].id],
  );
  return { userId, membershipId: membership.rows[0].id, jwt };
}
async function seed(pool, users, tenants) {
  const ids = {
    erpApp: randomUUID(), crmApp: randomUUID(),
    erpVersion: randomUUID(), crmVersion: randomUUID(),
    erpRole: randomUUID(), crmRole: randomUUID(), record: randomUUID(),
  };
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const [appId, appKey, name] of [
      [ids.erpApp, 'b14a_erp', 'B14a synthetic ERP'],
      [ids.crmApp, 'b14a_crm', 'B14a synthetic CRM'],
    ])
      await client.query(
        `INSERT INTO applications (id, tenant_id, app_key, name, status)
         VALUES ($1, $2, $3, $4, 'active')`,
        [appId, tenants.owner, appKey, name],
      );
    for (const [appId, versionId, name, feature, resource] of [
      [ids.erpApp, ids.erpVersion, 'B14a synthetic ERP', 'erp.materials', 'materials'],
      [ids.crmApp, ids.crmVersion, 'B14a synthetic CRM', 'crm.customers', 'customers'],
    ]) {
      const definition = {
        schemaVersion: '2.5', appId, version: 1, name,
        features: [{ id: feature, version: 1 }],
        pages: [{
          id: resource, label: resource, path: `/${resource}`, layout: 'single',
          components: [{
            id: `${resource}-table`, type: 'table', featureId: feature,
            resource, zone: 'main',
          }],
        }],
      };
      await client.query(
        `INSERT INTO application_versions
           (id, tenant_id, application_id, version, schema_version, status,
            definition, definition_checksum, pinned_catalog_version,
            created_by_membership_id, published_by_membership_id, published_at)
         VALUES ($1,$2,$3,1,'2.5','published',$4,repeat('a',64),
                 '2026-11-demo-1',$5,$5,now())`,
        [versionId, tenants.owner, appId, definition, users.owner.membershipId],
      );
    }
    for (const [appId, roleId, code, name, memberId] of [
      [ids.erpApp, ids.erpRole, 'publisher', 'D3 owner', users.owner.membershipId],
      [ids.crmApp, ids.crmRole, 'b14a_reader', 'D3 reader', users.reader.membershipId],
    ]) {
      await client.query(
        `INSERT INTO application_roles (id, tenant_id, application_id, code, name)
         VALUES ($1,$2,$3,$4,$5)`,
        [roleId, tenants.owner, appId, code, name],
      );
      await client.query(
        `INSERT INTO app_membership_roles
           (tenant_id, application_id, membership_id, role_id)
         VALUES ($1,$2,$3,$4)`,
        [tenants.owner, appId, memberId, roleId],
      );
    }
    for (const permission of [
      'erp.materials.materials.create', 'erp.materials.materials.read', 'share.manage',
    ])
      await client.query(
        `INSERT INTO application_role_permissions
           (tenant_id, application_id, role_id, permission)
         VALUES ($1,$2,$3,$4)`,
        [tenants.owner, ids.erpApp, ids.erpRole, permission],
      );
    for (const permission of [
      'crm.customers.customers.read', 'erp.materials.materials.read',
    ])
      await client.query(
        `INSERT INTO application_role_permissions
           (tenant_id, application_id, role_id, permission)
         VALUES ($1,$2,$3,$4)`,
        [tenants.owner, ids.crmApp, ids.crmRole, permission],
      );
    await client.query(
      `INSERT INTO business_records
         (id, tenant_id, application_id, application_version_id,
          requester_membership_id, data)
       VALUES ($1,$2,$3,$4,$5,'{"purpose":"B14a synthetic D3 file smoke"}')`,
      [ids.record, tenants.owner, ids.erpApp, ids.erpVersion, users.owner.membershipId],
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
async function setup() {
  const pool = new Pool(getDatabaseConfig());
  const adminToken = await admin();
  const state = { userIds: [] };
  try {
    const created = await req(`${adminUrl}/clients`, {
      method: 'POST', headers: adminHeaders(adminToken),
      body: JSON.stringify({
        clientId: `b14a-d3-${randomUUID()}`, enabled: true, publicClient: true,
        standardFlowEnabled: false, directAccessGrantsEnabled: true,
        protocol: 'openid-connect',
        protocolMappers: [{
          name: 'digix-api-audience', protocol: 'openid-connect',
          protocolMapper: 'oidc-audience-mapper',
          config: {
            'included.client.audience': 'digix-api',
            'access.token.claim': 'true', 'id.token.claim': 'false',
          },
        }],
      }),
    }, [201]);
    state.clientUuid = created.headers.get('location').split('/').at(-1);
    const clientInfo = await (
      await req(`${adminUrl}/clients/${state.clientUuid}`, {
        headers: adminHeaders(adminToken),
      }, [200])
    ).json();
    const clientId = clientInfo.clientId;
    const tenants = { owner: randomUUID(), other: randomUUID() };
    await pool.query(
      `INSERT INTO tenants (id,slug,name) VALUES
       ($1,$2,'B14a D3 owner'),($3,$4,'B14a D3 other')`,
      [tenants.owner, `b14a-d3-${tenants.owner.slice(0,8)}`,
       tenants.other, `b14a-d3-${tenants.other.slice(0,8)}`],
    );
    const users = {};
    for (const [label, tenantId] of [
      ['owner', tenants.owner], ['reader', tenants.owner], ['other', tenants.other],
    ]) {
      users[label] = await createIdentity(
        adminToken, clientId, label, tenantId, pool,
      );
      state.userIds.push(users[label].userId);
    }
    const apps = await seed(pool, users, tenants);
    Object.assign(state, { tenants, apps, tokens: {
      owner: users.owner.jwt, reader: users.reader.jwt, other: users.other.jwt,
    } });
    writeFileSync(file, JSON.stringify(state), { mode: 0o600 });
    console.log('PASS synthetic D3 fixture seeded');
  } catch (error) {
    for (const id of state.userIds)
      await fetch(`${adminUrl}/users/${id}`, {
        method: 'DELETE', headers: adminHeaders(adminToken),
      }).catch(() => {});
    if (state.clientUuid)
      await fetch(`${adminUrl}/clients/${state.clientUuid}`, {
        method: 'DELETE', headers: adminHeaders(adminToken),
      }).catch(() => {});
    throw error;
  } finally {
    await pool.end();
  }
}
async function cleanup() {
  const state = JSON.parse(readFileSync(file, 'utf8'));
  const jwt = await admin();
  for (const id of state.userIds)
    await req(`${adminUrl}/users/${id}`, {
      method: 'DELETE', headers: adminHeaders(jwt),
    }, [204, 404]);
  await req(`${adminUrl}/clients/${state.clientUuid}`, {
    method: 'DELETE', headers: adminHeaders(jwt),
  }, [204, 404]);
  unlinkSync(file);
  console.log('PASS temporary Keycloak identities removed');
}
async function refresh() {
  const state = JSON.parse(readFileSync(file, 'utf8'));
  const jwt = await admin();
  const info = await (
    await req(`${adminUrl}/clients/${state.clientUuid}`, {
      headers: adminHeaders(jwt),
    }, [200])
  ).json();
  for (const [index, label] of ['owner', 'reader', 'other'].entries()) {
    const password = randomBytes(24).toString('base64url');
    await req(`${adminUrl}/users/${state.userIds[index]}/reset-password`, {
      method: 'PUT', headers: adminHeaders(jwt),
      body: JSON.stringify({ type: 'password', value: password, temporary: false }),
    }, [204]);
    const user = await (
      await req(`${adminUrl}/users/${state.userIds[index]}`, {
        headers: adminHeaders(jwt),
      }, [200])
    ).json();
    state.tokens[label] = await token(
      `${keycloak}/realms/${realm}/protocol/openid-connect/token`,
      {
        grant_type: 'password', client_id: info.clientId,
        username: user.username, password,
      },
    );
  }
  writeFileSync(file, JSON.stringify(state), { mode: 0o600 });
  console.log('PASS synthetic D3 tokens refreshed');
}
const command = process.argv[2];
(command === 'cleanup' ? cleanup() : command === 'refresh' ? refresh() : setup()).catch((error) => {
  console.error('D3_FIXTURE_FAILED', error.message);
  process.exitCode = 1;
});
