import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Pool, PoolClient } from 'pg';
import { runDemoUsersAssign } from './assign';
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
} from './secret-store';
import { formatSeedSummaryTable, runDemoUsersSeed } from './seed';
import { runDemoUsersVerify } from './verify';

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

  it('enforces NODE_ENV !== production, DEMO_USERS_ENABLED=true, and secret file outside repo', () => {
    expect(() =>
      assertDemoUsersAllowed({
        NODE_ENV: 'production',
        DEMO_USERS_ENABLED: 'true',
      }),
    ).toThrow(/production/i);

    expect(() =>
      assertDemoUsersAllowed({
        NODE_ENV: 'development',
        DEMO_USERS_ENABLED: 'false',
      }),
    ).toThrow(/DEMO_USERS_ENABLED=true/i);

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
          username: 'db.fail',
          email: 'db.fail@example.test',
          displayName: 'DB Fail',
          tenantRoles: [],
          appRoles: [],
        },
      ],
    };

    const summary = await runDemoUsersSeed({
      env: { DEMO_USERS_ENABLED: 'true', NODE_ENV: 'test' },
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
    expect(byUser.get('db.fail')?.status).toBe('mismatch');
    expect(byUser.get('db.fail')?.detail).toContain('subject=sub-db.fail');

    // Chỉ reset-password cho 2 user mới tạo (new.user và db.fail), KHÔNG reset cho existing.ok
    expect(resetPasswordCalls).toBe(2);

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
        env: { DEMO_USERS_ENABLED: 'true', NODE_ENV: 'test' },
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
      env: { DEMO_USERS_ENABLED: 'true', NODE_ENV: 'test' },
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
      env: { DEMO_USERS_ENABLED: 'true', NODE_ENV: 'test' },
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
