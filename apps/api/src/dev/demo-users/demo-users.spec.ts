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

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Pool, PoolClient } from 'pg';
import { assertMembershipIdentity, runDemoUsersAssign } from './assign';
import type { KeycloakConnectionConfig } from './keycloak-helper';
import {
  loadDemoUsersManifest,
  validateDemoUsersManifest,
  type DemoUsersManifest,
} from './manifest';
import {
  assertDemoUsersAllowed,
  assertSecretFileOutsideRepo,
  loadOrGenerateDemoUserSecrets,
  persistDemoUserSecrets,
  readDemoUserSecrets,
} from './secret-store';
import { formatSeedSummaryTable, runDemoUsersSeed } from './seed';
import { runDemoUsersVerify } from './verify';

const LOCAL_ENV: NodeJS.ProcessEnv = {
  DEMO_USERS_ENABLED: 'true',
  NODE_ENV: 'test',
  OIDC_ISSUER: 'http://localhost:8080/realms/digix',
};

const KC_CONFIG: KeycloakConnectionConfig = {
  keycloakInternalUrl: new URL('http://keycloak.local:8080'),
  keycloakRealm: 'digix',
  keycloakAdmin: 'admin',
  keycloakAdminPassword: 'admin-local-test-password',
  issuer: 'http://localhost:8080/realms/digix',
  webClientId: 'digix-web',
  webRedirectUri: 'http://localhost:3000/api/auth/callback/keycloak',
  directGrantClientId: 'digix-test-direct',
};

const SMALL_MANIFEST: DemoUsersManifest = {
  version: 1,
  tenants: [{ slug: 'demo_a', name: 'Demo A' }],
  users: [
    {
      tenantSlug: 'demo_a',
      username: 'admin.a',
      email: 'admin.a@example.test',
      displayName: 'Admin A',
      tenantRoles: ['tenant_admin'],
      appRoles: [],
    },
    {
      tenantSlug: 'demo_a',
      username: 'buyer.a',
      email: 'buyer.a@example.test',
      displayName: 'Buyer A',
      tenantRoles: [],
      appRoles: [{ appKey: 'erp-a', roleCode: 'buyer' }],
    },
    {
      tenantSlug: 'demo_a',
      username: 'sales.a',
      email: 'sales.a@example.test',
      displayName: 'Sales A',
      tenantRoles: [],
      appRoles: [{ appKey: 'crm-a', roleCode: 'sales' }],
    },
  ],
};

function makeJsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function toUrl(input: string | URL | Request): URL {
  if (typeof input === 'string') return new URL(input);
  if (input instanceof URL) return input;
  return new URL(input.url);
}

function bodyToString(body: BodyInit | null | undefined): string {
  if (typeof body === 'string') return body;
  if (body instanceof URLSearchParams) return body.toString();
  return '';
}

function paramStr(params: unknown[] | undefined, idx: number): string {
  const val = params?.[idx];
  return typeof val === 'string' || typeof val === 'number' ? String(val) : '';
}

