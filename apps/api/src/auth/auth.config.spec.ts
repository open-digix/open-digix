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

import { loadOidcConfig } from './auth.config';

describe('loadOidcConfig', () => {
  const validEnvironment: NodeJS.ProcessEnv = {
    OIDC_ISSUER: 'http://localhost:8080/realms/digix',
    OIDC_AUDIENCE: 'digix-api',
    OIDC_JWKS_URI:
      'http://keycloak:8080/realms/digix/protocol/openid-connect/certs',
  };

  it('loads an explicit issuer, audience, JWKS URI, and algorithm allowlist', () => {
    expect(loadOidcConfig(validEnvironment)).toEqual({
      issuer: 'http://localhost:8080/realms/digix',
      audience: 'digix-api',
      jwksUri: new URL(
        'http://keycloak:8080/realms/digix/protocol/openid-connect/certs',
      ),
      algorithms: ['RS256'],
    });
  });

  it.each(['OIDC_ISSUER', 'OIDC_AUDIENCE', 'OIDC_JWKS_URI'])(
    'fails fast when %s is missing',
    (name) => {
      const environment = { ...validEnvironment };
      delete environment[name];

      expect(() => loadOidcConfig(environment)).toThrow(`${name} is required`);
    },
  );

  it('rejects a non-HTTP JWKS endpoint', () => {
    expect(() =>
      loadOidcConfig({
        ...validEnvironment,
        OIDC_JWKS_URI: 'file:///tmp/jwks.json',
      }),
    ).toThrow('OIDC_JWKS_URI must use http or https');
  });

  it('rejects credentials embedded in the issuer URL', () => {
    expect(() =>
      loadOidcConfig({
        ...validEnvironment,
        OIDC_ISSUER: 'http://user:password@localhost:8080/realms/digix',
      }),
    ).toThrow('OIDC_ISSUER must not contain credentials, query, or fragment');
  });
});
