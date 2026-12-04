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

import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';

export interface DemoUsersSecretStore {
  readonly version: 1;
  readonly users: Record<string, string>;
}

export interface SecretLoadResult {
  readonly secrets: Record<string, string>;
  readonly generatedUsernames: string[];
  readonly existingUsernames: string[];
}

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%^&*_-+=';
const ALL_CHARS = `${UPPER}${LOWER}${DIGITS}${SYMBOLS}`;

const PRODUCTION_ENV_VALUES = new Set(['production', 'prod']);
/**
 * Biến định danh môi trường triển khai. Không dùng NODE_ENV: image API luôn đặt
 * NODE_ENV=production (cả local), nên NODE_ENV không phân biệt được local với production.
 */
const DEPLOYMENT_ENV_KEYS = [
  'APP_ENV',
  'DEPLOY_ENV',
  'ENVIRONMENT',
  'DIGIX_ENV',
] as const;

/** Host được phép cho kết nối nội bộ (DB, Keycloak nội bộ, Gateway). */
export const DEMO_USERS_ALLOWED_HOSTS: ReadonlySet<string> = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
  'db',
  'keycloak',
  'gateway',
  'host.docker.internal',
]);

/**
 * Issuer OIDC là danh tính công khai của môi trường: production dùng tên miền thật,
 * local dùng localhost. Không có biến nào để nới danh sách này.
 */
const LOCAL_ISSUER_HOSTS: ReadonlySet<string> = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
]);

const INTERNAL_URL_KEYS = [
  'KEYCLOAK_INTERNAL_URL',
  'DEMO_API_BASE_URL',
  'GATEWAY_URL',
] as const;

function normalizeHost(host: string): string {
  return host
    .trim()
    .toLowerCase()
    .replace(/^\[(.*)\]$/, '$1');
}

function parseUrlHost(key: string, raw: string): string {
  try {
    return normalizeHost(new URL(raw).hostname);
  } catch {
    throw new Error(`${key} is not a valid URL.`);
  }
}

function assertAllowedHost(
  key: string,
  host: string,
  allowed: ReadonlySet<string>,
): void {
  if (!allowed.has(host)) {
    throw new Error(
      `Demo users scripts only run against a local environment; ${key} points to "${host}".`,
    );
  }
}

export function assertDemoUsersAllowed(
  env: NodeJS.ProcessEnv = process.env,
): void {
  for (const key of DEPLOYMENT_ENV_KEYS) {
    const value = (env[key] ?? '').trim().toLowerCase();
    if (PRODUCTION_ENV_VALUES.has(value)) {
      throw new Error(
        `Demo users scripts are strictly forbidden when ${key}=production.`,
      );
    }
  }
  if ((env.DEMO_USERS_ENABLED ?? '').trim().toLowerCase() !== 'true') {
    throw new Error(
      'DEMO_USERS_ENABLED=true is required to run demo users scripts.',
    );
  }

  const issuer = env.OIDC_ISSUER?.trim();
  if (!issuer) {
    throw new Error(
      'OIDC_ISSUER is required so demo users scripts can confirm the target is a local environment.',
    );
  }
  assertAllowedHost(
    'OIDC_ISSUER',
    parseUrlHost('OIDC_ISSUER', issuer),
    LOCAL_ISSUER_HOSTS,
  );

  const dbHost = env.DB_HOST?.trim();
  if (dbHost) {
    assertAllowedHost(
      'DB_HOST',
      normalizeHost(dbHost),
      DEMO_USERS_ALLOWED_HOSTS,
    );
  }
  for (const key of INTERNAL_URL_KEYS) {
    const raw = env[key]?.trim();
    if (!raw) continue;
    assertAllowedHost(key, parseUrlHost(key, raw), DEMO_USERS_ALLOWED_HOSTS);
  }
}

export function findRepoRoot(startDir: string = __dirname): string {
  let current = resolve(startDir);
  for (let i = 0; i < 10; i += 1) {
    if (existsSync(resolve(current, '.git'))) {
      return current;
    }
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return resolve(process.cwd());
}

export function assertSecretFileOutsideRepo(
  secretFilePath: string,
  repoRoot: string = findRepoRoot(),
): string {
  const trimmed = (secretFilePath || '').trim();
  if (!trimmed) {
    throw new Error(
      'DEMO_USERS_SECRET_FILE is required and must point to a file outside the repository.',
    );
  }

  const resolvedFile = resolve(trimmed);
  const resolvedRoot = resolve(repoRoot);
  const rel = relative(resolvedRoot, resolvedFile);

  const isInsideRepo =
    rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));

  if (isInsideRepo) {
    throw new Error(
      'DEMO_USERS_SECRET_FILE must be located OUTSIDE the repository directory.',
    );
  }

  return resolvedFile;
}