describe('demo-users manifest and safety guards (F10a)', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'digix-f10a-test-'));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('validates manifest.v1.json with 2 tenants, 8 users, .test emails and no secret fields', () => {
    const manifest = loadDemoUsersManifest();
    expect(manifest.version).toBe(1);
    expect(manifest.tenants.map((t) => t.slug)).toEqual(['demo_a', 'demo_b']);
    expect(manifest.users).toHaveLength(8);
    expect(manifest.users.some((u) => u.username === 'viewer.a')).toBe(true);
    for (const user of manifest.users) {
      expect(user.email.endsWith('@example.test')).toBe(true);
    }
  });

  it('rejects invalid manifest with password key, non-.test email, or unknown tenant', () => {
    expect(() =>
      validateDemoUsersManifest({
        version: 1,
        tenants: [{ slug: 'demo_a', name: 'A' }],
        users: [
          {
            tenantSlug: 'demo_a',
            username: 'admin.a',
            email: 'admin.a@example.test',
            displayName: 'Admin',
            tenantRoles: [],
            appRoles: [],
            password: 'should-not-be-allowed',
          },
        ],
      }),
    ).toThrow(/Invalid demo users manifest/i);

    expect(() =>
      validateDemoUsersManifest({
        version: 1,
        tenants: [{ slug: 'demo_a', name: 'A' }],
        users: [
          {
            tenantSlug: 'demo_a',
            username: 'admin.a',
            email: 'admin.a@gmail.com',
            displayName: 'Admin',
            tenantRoles: [],
            appRoles: [],
          },
        ],
      }),
    ).toThrow(/Invalid demo users manifest/i);

    expect(() =>
      validateDemoUsersManifest({
        version: 1,
        tenants: [{ slug: 'demo_a', name: 'A' }],
        users: [
          {
            tenantSlug: 'demo_missing',
            username: 'admin.a',
            email: 'admin.a@example.test',
            displayName: 'Admin',
            tenantRoles: [],
            appRoles: [],
          },
        ],
      }),
    ).toThrow(/unknown tenantSlug/i);
  });

  it('checks environment identity and local targets instead of NODE_ENV, requires DEMO_USERS_ENABLED and secret file outside repo', () => {
    // Image API luôn đặt NODE_ENV=production nên NODE_ENV không phải hàng rào; đích local vẫn chạy được.
    expect(() =>
      assertDemoUsersAllowed({ ...LOCAL_ENV, NODE_ENV: 'production' }),
    ).not.toThrow();
    expect(() =>
      assertDemoUsersAllowed({
        ...LOCAL_ENV,
        DB_HOST: 'db',
        KEYCLOAK_INTERNAL_URL: 'http://keycloak:8080',
        DEMO_API_BASE_URL: 'http://gateway:9080',
      }),
    ).not.toThrow();

    for (const key of ['APP_ENV', 'DEPLOY_ENV', 'ENVIRONMENT', 'DIGIX_ENV']) {
      expect(() =>
        assertDemoUsersAllowed({ ...LOCAL_ENV, [key]: 'production' }),
      ).toThrow(/production/i);
    }

    expect(() =>
      assertDemoUsersAllowed({ ...LOCAL_ENV, DEMO_USERS_ENABLED: 'false' }),
    ).toThrow(/DEMO_USERS_ENABLED=true/i);

    expect(() =>
      assertDemoUsersAllowed({ DEMO_USERS_ENABLED: 'true' }),
    ).toThrow(/OIDC_ISSUER is required/i);
    expect(() =>
      assertDemoUsersAllowed({
        ...LOCAL_ENV,
        OIDC_ISSUER: 'https://auth.digix.example.com/realms/digix',
      }),
    ).toThrow(/OIDC_ISSUER points to "auth.digix.example.com"/);
    expect(() =>
      assertDemoUsersAllowed({ ...LOCAL_ENV, DB_HOST: 'prod-db.internal' }),
    ).toThrow(/DB_HOST points to "prod-db.internal"/);
    expect(() =>
      assertDemoUsersAllowed({
        ...LOCAL_ENV,
        KEYCLOAK_INTERNAL_URL: 'https://sso.example.com',
      }),
    ).toThrow(/KEYCLOAK_INTERNAL_URL/);
    expect(() =>
      assertDemoUsersAllowed({
        ...LOCAL_ENV,
        DEMO_API_BASE_URL: 'https://api.example.com',
      }),
    ).toThrow(/DEMO_API_BASE_URL/);

    expect(() =>
      assertSecretFileOutsideRepo(
        join(process.cwd(), 'demo-users.json'),
        process.cwd(),
      ),
    ).toThrow(/OUTSIDE the repository/i);

    const secretPath = join(tempDir, 'demo-users.json');
    const first = loadOrGenerateDemoUserSecrets(
      secretPath,
      ['admin.a', 'buyer.a'],
      { repoRoot: process.cwd() },
    );
    expect(first.generatedUsernames).toEqual(['admin.a', 'buyer.a']);
    expect(first.secrets['admin.a'].length).toBeGreaterThanOrEqual(16);
    expect(first.secrets['admin.a']).not.toBe(first.secrets['buyer.a']);

    // Chạy lần 2 giữ nguyên mật khẩu cũ, chỉ sinh cho user mới
    const second = loadOrGenerateDemoUserSecrets(
      secretPath,
      ['admin.a', 'buyer.a', 'sales.a'],
      { repoRoot: process.cwd() },
    );
    expect(second.existingUsernames).toEqual(['admin.a', 'buyer.a']);
    expect(second.generatedUsernames).toEqual(['sales.a']);
    expect(second.secrets['admin.a']).toBe(first.secrets['admin.a']);
  });
});

