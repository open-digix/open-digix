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
import { resolveTenantApp } from './assign';
import {
  getKeycloakAdminToken,
  loadKeycloakConnectionConfig,
  lookupKeycloakUserByUsername,
  obtainLocalUserAccessToken,
  parseHttpUrl,
  type KeycloakConnectionConfig,
} from './keycloak-helper';
import { loadDemoUsersManifest, type DemoUsersManifest } from './manifest';
import { assertDemoUsersAllowed, readDemoUserSecrets } from './secret-store';

export interface VerifyCheckResult {
  readonly scope: string;
  readonly target: string;
  readonly ok: boolean;
  readonly detail: string;
}

export interface DemoUsersVerifySummary {
  readonly ok: boolean;
  readonly phase: 'seed' | 'all';
  readonly checks: readonly VerifyCheckResult[];
}

export interface RunDemoUsersVerifyOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly manifest?: DemoUsersManifest;
  readonly manifestPath?: string;
  readonly secretFilePath?: string;
  readonly repoRoot?: string;
  readonly phase?: 'seed' | 'all';
  readonly skipHttp?: boolean;
  readonly gatewayUrl?: URL;
  readonly keycloakConfig?: KeycloakConnectionConfig;
  readonly pool?: Pool;
  readonly fetchImpl?: typeof fetch;
}

