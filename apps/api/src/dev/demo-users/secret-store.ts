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

export function assertDemoUsersAllowed(
  env: NodeJS.ProcessEnv = process.env,
): void {
  const nodeEnv = (env.NODE_ENV ?? '').trim().toLowerCase();
  if (nodeEnv === 'production') {
    throw new Error(
      'Demo users scripts are strictly forbidden when NODE_ENV=production.',
    );
  }
  if ((env.DEMO_USERS_ENABLED ?? '').trim().toLowerCase() !== 'true') {
    throw new Error(
      'DEMO_USERS_ENABLED=true is required to run demo users scripts.',
    );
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
  return resolve(startDir, '../../../../..');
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

export function loadOrGenerateDemoUserSecrets(
  secretFilePath: string,
  usernames: readonly string[],
  options: { repoRoot?: string; dryRun?: boolean } = {},
): SecretLoadResult {
  const resolvedFile = assertSecretFileOutsideRepo(
    secretFilePath,
    options.repoRoot ?? findRepoRoot(),
  );

  const existing: Record<string, string> = existsSync(resolvedFile)
    ? readDemoUserSecrets(resolvedFile, options.repoRoot)
    : {};

  const secrets: Record<string, string> = { ...existing };
  const generatedUsernames: string[] = [];
  const existingUsernames: string[] = [];

  for (const username of usernames) {
    if (secrets[username] && secrets[username].length >= 16) {
      existingUsernames.push(username);
    } else {
      secrets[username] = generateDemoPassword(20);
      generatedUsernames.push(username);
    }
  }

  if (
    !options.dryRun &&
    (generatedUsernames.length > 0 || !existsSync(resolvedFile))
  ) {
    mkdirSync(dirname(resolvedFile), { recursive: true });
    const payload: DemoUsersSecretStore = {
      version: 1,
      users: secrets,
    };
    writeFileSync(resolvedFile, `${JSON.stringify(payload, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    });
  }

  return {
    secrets,
    generatedUsernames,
    existingUsernames,
  };
}
