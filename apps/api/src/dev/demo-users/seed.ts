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

import { Pool, type PoolClient } from 'pg';
import { getDatabaseConfig } from '../../database/database.config';
import {
  createKeycloakUserWithPassword,
  getKeycloakAdminToken,
  loadKeycloakConnectionConfig,
  lookupKeycloakUserByEmail,
  lookupKeycloakUserByUsername,
  type KeycloakConnectionConfig,
} from './keycloak-helper';
import {
  loadDemoUsersManifest,
  type DemoUsersManifest,
  type DemoUserManifest,
} from './manifest';
import {
  assertDemoUsersAllowed,
  persistDemoUserSecrets,
  prepareDemoUserSecrets,
} from './secret-store';

export type SeedUserStatus = 'created' | 'existing' | 'mismatch';

export interface SeedUserResult {
  readonly tenantSlug: string;
  readonly tenantId: string;
  readonly username: string;
  readonly keycloakSubject: string | null;
  readonly membershipId: string | null;
  readonly status: SeedUserStatus;
  readonly detail?: string;
}

export interface DemoUsersSeedSummary {
  readonly dryRun: boolean;
  readonly results: readonly SeedUserResult[];
  readonly hasMismatch: boolean;
}

export interface RunDemoUsersSeedOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly manifest?: DemoUsersManifest;
  readonly manifestPath?: string;
  readonly secretFilePath?: string;
  readonly repoRoot?: string;
  readonly dryRun?: boolean;
  readonly keycloakConfig?: KeycloakConnectionConfig;
  readonly pool?: Pool;
  readonly fetchImpl?: typeof fetch;
}

const TENANT_ROLE_LABELS: Record<string, string> = {
  tenant_admin: 'Tenant Admin',
  employee: 'Employee',
  manager: 'Manager',
};

async function ensureTenant(
  client: PoolClient,
  slug: string,
  name: string,
  dryRun: boolean,
): Promise<{ id: string; created: boolean; status: string }> {
  const existing = await client.query<{ id: string; status: string }>(
    `SELECT id, status FROM tenants WHERE slug = $1`,
    [slug],
  );
  if (existing.rows[0]) {
    return {
      id: existing.rows[0].id,
      created: false,
      status: existing.rows[0].status,
    };
  }
  if (dryRun) {
    return { id: '(dry-run)', created: true, status: 'active' };
  }
  const inserted = await client.query<{ id: string; status: string }>(
    `INSERT INTO tenants (slug, name, status)
     VALUES ($1, $2, 'active')
     RETURNING id, status`,
    [slug, name],
  );
  return {
    id: inserted.rows[0].id,
    created: true,
    status: inserted.rows[0].status,
  };
}

