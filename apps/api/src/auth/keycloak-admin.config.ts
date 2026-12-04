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

import type { KeycloakAdminClientConfig } from './keycloak-admin.client';

export const KEYCLOAK_ADMIN_CONFIG = Symbol('KEYCLOAK_ADMIN_CONFIG');
const DEFAULT_REQUEST_TIMEOUT_MS = 5000;

function required(environment: NodeJS.ProcessEnv, name: string): string {
  const rawValue = environment[name];
  const value = rawValue?.trim();

  if (!value) {
    throw new Error(`${name} is required`);
  }
  if (rawValue !== value) {
    throw new Error(`${name} must not contain leading or trailing whitespace`);
  }
  return value;
}

function httpUrl(name: string, value: string): URL {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid URL`);
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`${name} must use http or https`);
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error(`${name} must not contain credentials, query, or fragment`);
  }
  if (url.pathname !== '/' || url.port === '') {
    throw new Error(`${name} must contain only the Keycloak server origin`);
  }
  return url;
}

function optionalMilliseconds(
  environment: NodeJS.ProcessEnv,
  name: string,
  defaultValue: number,
): number {
  const rawValue = environment[name];
  if (rawValue === undefined || rawValue.trim() === '') return defaultValue;
  if (rawValue !== rawValue.trim()) {
    throw new Error(`${name} must not contain leading or trailing whitespace`);
  }

  const value = Number(rawValue);
  if (!Number.isInteger(value) || value < 1 || value > 60000) {
    throw new Error(`${name} must be an integer between 1 and 60000`);
  }
  return value;
}

export function loadKeycloakAdminClientConfig(
  environment: NodeJS.ProcessEnv = process.env,
): KeycloakAdminClientConfig {
  return {
    internalUrl: httpUrl(
      'KEYCLOAK_INTERNAL_URL',
      required(environment, 'KEYCLOAK_INTERNAL_URL'),
    ),
    realm: required(environment, 'KEYCLOAK_REALM'),
    adminUsername: required(environment, 'KEYCLOAK_ADMIN'),
    adminPassword: required(environment, 'KEYCLOAK_ADMIN_PASSWORD'),
    requestTimeoutMs: optionalMilliseconds(
      environment,
      'KEYCLOAK_ADMIN_REQUEST_TIMEOUT_MS',
      DEFAULT_REQUEST_TIMEOUT_MS,
    ),
  };
}
