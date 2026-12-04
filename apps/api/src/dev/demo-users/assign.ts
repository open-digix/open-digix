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
import { getDatabaseConfig } from '../../database/database.config';
import {
  loadKeycloakConnectionConfig,
  obtainLocalUserAccessToken,
  parseHttpUrl,
  type KeycloakConnectionConfig,
} from './keycloak-helper';
import { loadDemoUsersManifest, type DemoUsersManifest } from './manifest';
import { assertDemoUsersAllowed, readDemoUserSecrets } from './secret-store';

export type AssignRoleStatus = 'assigned' | 'existing' | 'would_assign';

export interface AssignRoleResult {
  readonly tenantSlug: string;
  readonly username: string;
  readonly appKey: string;
  readonly appId: string;
  readonly roleCode: string;
  readonly status: AssignRoleStatus;
}

export interface DemoUsersAssignSummary {
  readonly dryRun: boolean;
  readonly results: readonly AssignRoleResult[];
}

export interface RunDemoUsersAssignOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly manifest?: DemoUsersManifest;
  readonly manifestPath?: string;
  readonly secretFilePath?: string;
  readonly repoRoot?: string;
  readonly dryRun?: boolean;
  readonly apiBaseUrl?: URL;
  readonly keycloakConfig?: KeycloakConnectionConfig;
  readonly pool?: Pool;
  readonly fetchImpl?: typeof fetch;
}

interface ResolvedAppInfo {
  readonly appId: string;
  readonly appKey: string;
  readonly name: string;
  readonly publishedVersion: number | null;
}