async function seedSingleUserInDb(
  client: PoolClient,
  input: {
    issuer: string;
    tenantId: string;
    subject: string;
    user: DemoUserManifest;
    dryRun: boolean;
  },
): Promise<{
  status: SeedUserStatus;
  membershipId: string | null;
  detail?: string;
}> {
  const { issuer, tenantId, subject, user, dryRun } = input;

  // Kiểm tra trùng email với subject khác trong identity_users
  const byEmail = await client.query<{
    id: string;
    identity_issuer: string;
    identity_subject: string;
    status: string;
  }>(
    `SELECT id, identity_issuer, identity_subject, status
     FROM identity_users
     WHERE lower(email) = lower($1)`,
    [user.email],
  );
  // Email phải duy nhất trên MỌI issuer: assign ánh xạ thành viên theo email,
  // nên một email gắn với identity khác (kể cả issuer khác) sẽ dẫn tới cấp nhầm tài khoản.
  for (const row of byEmail.rows) {
    if (row.identity_issuer !== issuer || row.identity_subject !== subject) {
      return {
        status: 'mismatch',
        membershipId: null,
        detail: `DB identity_users email ${user.email} is already linked to another identity`,
      };
    }
  }

  const bySub = await client.query<{
    id: string;
    email: string | null;
    status: string;
  }>(
    `SELECT id, email, status
     FROM identity_users
     WHERE identity_issuer = $1 AND identity_subject = $2`,
    [issuer, subject],
  );

  let identityUserId: string;
  let createdIdentity = false;

  if (bySub.rows[0]) {
    const existingUser = bySub.rows[0];
    if (existingUser.status !== 'active') {
      return {
        status: 'mismatch',
        membershipId: null,
        detail: `DB identity_user for ${user.username} is ${existingUser.status} (not active)`,
      };
    }
    if (
      existingUser.email &&
      existingUser.email.toLowerCase() !== user.email.toLowerCase()
    ) {
      return {
        status: 'mismatch',
        membershipId: null,
        detail: `DB identity_user email mismatch for ${user.username}`,
      };
    }
    identityUserId = existingUser.id;
  } else {
    createdIdentity = true;
    if (dryRun) {
      return { status: 'created', membershipId: '(dry-run)' };
    }
    const insertedUser = await client.query<{ id: string }>(
      `INSERT INTO identity_users
         (identity_issuer, identity_subject, email, display_name, status)
       VALUES ($1, $2, $3, $4, 'active')
       RETURNING id`,
      [issuer, subject, user.email, user.displayName],
    );
    identityUserId = insertedUser.rows[0].id;
  }

  if (dryRun && tenantId === '(dry-run)') {
    return { status: 'created', membershipId: '(dry-run)' };
  }

  const existingMembership = await client.query<{ id: string; status: string }>(
    `SELECT id, status
     FROM tenant_memberships
     WHERE tenant_id = $1 AND user_id = $2`,
    [tenantId, identityUserId],
  );

  let membershipId: string;
  let createdMembership = false;
  if (existingMembership.rows[0]) {
    if (existingMembership.rows[0].status !== 'active') {
      return {
        status: 'mismatch',
        membershipId: existingMembership.rows[0].id,
        detail: `DB tenant_membership for ${user.username} is ${existingMembership.rows[0].status}`,
      };
    }
    membershipId = existingMembership.rows[0].id;
  } else {
    createdMembership = true;
    if (dryRun) {
      return { status: 'created', membershipId: '(dry-run)' };
    }
    const insertedMembership = await client.query<{ id: string }>(
      `INSERT INTO tenant_memberships (tenant_id, user_id, status)
       VALUES ($1, $2, 'active')
       RETURNING id`,
      [tenantId, identityUserId],
    );
    membershipId = insertedMembership.rows[0].id;
  }

  // Cấp đúng role tenant trong manifest (chỉ admin có tenant_admin; không cấp manager mặc định)
  if (!dryRun) {
    for (const roleCode of user.tenantRoles) {
      const roleName = TENANT_ROLE_LABELS[roleCode] ?? roleCode;
      const roleRes = await client.query<{ id: string }>(
        `INSERT INTO tenant_roles (tenant_id, code, name, is_system)
         VALUES ($1, $2, $3, true)
         ON CONFLICT (tenant_id, code) DO UPDATE
           SET name = EXCLUDED.name, updated_at = now()
         RETURNING id`,
        [tenantId, roleCode, roleName],
      );
      await client.query(
        `INSERT INTO membership_roles (tenant_id, membership_id, role_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (tenant_id, membership_id, role_id) DO NOTHING`,
        [tenantId, membershipId, roleRes.rows[0].id],
      );
    }
  }

  return {
    status: createdIdentity || createdMembership ? 'created' : 'existing',
    membershipId,
  };
}