describe('Phase A: runDemoUsersSeed (unit with mock Keycloak & DB)', () => {
  let tempDir: string;
  let secretPath: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'digix-f10a-seed-'));
    secretPath = join(tempDir, 'demo-users.json');
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('provisions new user, skips password reset on existing user, and reports mismatches safely without leaking passwords', async () => {
    const kcUsers = new Map<
      string,
      { id: string; username: string; email: string; enabled: boolean }
    >();
    kcUsers.set('existing.disabled', {
      id: 'sub-disabled',
      username: 'existing.disabled',
      email: 'existing.disabled@example.test',
      enabled: false,
    });
    kcUsers.set('existing.wrongemail', {
      id: 'sub-wrong-email',
      username: 'existing.wrongemail',
      email: 'someone.else@example.test',
      enabled: true,
    });
    kcUsers.set('existing.ok', {
      id: 'sub-existing-ok',
      username: 'existing.ok',
      email: 'existing.ok@example.test',
      enabled: true,
    });
    kcUsers.set('existing.nosecret', {
      id: 'sub-existing-nosecret',
      username: 'existing.nosecret',
      email: 'existing.nosecret@example.test',
      enabled: true,
    });
    kcUsers.set('other.issuer', {
      id: 'sub-other-issuer',
      username: 'other.issuer',
      email: 'other.issuer@example.test',
      enabled: true,
    });
    // Mật khẩu hiện có của user Keycloak đã tồn tại (existing.nosecret cố ý không có)
    persistDemoUserSecrets(secretPath, {
      'existing.ok': 'Existing-Ok-Password-123',
      'other.issuer': 'Other-Issuer-Password-123',
    });

    let resetPasswordCalls = 0;
    const mockFetch: typeof fetch = jest.fn((input, init) => {
      const url = toUrl(input);
      if (
        url.pathname.endsWith('/realms/master/protocol/openid-connect/token')
      ) {
        return Promise.resolve(
          makeJsonResponse({ access_token: 'kc-admin-tok' }),
        );
      }
      if (
        url.pathname.endsWith('/users') &&
        (!init?.method || init.method === 'GET')
      ) {
        const username = url.searchParams.get('username');
        const email = url.searchParams.get('email');
        if (username) {
          const found = kcUsers.get(username);
          return Promise.resolve(makeJsonResponse(found ? [found] : []));
        }
        if (email) {
          const matches = [...kcUsers.values()].filter(
            (u) => u.email.toLowerCase() === email.toLowerCase(),
          );
          return Promise.resolve(makeJsonResponse(matches));
        }
      }
      if (url.pathname.endsWith('/users') && init?.method === 'POST') {
        const body = JSON.parse(bodyToString(init.body)) as {
          username: string;
          email: string;
        };
        const sub = `sub-${body.username}`;
        kcUsers.set(body.username, {
          id: sub,
          username: body.username,
          email: body.email,
          enabled: true,
        });
        return Promise.resolve(
          new Response(null, {
            status: 201,
            headers: { location: `/admin/realms/digix/users/${sub}` },
          }),
        );
      }
      if (url.pathname.endsWith('/reset-password') && init?.method === 'PUT') {
        resetPasswordCalls += 1;
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.reject(
        new Error(
          `Unexpected fetch: ${init?.method ?? 'GET'} ${url.toString()}`,
        ),
      );
    });

    const dbIdentities = new Map<
      string,
      { id: string; email: string; status: string }
    >();
    dbIdentities.set('sub-existing-ok', {
      id: 'id-existing-ok',
      email: 'existing.ok@example.test',
      status: 'active',
    });
    const dbMemberships = new Map<string, { id: string; status: string }>();
    dbMemberships.set('t-demo-a:id-existing-ok', {
      id: 'mem-existing-ok',
      status: 'active',
    });

    const mockClient: Pick<PoolClient, 'query' | 'release'> = {
      query: jest.fn((sql: string, params?: unknown[]) => {
        const text = sql.trim();
        if (text === 'BEGIN' || text === 'COMMIT' || text === 'ROLLBACK') {
          return Promise.resolve({ rows: [] });
        }
        if (text.includes('SELECT id, status FROM tenants')) {
          return Promise.resolve({
            rows: [{ id: 't-demo-a', status: 'active' }],
          });
        }
        if (
          text.includes('FROM identity_users') &&
          text.includes('lower(email)')
        ) {
          const email = paramStr(params, 0);
          if (email === 'other.issuer@example.test') {
            return Promise.resolve({
              rows: [
                {
                  id: 'id-foreign',
                  identity_issuer: 'https://other-idp.example.test/realms/x',
                  identity_subject: 'foreign-sub',
                  status: 'active',
                },
              ],
            });
          }
          if (email === 'db.fail@example.test') {
            return Promise.reject(
              new Error('simulated DB failure after Keycloak create'),
            );
          }
          return Promise.resolve({ rows: [] });
        }
        if (
          text.includes('FROM identity_users') &&
          text.includes('identity_subject')
        ) {
          const sub = paramStr(params, 1);
          const found = dbIdentities.get(sub);
          return Promise.resolve({ rows: found ? [found] : [] });
        }
        if (text.includes('INSERT INTO identity_users')) {
          const sub = paramStr(params, 1);
          const email = paramStr(params, 2);
          const id = `id-${sub}`;
          dbIdentities.set(sub, { id, email, status: 'active' });
          return Promise.resolve({ rows: [{ id }] });
        }
        if (
          text.includes('SELECT id, status') &&
          text.includes('tenant_memberships')
        ) {
          const key = `${paramStr(params, 0)}:${paramStr(params, 1)}`;
          const found = dbMemberships.get(key);
          return Promise.resolve({ rows: found ? [found] : [] });
        }
        if (text.includes('INSERT INTO tenant_memberships')) {
          const key = `${paramStr(params, 0)}:${paramStr(params, 1)}`;
          const id = `mem-${paramStr(params, 1)}`;
          dbMemberships.set(key, { id, status: 'active' });
          return Promise.resolve({ rows: [{ id }] });
        }
        if (text.includes('INSERT INTO tenant_roles')) {
          return Promise.resolve({
            rows: [{ id: `role-${paramStr(params, 1)}` }],
          });
        }
        return Promise.resolve({ rows: [] });
      }) as unknown as PoolClient['query'],
      release: jest.fn(),
    };

    const mockPool = {
      connect: jest.fn(() => Promise.resolve(mockClient)),
      end: jest.fn(),
    } as unknown as Pool;

    const manifest: DemoUsersManifest = {
      version: 1,
      tenants: [{ slug: 'demo_a', name: 'Demo A' }],
      users: [
        {
          tenantSlug: 'demo_a',
          username: 'new.user',
          email: 'new.user@example.test',
          displayName: 'New User',
          tenantRoles: [],
          appRoles: [],
        },
        {
          tenantSlug: 'demo_a',
          username: 'existing.ok',
          email: 'existing.ok@example.test',
          displayName: 'Existing Ok',
          tenantRoles: [],
          appRoles: [],
        },
        {
          tenantSlug: 'demo_a',
          username: 'existing.disabled',
          email: 'existing.disabled@example.test',
          displayName: 'Disabled User',
          tenantRoles: [],
          appRoles: [],
        },
        {
          tenantSlug: 'demo_a',
          username: 'existing.wrongemail',
          email: 'existing.wrongemail@example.test',
          displayName: 'Wrong Email',
          tenantRoles: [],
          appRoles: [],
        },
        {
          tenantSlug: 'demo_a',
          username: 'existing.nosecret',
          email: 'existing.nosecret@example.test',
          displayName: 'Existing No Secret',
          tenantRoles: [],
          appRoles: [],
        },
        {
          tenantSlug: 'demo_a',
          username: 'other.issuer',
          email: 'other.issuer@example.test',
          displayName: 'Other Issuer Email',
          tenantRoles: [],
          appRoles: [],
        },
        {
          tenantSlug: 'demo_a',
          username: 'db.fail',
          email: 'db.fail@example.test',
          displayName: 'DB Fail',
          tenantRoles: [],
          appRoles: [],
        },
      ],
    };

    const summary = await runDemoUsersSeed({
      env: LOCAL_ENV,
      manifest,
      secretFilePath: secretPath,
      repoRoot: process.cwd(),
      keycloakConfig: KC_CONFIG,
      pool: mockPool,
      fetchImpl: mockFetch,
    });

    const byUser = new Map(summary.results.map((r) => [r.username, r]));
    expect(byUser.get('new.user')?.status).toBe('created');
    expect(byUser.get('existing.ok')?.status).toBe('existing');
    expect(byUser.get('existing.disabled')?.status).toBe('mismatch');
    expect(byUser.get('existing.wrongemail')?.status).toBe('mismatch');
    expect(byUser.get('existing.nosecret')?.status).toBe('mismatch');
    expect(byUser.get('existing.nosecret')?.detail).toMatch(
      /secret file has no password/i,
    );
    expect(byUser.get('other.issuer')?.status).toBe('mismatch');
    expect(byUser.get('other.issuer')?.detail).toMatch(
      /already linked to another identity/i,
    );
    expect(byUser.get('db.fail')?.status).toBe('mismatch');
    expect(byUser.get('db.fail')?.detail).toContain('subject=sub-db.fail');

    // Chỉ reset-password cho 2 user mới tạo (new.user và db.fail), KHÔNG reset cho existing.ok
    expect(resetPasswordCalls).toBe(2);

    // Không sinh / lưu mật khẩu mới cho user Keycloak đã có mà thiếu secret; giữ nguyên mật khẩu cũ
    const stored = readDemoUserSecrets(secretPath, process.cwd());
    expect(stored['existing.nosecret']).toBeUndefined();
    expect(stored['existing.ok']).toBe('Existing-Ok-Password-123');
    expect(stored['new.user']?.length).toBeGreaterThanOrEqual(16);

    // Đảm bảo bảng output không bao giờ chứa mật khẩu
    const table = formatSeedSummaryTable(summary);
    const loadedSecrets = loadOrGenerateDemoUserSecrets(
      secretPath,
      manifest.users.map((u) => u.username),
      { repoRoot: process.cwd(), dryRun: true },
    );
    for (const pw of Object.values(loadedSecrets.secrets)) {
      expect(table).not.toContain(pw);
    }
  });
});