function sameRoleSet(
  actual: readonly string[],
  expected: readonly string[],
): boolean {
  const a = [...new Set(actual)].sort();
  const b = [...new Set(expected)].sort();
  if (a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

export async function runDemoUsersVerify(
  options: RunDemoUsersVerifyOptions = {},
): Promise<DemoUsersVerifySummary> {
  const env = options.env ?? process.env;
  assertDemoUsersAllowed(env);

  const phase = options.phase ?? 'all';
  const skipHttp = Boolean(options.skipHttp);
  const manifest =
    options.manifest ?? loadDemoUsersManifest(options.manifestPath);
  const secretFilePath =
    options.secretFilePath ?? env.DEMO_USERS_SECRET_FILE ?? '';
  const secrets = skipHttp
    ? {}
    : readDemoUserSecrets(secretFilePath, options.repoRoot);

  const kcConfig = options.keycloakConfig ?? loadKeycloakConnectionConfig(env);
  const gatewayUrl =
    options.gatewayUrl ??
    parseHttpUrl(
      'GATEWAY_URL',
      env.GATEWAY_URL?.trim() ||
        env.DEMO_API_BASE_URL?.trim() ||
        'http://gateway:9080',
    );
  const fetchImpl = options.fetchImpl ?? fetch;
  const adminToken = await getKeycloakAdminToken(kcConfig, fetchImpl);

  const ownsPool = !options.pool;
  const pool = options.pool ?? new Pool(getDatabaseConfig());
  const checks: VerifyCheckResult[] = [];

  try {
    // 1. Kiểm tra tenant
    const tenantIdBySlug = new Map<string, string>();
    for (const tenant of manifest.tenants) {
      const res = await pool.query<{ id: string; status: string }>(
        `SELECT id, status FROM tenants WHERE slug = $1`,
        [tenant.slug],
      );
      const row = res.rows[0];
      if (!row || row.status !== 'active') {
        checks.push({
          scope: 'db:tenant',
          target: tenant.slug,
          ok: false,
          detail: row ? `Tenant status is ${row.status}` : 'Tenant not found',
        });
      } else {
        tenantIdBySlug.set(tenant.slug, row.id);
        checks.push({
          scope: 'db:tenant',
          target: tenant.slug,
          ok: true,
          detail: `active (${row.id})`,
        });
      }
    }

    // 2. Resolve app IDs nếu kiểm tra cả phase B ('all')
    const appIdByTenantAndKey = new Map<string, string>();
    if (phase === 'all') {
      const pairs = new Set<string>();
      for (const user of manifest.users) {
        for (const r of user.appRoles) {
          pairs.add(`${user.tenantSlug}::${r.appKey}`);
        }
      }
      for (const pair of pairs) {
        const [tenantSlug, appKey] = pair.split('::');
        const tenantId = tenantIdBySlug.get(tenantSlug);
        if (!tenantId) continue;
        const resolved = await resolveTenantApp(pool, tenantId, appKey, env);
        if (!resolved || !resolved.publishedVersion) {
          checks.push({
            scope: 'db:app',
            target: `${tenantSlug}/${appKey}`,
            ok: false,
            detail: resolved
              ? 'Application exists but is not published'
              : 'Application not found',
          });
        } else {
          appIdByTenantAndKey.set(pair, resolved.appId);
          checks.push({
            scope: 'db:app',
            target: `${tenantSlug}/${appKey}`,
            ok: true,
            detail: `published v${resolved.publishedVersion} (${resolved.appId})`,
          });
        }
      }
    }

    // 3. Kiểm tra từng user: Keycloak sub <-> identity_users <-> membership <-> tenant roles <-> app roles + Gateway /v1/me
    for (const user of manifest.users) {
      const kcUser = await lookupKeycloakUserByUsername(
        kcConfig,
        adminToken,
        user.username,
        fetchImpl,
      );
      if (!kcUser || kcUser.enabled === false) {
        checks.push({
          scope: 'keycloak',
          target: user.username,
          ok: false,
          detail: kcUser
            ? 'Keycloak user is disabled'
            : 'Keycloak user missing',
        });
        continue;
      }
      if (
        kcUser.email &&
        kcUser.email.toLowerCase() !== user.email.toLowerCase()
      ) {
        checks.push({
          scope: 'keycloak',
          target: user.username,
          ok: false,
          detail: 'Keycloak email does not match manifest',
        });
        continue;
      }

      const idRes = await pool.query<{ id: string; status: string }>(
        `SELECT id, status FROM identity_users
         WHERE identity_issuer = $1 AND identity_subject = $2`,
        [kcConfig.issuer, kcUser.id],
      );
      const identityRow = idRes.rows[0];
      if (!identityRow || identityRow.status !== 'active') {
        checks.push({
          scope: 'db:identity',
          target: user.username,
          ok: false,
          detail: identityRow
            ? `identity_user status=${identityRow.status}`
            : 'identity_user missing for Keycloak sub',
        });
        continue;
      }

      const memRes = await pool.query<{
        id: string;
        tenant_id: string;
        tenant_slug: string;
        status: string;
      }>(
        `SELECT tm.id, tm.tenant_id, t.slug AS tenant_slug, tm.status
         FROM tenant_memberships tm
         JOIN tenants t ON t.id = tm.tenant_id
         WHERE tm.user_id = $1`,
        [identityRow.id],
      );
      const activeMemberships = memRes.rows.filter(
        (m) => m.status === 'active',
      );
      const expectedMembership = activeMemberships.find(
        (m) => m.tenant_slug === user.tenantSlug,
      );
      const unexpectedTenants = activeMemberships.filter(
        (m) => m.tenant_slug !== user.tenantSlug,
      );

      if (!expectedMembership || unexpectedTenants.length > 0) {
        checks.push({
          scope: 'db:membership',
          target: user.username,
          ok: false,
          detail: !expectedMembership
            ? `Missing active membership in ${user.tenantSlug}`
            : `Unexpected memberships in: ${unexpectedTenants.map((t) => t.tenant_slug).join(', ')}`,
        });
        continue;
      }

      // Kiểm tra đúng role tenant (và không có role thừa)
      const tenantRoleRes = await pool.query<{ code: string }>(
        `SELECT tr.code
         FROM membership_roles mr
         JOIN tenant_roles tr ON tr.id = mr.role_id AND tr.tenant_id = mr.tenant_id
         WHERE mr.tenant_id = $1 AND mr.membership_id = $2`,
        [expectedMembership.tenant_id, expectedMembership.id],
      );
      const actualTenantRoles = tenantRoleRes.rows.map((r) => r.code);
      const tenantRolesOk = sameRoleSet(actualTenantRoles, user.tenantRoles);
      checks.push({
        scope: 'db:tenant-roles',
        target: user.username,
        ok: tenantRolesOk,
        detail: tenantRolesOk
          ? `roles=[${actualTenantRoles.join(',')}]`
          : `expected=[${user.tenantRoles.join(',')}] actual=[${actualTenantRoles.join(',')}]`,
      });

      // Kiểm tra app roles ở phase 'all' (kể cả sự vắng mặt quyền ngoài manifest)
      if (phase === 'all') {
        const appRoleRes = await pool.query<{
          application_id: string;
          role_code: string;
          is_system: boolean;
        }>(
          `SELECT amr.application_id, ar.code AS role_code, ar.is_system
           FROM app_membership_roles amr
           JOIN application_roles ar
             ON ar.id = amr.role_id
            AND ar.tenant_id = amr.tenant_id
            AND ar.application_id = amr.application_id
           WHERE amr.membership_id = $1`,
          [expectedMembership.id],
        );

        const isAdmin = user.tenantRoles.includes('tenant_admin');
        // Với admin, cho phép có designer/publisher trên các app họ tự dựng; kiểm chặt non-admin
        const actualBusinessPairs = appRoleRes.rows
          .filter((r) => !(isAdmin && r.is_system))
          .map((r) => `${r.application_id}:${r.role_code}`);
        const expectedPairs = user.appRoles.map((r) => {
          const appId = appIdByTenantAndKey.get(
            `${user.tenantSlug}::${r.appKey}`,
          );
          return appId
            ? `${appId}:${r.roleCode}`
            : `missing:${r.appKey}:${r.roleCode}`;
        });

        const appRolesOk = sameRoleSet(actualBusinessPairs, expectedPairs);
        checks.push({
          scope: 'db:app-roles',
          target: user.username,
          ok: appRolesOk,
          detail: appRolesOk
            ? `matched ${expectedPairs.length} expected app role(s)`
            : `expected=[${expectedPairs.join(',')}] actual=[${actualBusinessPairs.join(',')}]`,
        });
      }

      // Gateway smoke: GET /v1/me (và GET /v1/runtime/apps ở phase 'all')
      if (!skipHttp) {
        const password = secrets[user.username];
        if (!password) {
          checks.push({
            scope: 'http:me',
            target: user.username,
            ok: false,
            detail: 'Password missing in secret file',
          });
          continue;
        }
        try {
          const token = await obtainLocalUserAccessToken(
            kcConfig,
            user.username,
            password,
            fetchImpl,
          );
          const meUrl = new URL('/v1/me', gatewayUrl);
          const meRes = await fetchImpl(meUrl, {
            headers: {
              authorization: `Bearer ${token}`,
              'x-tenant-id': expectedMembership.tenant_id,
            },
          });
          if (!meRes.ok) {
            checks.push({
              scope: 'http:me',
              target: user.username,
              ok: false,
              detail: `GET /v1/me returned HTTP ${meRes.status}`,
            });
            continue;
          }
          const meJson = (await meRes.json()) as {
            memberships?: Array<{
              tenant?: { slug?: string };
              roles?: string[];
            }>;
          };
          const matchedMem = (meJson.memberships ?? []).find(
            (m) => m.tenant?.slug === user.tenantSlug,
          );
          const meOk = Boolean(
            matchedMem && sameRoleSet(matchedMem.roles ?? [], user.tenantRoles),
          );
          checks.push({
            scope: 'http:me',
            target: user.username,
            ok: meOk,
            detail: meOk
              ? `200 OK tenant=${user.tenantSlug}`
              : `GET /v1/me tenant/role mismatch`,
          });

          if (phase === 'all' && !user.tenantRoles.includes('tenant_admin')) {
            const runtimeAppsUrl = new URL('/v1/runtime/apps', gatewayUrl);
            const rtRes = await fetchImpl(runtimeAppsUrl, {
              headers: {
                authorization: `Bearer ${token}`,
                'x-tenant-id': expectedMembership.tenant_id,
              },
            });
            if (!rtRes.ok) {
              checks.push({
                scope: 'http:runtime-apps',
                target: user.username,
                ok: false,
                detail: `GET /v1/runtime/apps returned HTTP ${rtRes.status}`,
              });
            } else {
              const rtJson = (await rtRes.json()) as {
                items?: Array<{ appId: string }>;
              };
              const actualAppIds = (rtJson.items ?? []).map((i) => i.appId);
              const expectedAppIds = [
                ...new Set(
                  user.appRoles
                    .map((r) =>
                      appIdByTenantAndKey.get(
                        `${user.tenantSlug}::${r.appKey}`,
                      ),
                    )
                    .filter((id): id is string => Boolean(id)),
                ),
              ];
              const rtOk = sameRoleSet(actualAppIds, expectedAppIds);
              checks.push({
                scope: 'http:runtime-apps',
                target: user.username,
                ok: rtOk,
                detail: rtOk
                  ? `200 OK visible apps=${actualAppIds.length}`
                  : `expected appIds=[${expectedAppIds.join(',')}] actual=[${actualAppIds.join(',')}]`,
              });
            }
          }
        } catch (error) {
          checks.push({
            scope: 'http:me',
            target: user.username,
            ok: false,
            detail:
              error instanceof Error ? error.message : 'HTTP smoke failed',
          });
        }
      }
    }
  } finally {
    if (ownsPool) {
      await pool.end();
    }
  }

  return {
    ok: checks.length > 0 && checks.every((c) => c.ok),
    phase,
    checks,
  };
}

export function formatVerifySummaryTable(
  summary: DemoUsersVerifySummary,
): string {
  const header = 'scope | target | result | detail';
  const rows = summary.checks.map(
    (c) => `${c.scope} | ${c.target} | ${c.ok ? 'PASS' : 'FAIL'} | ${c.detail}`,
  );
  return [header, ...rows].join('\n');
}