function randomChar(charset: string): string {
  const idx = randomBytes(1)[0] % charset.length;
  return charset[idx];
}

export function generateDemoPassword(length = 20): string {
  const effectiveLength = Math.max(16, length);
  const chars = [
    randomChar(UPPER),
    randomChar(LOWER),
    randomChar(DIGITS),
    randomChar(SYMBOLS),
  ];
  while (chars.length < effectiveLength) {
    chars.push(randomChar(ALL_CHARS));
  }
  // Fisher-Yates shuffle using crypto.randomBytes
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomBytes(1)[0] % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

export function readDemoUserSecrets(
  secretFilePath: string,
  repoRoot: string = findRepoRoot(),
): Record<string, string> {
  const resolvedFile = assertSecretFileOutsideRepo(secretFilePath, repoRoot);
  if (!existsSync(resolvedFile)) {
    throw new Error(`Demo users secret file not found: ${resolvedFile}`);
  }
  const raw = readFileSync(resolvedFile, 'utf8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Demo users secret file is not valid JSON.');
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !('users' in parsed) ||
    typeof (parsed as DemoUsersSecretStore).users !== 'object' ||
    (parsed as DemoUsersSecretStore).users === null
  ) {
    throw new Error('Demo users secret file has an invalid structure.');
  }

  const users = (parsed as DemoUsersSecretStore).users;
  const result: Record<string, string> = {};
  for (const [username, password] of Object.entries(users)) {
    if (typeof password === 'string' && password.length >= 16) {
      result[username] = password;
    }
  }
  return result;
}

export interface PreparedDemoUserSecrets extends SecretLoadResult {
  readonly resolvedFile: string;
  /** Mật khẩu đang có trong file (không gồm mật khẩu mới sinh). */
  readonly stored: Record<string, string>;
}

/** Đọc file secret và sinh mật khẩu cho user còn thiếu, KHÔNG ghi file. */
export function prepareDemoUserSecrets(
  secretFilePath: string,
  usernames: readonly string[],
  options: { repoRoot?: string } = {},
): PreparedDemoUserSecrets {
  const resolvedFile = assertSecretFileOutsideRepo(
    secretFilePath,
    options.repoRoot ?? findRepoRoot(),
  );

  const stored: Record<string, string> = existsSync(resolvedFile)
    ? readDemoUserSecrets(resolvedFile, options.repoRoot)
    : {};

  const secrets: Record<string, string> = { ...stored };
  const generatedUsernames: string[] = [];
  const existingUsernames: string[] = [];

  for (const username of usernames) {
    if (stored[username] && stored[username].length >= 16) {
      existingUsernames.push(username);
    } else {
      secrets[username] = generateDemoPassword(20);
      generatedUsernames.push(username);
    }
  }

  return {
    resolvedFile,
    stored,
    secrets,
    generatedUsernames,
    existingUsernames,
  };
}

/** Ghi toàn bộ map mật khẩu vào file (quyền 0600). */
export function persistDemoUserSecrets(
  resolvedFile: string,
  users: Record<string, string>,
): void {
  mkdirSync(dirname(resolvedFile), { recursive: true });
  const payload: DemoUsersSecretStore = { version: 1, users };
  writeFileSync(resolvedFile, `${JSON.stringify(payload, null, 2)}\n`, {
    encoding: 'utf8',
    mode: 0o600,
  });
}

export function loadOrGenerateDemoUserSecrets(
  secretFilePath: string,
  usernames: readonly string[],
  options: { repoRoot?: string; dryRun?: boolean } = {},
): SecretLoadResult {
  const prepared = prepareDemoUserSecrets(secretFilePath, usernames, options);

  if (
    !options.dryRun &&
    (prepared.generatedUsernames.length > 0 ||
      !existsSync(prepared.resolvedFile))
  ) {
    persistDemoUserSecrets(prepared.resolvedFile, prepared.secrets);
  }

  return {
    secrets: prepared.secrets,
    generatedUsernames: prepared.generatedUsernames,
    existingUsernames: prepared.existingUsernames,
  };
}