function appEnvOverrideKey(appKey: string): string {
  return `DEMO_APP_ID_${appKey.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;
}

export async function resolveTenantApp(
  pool: Pool,
  tenantId: string,
  appKey: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<ResolvedAppInfo | null> {
  const envOverride = env[appEnvOverrideKey(appKey)]?.trim();
  const normalizedTarget = appKey.toLowerCase().replaceAll('_', '-');

  const query = envOverride
    ? {
        sql: `SELECT a.id, a.app_key, a.name,
                     MAX(CASE WHEN av.status = 'published' THEN av.version END) AS published_version
              FROM applications a
              LEFT JOIN application_versions av
                ON av.tenant_id = a.tenant_id AND av.application_id = a.id
              WHERE a.tenant_id = $1 AND a.id = $2
              GROUP BY a.id, a.app_key, a.name`,
        params: [tenantId, envOverride],
      }
    : {
        sql: `SELECT a.id, a.app_key, a.name,
                     MAX(CASE WHEN av.status = 'published' THEN av.version END) AS published_version
              FROM applications a
              LEFT JOIN application_versions av
                ON av.tenant_id = a.tenant_id AND av.application_id = a.id
              WHERE a.tenant_id = $1
                AND (
                  lower(replace(a.app_key, '_', '-')) = $2
                  OR lower(a.name) = lower($3)
                )
              GROUP BY a.id, a.app_key, a.name
              ORDER BY a.created_at DESC
              LIMIT 1`,
        params: [tenantId, normalizedTarget, appKey],
      };

  const res = await pool.query<{
    id: string;
    app_key: string;
    name: string;
    published_version: number | null;
  }>(query.sql, query.params);

  const row = res.rows[0];
  if (!row) return null;
  return {
    appId: row.id,
    appKey: row.app_key,
    name: row.name,
    publishedVersion:
      row.published_version !== null && row.published_version !== undefined
        ? Number(row.published_version)
        : null,
  };
}

export async function assertMembershipIdentity(
  pool: Pool,
  input: {
    tenantId: string;
    membershipId: string;
    email: string;
    issuer: string;
    username: string;
  },
): Promise<void> {
  const res = await pool.query<{
    identity_issuer: string;
    email: string | null;
    email_count: number;
  }>(
    `/* demo-users:membership-identity */
     SELECT iu.identity_issuer,
            iu.email,
            (SELECT count(*)::int
               FROM identity_users other
              WHERE lower(other.email) = lower($3)) AS email_count
       FROM tenant_memberships tm
       JOIN identity_users iu ON iu.id = tm.user_id
      WHERE tm.tenant_id = $1 AND tm.id = $2 AND tm.status = 'active'`,
    [input.tenantId, input.membershipId, input.email],
  );
  const row = res.rows[0];
  if (
    !row ||
    row.identity_issuer !== input.issuer ||
    (row.email ?? '').toLowerCase() !== input.email.toLowerCase() ||
    Number(row.email_count) !== 1
  ) {
    throw new Error(
      `Membership for ${input.username} cannot be matched to a single identity by email; fix the duplicate email before assigning roles.`,
    );
  }
}

export async function runDemoUsersAssign(
  options: RunDemoUsersAssignOptions = {},
): Promise<DemoUsersAssignSummary> {
  const env = options.env ?? process.env;
  assertDemoUsersAllowed(env);

  const dryRun = Boolean(options.dryRun);
  const manifest =
    options.manifest ?? loadDemoUsersManifest(options.manifestPath);
  const secretFilePath =
    options.secretFilePath ?? env.DEMO_USERS_SECRET_FILE ?? '';
  const secrets = readDemoUserSecrets(secretFilePath, options.repoRoot);

  const kcConfig = options.keycloakConfig ?? loadKeycloakConnectionConfig(env);
  const apiBaseUrl =
    options.apiBaseUrl ??
    parseHttpUrl(
      'DEMO_API_BASE_URL',
      env.DEMO_API_BASE_URL?.trim() ||
        env.GATEWAY_URL?.trim() ||
        'http://gateway:9080',
    );
  const fetchImpl = options.fetchImpl ?? fetch;

  const ownsPool = !options.pool;
  const pool = options.pool ?? new Pool(getDatabaseConfig());
  const results: AssignRoleResult[] = [];

  try {
    // Nhóm user có appRoles theo tenantSlug
    const usersWithAppRoles = manifest.users.filter(
      (u) => u.appRoles.length > 0,
    );
    const tenantSlugs = [
      ...new Set(usersWithAppRoles.map((u) => u.tenantSlug)),
    ];

    for (const tenantSlug of tenantSlugs) {
      const tenantRes = await pool.query<{ id: string }>(
        `SELECT id FROM tenants WHERE slug = $1 AND status = 'active'`,
        [tenantSlug],
      );
      const tenantId = tenantRes.rows[0]?.id;
      if (!tenantId) {
        throw new Error(
          `Tenant "${tenantSlug}" not found or inactive. Run demo:users:seed first.`,
        );
      }

      const tenantAdmin = manifest.users.find(
        (u) =>
          u.tenantSlug === tenantSlug && u.tenantRoles.includes('tenant_admin'),
      );
      if (!tenantAdmin) {
        throw new Error(
          `No tenant_admin defined in manifest for tenant "${tenantSlug}".`,
        );
      }
      const adminPassword = secrets[tenantAdmin.username];
      if (!adminPassword) {
        throw new Error(
          `Missing password in secret file for admin "${tenantAdmin.username}".`,
        );
      }

      const adminToken = await obtainLocalUserAccessToken(
        kcConfig,
        tenantAdmin.username,
        adminPassword,
        fetchImpl,
      );

      const authHeaders = {
        authorization: `Bearer ${adminToken}`,
        'x-tenant-id': tenantId,
        'content-type': 'application/json',
      };

      const tenantUsers = usersWithAppRoles.filter(
        (u) => u.tenantSlug === tenantSlug,
      );
      const requiredAppKeys = [
        ...new Set(tenantUsers.flatMap((u) => u.appRoles.map((r) => r.appKey))),
      ];

      // 1. Resolve và kiểm tra publish + vai trò tồn tại cho từng app
      const appByKey = new Map<
        string,
        {
          appId: string;
          availableRoles: Set<string>;
          membersByEmail: Map<
            string,
            { membershipId: string; roles: Set<string> }
          >;
        }
      >();

      for (const appKey of requiredAppKeys) {
        const resolved = await resolveTenantApp(pool, tenantId, appKey, env);
        if (!resolved) {
          throw new Error(
            `Application "${appKey}" not found in tenant "${tenantSlug}". Create and publish it in Builder first.`,
          );
        }
        if (!resolved.publishedVersion) {
          throw new Error(
            `Application "${appKey}" (${resolved.appId}) in tenant "${tenantSlug}" is not published yet.`,
          );
        }

        const rolesUrl = new URL(
          `/v1/apps/${encodeURIComponent(resolved.appId)}/roles`,
          apiBaseUrl,
        );
        const rolesRes = await fetchImpl(rolesUrl, { headers: authHeaders });
        if (!rolesRes.ok) {
          throw new Error(
            `GET /v1/apps/${resolved.appId}/roles failed with HTTP ${rolesRes.status}`,
          );
        }
        const rolesData = (await rolesRes.json()) as {
          roles?: Array<{ code: string }>;
        };
        const availableRoles = new Set(
          (rolesData.roles ?? []).map((r) => r.code),
        );

        const membershipsUrl = new URL(
          `/v1/apps/${encodeURIComponent(resolved.appId)}/memberships`,
          apiBaseUrl,
        );
        const memRes = await fetchImpl(membershipsUrl, {
          headers: authHeaders,
        });
        if (!memRes.ok) {
          throw new Error(
            `GET /v1/apps/${resolved.appId}/memberships failed with HTTP ${memRes.status}`,
          );
        }
        const memData = (await memRes.json()) as {
          memberships?: Array<{
            membershipId: string;
            email: string | null;
            roles: string[];
          }>;
        };
        const membersByEmail = new Map<
          string,
          { membershipId: string; roles: Set<string> }
        >();
        for (const m of memData.memberships ?? []) {
          if (m.email) {
            membersByEmail.set(m.email.toLowerCase(), {
              membershipId: m.membershipId,
              roles: new Set(m.roles ?? []),
            });
          }
        }

        appByKey.set(appKey, {
          appId: resolved.appId,
          availableRoles,
          membersByEmail,
        });
      }

      // 2. Xác nhận trước mọi roleCode đều tồn tại trên app đã publish rồi mới cấp
      for (const user of tenantUsers) {
        for (const expected of user.appRoles) {
          const appInfo = appByKey.get(expected.appKey)!;
          if (!appInfo.availableRoles.has(expected.roleCode)) {
            throw new Error(
              `Role "${expected.roleCode}" does not exist on published app "${expected.appKey}" in tenant "${tenantSlug}". Republish app after defining the role.`,
            );
          }
          if (!appInfo.membersByEmail.has(user.email.toLowerCase())) {
            throw new Error(
              `Active membership not found for ${user.username} (${user.email}) in tenant "${tenantSlug}". Run demo:users:seed first.`,
            );
          }
        }
      }

      // 2b. Đối chiếu membership tìm theo email với DB: email phải thuộc đúng MỘT identity
      // của issuer hiện tại, nếu không thì dừng (tránh cấp nhầm tài khoản trùng email).
      for (const user of tenantUsers) {
        const firstApp = appByKey.get(user.appRoles[0].appKey)!;
        const member = firstApp.membersByEmail.get(user.email.toLowerCase())!;
        await assertMembershipIdentity(pool, {
          tenantId,
          membershipId: member.membershipId,
          email: user.email,
          issuer: kcConfig.issuer,
          username: user.username,
        });
      }

      // 3. Cấp quyền qua PUT /v1/apps/:appId/memberships/:membershipId/roles (giữ kiểm quyền + audit)
      for (const user of tenantUsers) {
        for (const expected of user.appRoles) {
          const appInfo = appByKey.get(expected.appKey)!;
          const member = appInfo.membersByEmail.get(user.email.toLowerCase())!;

          if (member.roles.has(expected.roleCode)) {
            results.push({
              tenantSlug,
              username: user.username,
              appKey: expected.appKey,
              appId: appInfo.appId,
              roleCode: expected.roleCode,
              status: 'existing',
            });
            continue;
          }

          if (dryRun) {
            results.push({
              tenantSlug,
              username: user.username,
              appKey: expected.appKey,
              appId: appInfo.appId,
              roleCode: expected.roleCode,
              status: 'would_assign',
            });
            continue;
          }

          const assignUrl = new URL(
            `/v1/apps/${encodeURIComponent(appInfo.appId)}/memberships/${encodeURIComponent(member.membershipId)}/roles`,
            apiBaseUrl,
          );
          const putRes = await fetchImpl(assignUrl, {
            method: 'PUT',
            headers: authHeaders,
            body: JSON.stringify({ roleCode: expected.roleCode }),
          });

          if (putRes.status === 409) {
            results.push({
              tenantSlug,
              username: user.username,
              appKey: expected.appKey,
              appId: appInfo.appId,
              roleCode: expected.roleCode,
              status: 'existing',
            });
            continue;
          }
          if (!putRes.ok) {
            throw new Error(
              `Assign role "${expected.roleCode}" to ${user.username} on "${expected.appKey}" failed with HTTP ${putRes.status}`,
            );
          }

          member.roles.add(expected.roleCode);
          results.push({
            tenantSlug,
            username: user.username,
            appKey: expected.appKey,
            appId: appInfo.appId,
            roleCode: expected.roleCode,
            status: 'assigned',
          });
        }
      }
    }
  } finally {
    if (ownsPool) {
      await pool.end();
    }
  }

  return { dryRun, results };
}

export function formatAssignSummaryTable(
  summary: DemoUsersAssignSummary,
): string {
  const header = 'tenant | username | appKey | roleCode | status';
  const rows = summary.results.map(
    (r) =>
      `${r.tenantSlug} | ${r.username} | ${r.appKey} | ${r.roleCode} | ${r.status}`,
  );
  return [header, ...rows].join('\n');
}