export async function runDemoUsersSeed(
  options: RunDemoUsersSeedOptions = {},
): Promise<DemoUsersSeedSummary> {
  const env = options.env ?? process.env;
  assertDemoUsersAllowed(env);

  const dryRun = Boolean(options.dryRun);
  const manifest =
    options.manifest ?? loadDemoUsersManifest(options.manifestPath);
  const secretFilePath =
    options.secretFilePath ?? env.DEMO_USERS_SECRET_FILE ?? '';
  // Không ghi file trước: chỉ lưu mật khẩu mới ngay trước khi tạo user Keycloak tương ứng.
  const secretResult = prepareDemoUserSecrets(
    secretFilePath,
    manifest.users.map((u) => u.username),
    { repoRoot: options.repoRoot },
  );
  const generated = new Set(secretResult.generatedUsernames);
  const persisted: Record<string, string> = { ...secretResult.stored };

  const kcConfig = options.keycloakConfig ?? loadKeycloakConnectionConfig(env);
  const fetchImpl = options.fetchImpl ?? fetch;
  const adminToken = await getKeycloakAdminToken(kcConfig, fetchImpl);

  const ownsPool = !options.pool;
  const pool = options.pool ?? new Pool(getDatabaseConfig());
  const results: SeedUserResult[] = [];

  try {
    // 1. Đảm bảo các tenant trong manifest tồn tại
    const tenantIdBySlug = new Map<string, string>();
    const tenantClient = await pool.connect();
    try {
      await tenantClient.query('BEGIN');
      for (const tenant of manifest.tenants) {
        const ensured = await ensureTenant(
          tenantClient,
          tenant.slug,
          tenant.name,
          dryRun,
        );
        if (ensured.status !== 'active') {
          throw new Error(
            `Tenant ${tenant.slug} exists with non-active status: ${ensured.status}`,
          );
        }
        tenantIdBySlug.set(tenant.slug, ensured.id);
      }
      await tenantClient.query('COMMIT');
    } catch (error) {
      await tenantClient.query('ROLLBACK');
      throw error;
    } finally {
      tenantClient.release();
    }

    // 2. Provision từng user (Keycloak + DB transaction)
    for (const user of manifest.users) {
      const tenantId = tenantIdBySlug.get(user.tenantSlug) ?? '(unknown)';
      const existingByUsername = await lookupKeycloakUserByUsername(
        kcConfig,
        adminToken,
        user.username,
        fetchImpl,
      );
      const existingByEmail = await lookupKeycloakUserByEmail(
        kcConfig,
        adminToken,
        user.email,
        fetchImpl,
      );

      // Kiểm tra xung đột username / email / disabled trong Keycloak
      if (existingByUsername) {
        if (existingByUsername.enabled === false) {
          results.push({
            tenantSlug: user.tenantSlug,
            tenantId,
            username: user.username,
            keycloakSubject: existingByUsername.id,
            membershipId: null,
            status: 'mismatch',
            detail:
              'Keycloak user is disabled (will not re-enable automatically)',
          });
          continue;
        }
        if (
          existingByUsername.email &&
          existingByUsername.email.toLowerCase() !== user.email.toLowerCase()
        ) {
          results.push({
            tenantSlug: user.tenantSlug,
            tenantId,
            username: user.username,
            keycloakSubject: existingByUsername.id,
            membershipId: null,
            status: 'mismatch',
            detail: `Keycloak user ${user.username} already exists with a different email`,
          });
          continue;
        }
      } else if (existingByEmail.length > 0) {
        results.push({
          tenantSlug: user.tenantSlug,
          tenantId,
          username: user.username,
          keycloakSubject: existingByEmail[0].id,
          membershipId: null,
          status: 'mismatch',
          detail: `Keycloak email ${user.email} already belongs to another user (${existingByEmail[0].username})`,
        });
        continue;
      }

      // User Keycloak đã có mà file secret không có mật khẩu: không tự sinh mật khẩu mới
      // (Keycloak vẫn giữ mật khẩu cũ nên assign / verify sẽ luôn đăng nhập thất bại).
      if (existingByUsername && generated.has(user.username)) {
        results.push({
          tenantSlug: user.tenantSlug,
          tenantId,
          username: user.username,
          keycloakSubject: existingByUsername.id,
          membershipId: null,
          status: 'mismatch',
          detail:
            'Keycloak user exists but the secret file has no password for it; add the current password to the secret file or reset it intentionally',
        });
        continue;
      }

      let subject: string | null = existingByUsername?.id ?? null;
      let createdKeycloak = false;
      if (!subject) {
        createdKeycloak = true;
        if (!dryRun) {
          // Lưu mật khẩu trước khi tạo user để không mất mật khẩu nếu bước sau lỗi.
          persisted[user.username] = secretResult.secrets[user.username];
          persistDemoUserSecrets(secretResult.resolvedFile, persisted);
          subject = await createKeycloakUserWithPassword(
            kcConfig,
            adminToken,
            {
              username: user.username,
              email: user.email,
              displayName: user.displayName,
              password: secretResult.secrets[user.username],
            },
            fetchImpl,
          );
        }
      }

      if (dryRun && !subject) {
        results.push({
          tenantSlug: user.tenantSlug,
          tenantId,
          username: user.username,
          keycloakSubject: '(dry-run)',
          membershipId: '(dry-run)',
          status: 'created',
        });
        continue;
      }

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const dbResult = await seedSingleUserInDb(client, {
          issuer: kcConfig.issuer,
          tenantId,
          subject: subject!,
          user,
          dryRun,
        });
        await client.query('COMMIT');
        results.push({
          tenantSlug: user.tenantSlug,
          tenantId,
          username: user.username,
          keycloakSubject: subject,
          membershipId: dbResult.membershipId,
          status:
            dbResult.status === 'mismatch'
              ? 'mismatch'
              : createdKeycloak
                ? 'created'
                : dbResult.status,
          detail: dbResult.detail,
        });
      } catch (error) {
        await client.query('ROLLBACK');
        const message =
          error instanceof Error ? error.message : 'Unknown database error';
        const recoveryHint = createdKeycloak
          ? `Keycloak user created (subject=${subject}) before DB error; re-run seed to reconcile.`
          : `DB error for existing Keycloak user (subject=${subject}).`;
        results.push({
          tenantSlug: user.tenantSlug,
          tenantId,
          username: user.username,
          keycloakSubject: subject,
          membershipId: null,
          status: 'mismatch',
          detail: `${recoveryHint} Cause: ${message}`,
        });
      } finally {
        client.release();
      }
    }
  } finally {
    if (ownsPool) {
      await pool.end();
    }
  }

  return {
    dryRun,
    results,
    hasMismatch: results.some((r) => r.status === 'mismatch'),
  };
}

export function formatSeedSummaryTable(summary: DemoUsersSeedSummary): string {
  const header = 'tenant | username | membershipId | status';
  const rows = summary.results.map((r) => {
    const suffix = r.detail ? ` (${r.detail})` : '';
    return `${r.tenantSlug} | ${r.username} | ${r.membershipId ?? '-'} | ${r.status}${suffix}`;
  });
  return [header, ...rows].join('\n');
}
