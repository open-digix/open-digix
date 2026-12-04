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

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Ajv from 'ajv';

export interface DemoTenantManifest {
  readonly slug: string;
  readonly name: string;
}

export interface DemoAppRoleExpectation {
  readonly appKey: string;
  readonly roleCode: string;
}

export interface DemoUserManifest {
  readonly tenantSlug: string;
  readonly username: string;
  readonly email: string;
  readonly displayName: string;
  readonly tenantRoles: readonly string[];
  readonly appRoles: readonly DemoAppRoleExpectation[];
}

export interface DemoUsersManifest {
  readonly version: 1;
  readonly tenants: readonly DemoTenantManifest[];
  readonly users: readonly DemoUserManifest[];
}

const SLUG_PATTERN = '^[a-z][a-z0-9_-]{1,63}$';
const USERNAME_PATTERN = '^[a-z][a-z0-9._-]{1,63}$';
const EMAIL_TEST_PATTERN = '^[a-z0-9._-]+@example\\.test$';
const ROLE_CODE_PATTERN = '^[a-z][a-z0-9_-]{1,63}$';
const APP_KEY_PATTERN = '^[a-z][a-z0-9_-]{1,63}$';

export const DEMO_USERS_MANIFEST_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['version', 'tenants', 'users'],
  properties: {
    version: { type: 'integer', const: 1 },
    tenants: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['slug', 'name'],
        properties: {
          slug: { type: 'string', pattern: SLUG_PATTERN },
          name: { type: 'string', minLength: 1, maxLength: 120 },
        },
      },
    },
    users: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'tenantSlug',
          'username',
          'email',
          'displayName',
          'tenantRoles',
          'appRoles',
        ],
        properties: {
          tenantSlug: { type: 'string', pattern: SLUG_PATTERN },
          username: { type: 'string', pattern: USERNAME_PATTERN },
          email: { type: 'string', pattern: EMAIL_TEST_PATTERN },
          displayName: { type: 'string', minLength: 1, maxLength: 120 },
          tenantRoles: {
            type: 'array',
            items: { type: 'string', pattern: ROLE_CODE_PATTERN },
            uniqueItems: true,
          },
          appRoles: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['appKey', 'roleCode'],
              properties: {
                appKey: { type: 'string', pattern: APP_KEY_PATTERN },
                roleCode: { type: 'string', pattern: ROLE_CODE_PATTERN },
              },
            },
          },
        },
      },
    },
  },
} as const;

const ajv = new Ajv({ allErrors: true });
const validateSchema = ajv.compile(DEMO_USERS_MANIFEST_SCHEMA);

export function validateDemoUsersManifest(raw: unknown): DemoUsersManifest {
  const valid = validateSchema(raw);
  if (!valid) {
    const details = (validateSchema.errors ?? [])
      .map((err) => `${err.instancePath || '/'} ${err.message ?? 'invalid'}`)
      .join('; ');
    throw new Error(`Invalid demo users manifest: ${details}`);
  }

  const manifest = raw as DemoUsersManifest;
  const tenantSlugs = new Set<string>();
  for (const tenant of manifest.tenants) {
    if (tenantSlugs.has(tenant.slug)) {
      throw new Error(`Duplicate tenant slug in manifest: ${tenant.slug}`);
    }
    tenantSlugs.add(tenant.slug);
  }

  const usernames = new Set<string>();
  const emails = new Set<string>();
  for (const user of manifest.users) {
    if (!tenantSlugs.has(user.tenantSlug)) {
      throw new Error(
        `User ${user.username} references unknown tenantSlug: ${user.tenantSlug}`,
      );
    }
    if (usernames.has(user.username)) {
      throw new Error(`Duplicate username in manifest: ${user.username}`);
    }
    usernames.add(user.username);

    const lowerEmail = user.email.toLowerCase();
    if (emails.has(lowerEmail)) {
      throw new Error(`Duplicate email in manifest: ${user.email}`);
    }
    emails.add(lowerEmail);
  }

  return manifest;
}

export function resolveDefaultManifestPath(): string {
  const localPath = resolve(__dirname, 'manifest.v1.json');
  if (existsSync(localPath)) {
    return localPath;
  }
  const sourceFallback = resolve(
    __dirname,
    '../../../src/dev/demo-users/manifest.v1.json',
  );
  if (existsSync(sourceFallback)) {
    return sourceFallback;
  }
  throw new Error(
    `Cannot locate manifest.v1.json at ${localPath} or ${sourceFallback}`,
  );
}

export function loadDemoUsersManifest(
  manifestPath?: string,
): DemoUsersManifest {
  const resolvedPath = manifestPath
    ? resolve(manifestPath)
    : resolveDefaultManifestPath();
  const content = readFileSync(resolvedPath, 'utf8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error(`Manifest file is not valid JSON: ${resolvedPath}`);
  }
  return validateDemoUsersManifest(parsed);
}