describe('Phase B & Verify: runDemoUsersAssign & runDemoUsersVerify', () => {
  let tempDir: string;
  let secretPath: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'digix-f10a-assign-'));
    secretPath = join(tempDir, 'demo-users.json');
    loadOrGenerateDemoUserSecrets(
      secretPath,
      SMALL_MANIFEST.users.map((u) => u.username),
      { repoRoot: process.cwd() },
    );
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('rejects unpublished app and missing role before assigning anything', async () => {
    const unpublishedPool = {
      query: jest.fn((sql: string) => {
        if (sql.includes('FROM tenants')) {
          return Promise.resolve({ rows: [{ id: 't-a' }] });
        }
        return Promise.resolve({
          rows: [
            {
              id: 'app-erp-a',
              app_key: 'erp-a',
              name: 'ERP A',
              published_version: null,
            },
          ],
        });
      }),
      end: jest.fn(),
    } as unknown as Pool;

    const mockFetch: typeof fetch = jest.fn(() =>
      Promise.resolve(makeJsonResponse({ access_token: 'admin-token' })),
    );

    await expect(
      runDemoUsersAssign({
        env: LOCAL_ENV,
        manifest: SMALL_MANIFEST,
        secretFilePath: secretPath,
        repoRoot: process.cwd(),
        keycloakConfig: KC_CONFIG,
        apiBaseUrl: new URL('http://gateway.local:9080'),
        pool: unpublishedPool,
        fetchImpl: mockFetch,
      }),
    ).rejects.toThrow(/not published yet/i);
  });

  it('assigns expected roles idempotently without cross-app assignment and verifies DB + Gateway', async () => {
    const putCalls: Array<{ path: string; roleCode: string }> = [];
    const assignedRoles = new Map<string, Set<string>>([
      ['app-erp-a:mem-buyer', new Set<string>()],
      ['app-crm-a:mem-sales', new Set<string>(['sales'])],
    ]);

    const mockPool = {
      query: jest.fn((sql: string, params?: unknown[]) => {
        if (sql.includes('demo-users:membership-identity')) {
          const email = paramStr(params, 2);
          return Promise.resolve({
            rows: [
              {
                identity_issuer: KC_CONFIG.issuer,
                email,
                email_count: email === 'dup.email@example.test' ? 2 : 1,
              },
            ],
          });
        }
        if (sql.includes('FROM tenants')) {
          return Promise.resolve({ rows: [{ id: 't-a', status: 'active' }] });
        }
        if (sql.includes('FROM applications')) {
          const key = paramStr(params, 1);
          if (key === 'erp-a') {
            return Promise.resolve({
              rows: [
                {
                  id: 'app-erp-a',
                  app_key: 'erp-a',
                  name: 'ERP A',
                  published_version: 1,
                },
              ],
            });
          }
          if (key === 'crm-a') {
            return Promise.resolve({
              rows: [
                {
                  id: 'app-crm-a',
                  app_key: 'crm-a',
                  name: 'CRM A',
                  published_version: 1,
                },
              ],
            });
          }
          return Promise.resolve({ rows: [] });
        }
        if (sql.includes('FROM identity_users')) {
          const sub = paramStr(params, 1);
          return Promise.resolve({
            rows: [{ id: `id-${sub}`, status: 'active' }],
          });
        }
        if (sql.includes('FROM tenant_memberships')) {
          const uid = paramStr(params, 0);
          const memMap: Record<string, string> = {
            'id-sub-admin.a': 'mem-admin',
            'id-sub-buyer.a': 'mem-buyer',
            'id-sub-sales.a': 'mem-sales',
          };
          return Promise.resolve({
            rows: [
              {
                id: memMap[uid] ?? 'mem-unknown',
                tenant_id: 't-a',
                tenant_slug: 'demo_a',
                status: 'active',
              },
            ],
          });
        }
        if (sql.includes('FROM membership_roles')) {
          const memId = paramStr(params, 1);
          return Promise.resolve({
            rows: memId === 'mem-admin' ? [{ code: 'tenant_admin' }] : [],
          });
        }
        if (sql.includes('FROM app_membership_roles')) {
          const memId = paramStr(params, 0);
          if (memId === 'mem-buyer') {
            return Promise.resolve({
              rows: [
                {
                  application_id: 'app-erp-a',
                  role_code: 'buyer',
                  is_system: false,
                },
              ],
            });
          }
          if (memId === 'mem-sales') {
            return Promise.resolve({
              rows: [
                {
                  application_id: 'app-crm-a',
                  role_code: 'sales',
                  is_system: false,
                },
              ],
            });
          }
          return Promise.resolve({ rows: [] });
        }
        return Promise.resolve({ rows: [] });
      }),
      end: jest.fn(),
    } as unknown as Pool;

    const mockFetch: typeof fetch = jest.fn((input, init) => {
      const url = toUrl(input);
      if (url.pathname.includes('/protocol/openid-connect/token')) {
        const body = bodyToString(init?.body);
        const match = body.match(/username=([^&]+)/);
        const uname = match ? decodeURIComponent(match[1]) : 'admin.a';
        return Promise.resolve(
          makeJsonResponse({ access_token: `tok-${uname}` }),
        );
      }
      if (url.pathname.endsWith('/users')) {
        const uname = url.searchParams.get('username') ?? '';
        return Promise.resolve(
          makeJsonResponse([
            {
              id: `sub-${uname}`,
              username: uname,
              email: `${uname}@example.test`,
              enabled: true,
            },
          ]),
        );
      }
      if (
        url.pathname.endsWith('/roles') &&
        (!init?.method || init.method === 'GET')
      ) {
        if (url.pathname.includes('app-erp-a')) {
          return Promise.resolve(
            makeJsonResponse({
              roles: [
                { code: 'designer', name: 'Designer', isSystem: true },
                { code: 'buyer', name: 'Buyer', isSystem: false },
              ],
            }),
          );
        }
        return Promise.resolve(
          makeJsonResponse({
            roles: [
              { code: 'designer', name: 'Designer', isSystem: true },
              { code: 'sales', name: 'Sales', isSystem: false },
            ],
          }),
        );
      }
      if (url.pathname.endsWith('/memberships')) {
        const appId = url.pathname.includes('app-erp-a')
          ? 'app-erp-a'
          : 'app-crm-a';
        return Promise.resolve(
          makeJsonResponse({
            memberships: [
              {
                membershipId: 'mem-buyer',
                email: 'buyer.a@example.test',
                roles: [...(assignedRoles.get(`${appId}:mem-buyer`) ?? [])],
              },
              {
                membershipId: 'mem-sales',
                email: 'sales.a@example.test',
                roles: [...(assignedRoles.get(`${appId}:mem-sales`) ?? [])],
              },
            ],
          }),
        );
      }
      if (url.pathname.endsWith('/roles') && init?.method === 'PUT') {
        const body = JSON.parse(bodyToString(init.body)) as {
          roleCode: string;
        };
        putCalls.push({ path: url.pathname, roleCode: body.roleCode });
        return Promise.resolve(makeJsonResponse({ status: 'assigned' }));
      }
      if (url.pathname === '/v1/me') {
        const auth =
          (init?.headers as Record<string, string>)?.authorization ?? '';
        const isAdmin = auth.includes('admin.a');
        return Promise.resolve(
          makeJsonResponse({
            memberships: [
              {
                tenant: { slug: 'demo_a' },
                roles: isAdmin ? ['tenant_admin'] : [],
              },
            ],
          }),
        );
      }
      if (url.pathname === '/v1/runtime/apps') {
        const auth =
          (init?.headers as Record<string, string>)?.authorization ?? '';
        if (auth.includes('buyer.a')) {
          return Promise.resolve(
            makeJsonResponse({ items: [{ appId: 'app-erp-a' }] }),
          );
        }
        if (auth.includes('sales.a')) {
          return Promise.resolve(
            makeJsonResponse({ items: [{ appId: 'app-crm-a' }] }),
          );
        }
        return Promise.resolve(makeJsonResponse({ items: [] }));
      }
      return Promise.reject(
        new Error(
          `Unexpected fetch: ${init?.method ?? 'GET'} ${url.toString()}`,
        ),
      );
    });

    const assignSummary = await runDemoUsersAssign({
      env: LOCAL_ENV,
      manifest: SMALL_MANIFEST,
      secretFilePath: secretPath,
      repoRoot: process.cwd(),
      keycloakConfig: KC_CONFIG,
      apiBaseUrl: new URL('http://gateway.local:9080'),
      pool: mockPool,
      fetchImpl: mockFetch,
    });

    expect(assignSummary.results).toEqual([
      expect.objectContaining({
        username: 'buyer.a',
        appKey: 'erp-a',
        roleCode: 'buyer',
        status: 'assigned',
      }),
      expect.objectContaining({
        username: 'sales.a',
        appKey: 'crm-a',
        roleCode: 'sales',
        status: 'existing',
      }),
    ]);
    // Chỉ gọi PUT đúng 1 lần cho buyer.a trên erp-a, không cấp chéo app
    expect(putCalls).toHaveLength(1);
    expect(putCalls[0]).toEqual({
      path: '/v1/apps/app-erp-a/memberships/mem-buyer/roles',
      roleCode: 'buyer',
    });

    // Verify đạt cả DB lẫn HTTP Gateway
    const verifySummary = await runDemoUsersVerify({
      env: LOCAL_ENV,
      manifest: SMALL_MANIFEST,
      secretFilePath: secretPath,
      repoRoot: process.cwd(),
      keycloakConfig: KC_CONFIG,
      gatewayUrl: new URL('http://gateway.local:9080'),
      pool: mockPool,
      fetchImpl: mockFetch,
    });
    expect(verifySummary.ok).toBe(true);
  });
});

