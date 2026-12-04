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

import { loadKeycloakAdminClientConfig } from './keycloak-admin.config';

describe('loadKeycloakAdminClientConfig', () => {
  const environment = {
    KEYCLOAK_INTERNAL_URL: 'http://keycloak:8080',
    KEYCLOAK_REALM: 'digix',
    KEYCLOAK_ADMIN: 'admin',
    KEYCLOAK_ADMIN_PASSWORD: 'admin-password',
  };

  it('loads the Keycloak Admin API configuration', () => {
    expect(loadKeycloakAdminClientConfig(environment)).toEqual({
      internalUrl: new URL('http://keycloak:8080'),
      realm: 'digix',
      adminUsername: 'admin',
      adminPassword: 'admin-password',
      requestTimeoutMs: 5000,
    });
  });

  it('loads a configured request timeout', () => {
    expect(
      loadKeycloakAdminClientConfig({
        ...environment,
        KEYCLOAK_ADMIN_REQUEST_TIMEOUT_MS: '12000',
      }).requestTimeoutMs,
    ).toBe(12000);
  });

  it('rejects an invalid request timeout', () => {
    expect(() =>
      loadKeycloakAdminClientConfig({
        ...environment,
        KEYCLOAK_ADMIN_REQUEST_TIMEOUT_MS: '0',
      }),
    ).toThrow('KEYCLOAK_ADMIN_REQUEST_TIMEOUT_MS must be an integer');
  });

  it.each([
    'KEYCLOAK_INTERNAL_URL',
    'KEYCLOAK_REALM',
    'KEYCLOAK_ADMIN',
    'KEYCLOAK_ADMIN_PASSWORD',
  ])('requires %s', (name) => {
    const missing = { ...environment };
    delete missing[name as keyof typeof missing];

    expect(() => loadKeycloakAdminClientConfig(missing)).toThrow(
      `${name} is required`,
    );
  });

  it('rejects a Keycloak URL with a path', () => {
    expect(() =>
      loadKeycloakAdminClientConfig({
        ...environment,
        KEYCLOAK_INTERNAL_URL: 'http://keycloak:8080/base',
      }),
    ).toThrow(
      'KEYCLOAK_INTERNAL_URL must contain only the Keycloak server origin',
    );
  });
});