describe('assertMembershipIdentity (assign maps members by email safely)', () => {
  const base = {
    tenantId: 't-a',
    membershipId: 'mem-1',
    email: 'buyer.a@example.test',
    issuer: KC_CONFIG.issuer,
    username: 'buyer.a',
  };
  const poolWith = (rows: unknown[]) =>
    ({ query: jest.fn(() => Promise.resolve({ rows })) }) as unknown as Pool;

  it('accepts a membership whose email belongs to exactly one identity of the current issuer', async () => {
    await expect(
      assertMembershipIdentity(
        poolWith([
          {
            identity_issuer: KC_CONFIG.issuer,
            email: base.email,
            email_count: 1,
          },
        ]),
        base,
      ),
    ).resolves.toBeUndefined();
  });

  it('rejects duplicate email across identities, other issuer, other email or missing membership', async () => {
    const cases: unknown[][] = [
      [
        {
          identity_issuer: KC_CONFIG.issuer,
          email: base.email,
          email_count: 2,
        },
      ],
      [
        {
          identity_issuer: 'https://other-idp.example.test/realms/x',
          email: base.email,
          email_count: 1,
        },
      ],
      [
        {
          identity_issuer: KC_CONFIG.issuer,
          email: 'someone.else@example.test',
          email_count: 1,
        },
      ],
      [],
    ];
    for (const rows of cases) {
      await expect(
        assertMembershipIdentity(poolWith(rows), base),
      ).rejects.toThrow(/cannot be matched to a single identity/i);
    }
  });
});
