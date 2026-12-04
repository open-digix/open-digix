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

import { createHash, randomBytes } from 'node:crypto';

export interface KeycloakConnectionConfig {
  readonly keycloakInternalUrl: URL;
  readonly keycloakRealm: string;
  readonly keycloakAdmin: string;
  readonly keycloakAdminPassword: string;
  readonly issuer: string;
  readonly webClientId: string;
  readonly webRedirectUri: string;
  readonly directGrantClientId?: string;
}

export interface KeycloakUserRecord {
  readonly id: string;
  readonly username: string;
  readonly email?: string;
  readonly enabled?: boolean;
}

function requiredEnv(env: NodeJS.ProcessEnv, name: string): string {
  const val = env[name]?.trim();
  if (!val) {
    throw new Error(`${name} is required`);
  }
  return val;
}

export function parseHttpUrl(name: string, value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid URL`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`${name} must use http or https`);
  }
  return url;
}

export function loadKeycloakConnectionConfig(
  env: NodeJS.ProcessEnv = process.env,
): KeycloakConnectionConfig {
  return {
    keycloakInternalUrl: parseHttpUrl(
      'KEYCLOAK_INTERNAL_URL',
      requiredEnv(env, 'KEYCLOAK_INTERNAL_URL'),
    ),
    keycloakRealm: env.KEYCLOAK_REALM?.trim() || 'digix',
    keycloakAdmin: requiredEnv(env, 'KEYCLOAK_ADMIN'),
    keycloakAdminPassword: requiredEnv(env, 'KEYCLOAK_ADMIN_PASSWORD'),
    issuer: requiredEnv(env, 'OIDC_ISSUER').replace(/\/$/, ''),
    webClientId: env.AUTH_KEYCLOAK_ID?.trim() || 'digix-web',
    webRedirectUri:
      env.DEMO_OIDC_REDIRECT_URI?.trim() ||
      'http://localhost:3000/api/auth/callback/keycloak',
    directGrantClientId:
      env.DEMO_KEYCLOAK_DIRECT_GRANT_CLIENT_ID?.trim() || undefined,
  };
}

export function keycloakAuthHeaders(
  accessToken: string,
): Record<string, string> {
  return {
    authorization: `Bearer ${accessToken}`,
    'content-type': 'application/json',
  };
}

function splitPersonName(displayName: string): {
  firstName: string;
  lastName: string;
} {
  const [firstName, ...rest] = displayName.trim().split(/\s+/);
  return {
    firstName: firstName || 'Demo',
    lastName: rest.join(' ') || 'User',
  };
}

export async function getKeycloakAdminToken(
  config: KeycloakConnectionConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const tokenUrl = new URL(
    '/realms/master/protocol/openid-connect/token',
    config.keycloakInternalUrl,
  );
  const body = new URLSearchParams({
    grant_type: 'password',
    client_id: 'admin-cli',
    username: config.keycloakAdmin,
    password: config.keycloakAdminPassword,
  });

  const response = await fetchImpl(tokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!response.ok) {
    throw new Error(`Keycloak admin login failed with HTTP ${response.status}`);
  }
  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Keycloak admin login returned no access token');
  }
  return data.access_token;
}

export async function lookupKeycloakUserByUsername(
  config: KeycloakConnectionConfig,
  adminToken: string,
  username: string,
  fetchImpl: typeof fetch = fetch,
): Promise<KeycloakUserRecord | null> {
  const url = new URL(
    `/admin/realms/${encodeURIComponent(config.keycloakRealm)}/users`,
    config.keycloakInternalUrl,
  );
  url.searchParams.set('username', username);
  url.searchParams.set('exact', 'true');

  const response = await fetchImpl(url, {
    headers: keycloakAuthHeaders(adminToken),
  });
  if (!response.ok) {
    throw new Error(
      `Keycloak username lookup failed with HTTP ${response.status}`,
    );
  }
  const users = (await response.json()) as KeycloakUserRecord[];
  if (users.length > 1) {
    throw new Error(`Multiple Keycloak users matched username ${username}`);
  }
  return users[0] ?? null;
}

export async function lookupKeycloakUserByEmail(
  config: KeycloakConnectionConfig,
  adminToken: string,
  email: string,
  fetchImpl: typeof fetch = fetch,
): Promise<KeycloakUserRecord[]> {
  const url = new URL(
    `/admin/realms/${encodeURIComponent(config.keycloakRealm)}/users`,
    config.keycloakInternalUrl,
  );
  url.searchParams.set('email', email);
  url.searchParams.set('exact', 'true');

  const response = await fetchImpl(url, {
    headers: keycloakAuthHeaders(adminToken),
  });
  if (!response.ok) {
    throw new Error(
      `Keycloak email lookup failed with HTTP ${response.status}`,
    );
  }
  return (await response.json()) as KeycloakUserRecord[];
}

export async function createKeycloakUserWithPassword(
  config: KeycloakConnectionConfig,
  adminToken: string,
  input: {
    username: string;
    email: string;
    displayName: string;
    password: string;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const usersUrl = new URL(
    `/admin/realms/${encodeURIComponent(config.keycloakRealm)}/users`,
    config.keycloakInternalUrl,
  );
  const personName = splitPersonName(input.displayName);

  const createRes = await fetchImpl(usersUrl, {
    method: 'POST',
    headers: keycloakAuthHeaders(adminToken),
    body: JSON.stringify({
      username: input.username,
      enabled: true,
      email: input.email,
      emailVerified: true,
      ...personName,
    }),
  });
  if (createRes.status !== 201) {
    throw new Error(
      `Keycloak user creation failed for ${input.username} with HTTP ${createRes.status}`,
    );
  }

  const location = createRes.headers.get('location');
  const subject = location?.split('/').filter(Boolean).at(-1);
  if (!subject) {
    throw new Error(
      `Keycloak user creation for ${input.username} returned no location header`,
    );
  }

  const passwordUrl = new URL(
    `/admin/realms/${encodeURIComponent(config.keycloakRealm)}/users/${encodeURIComponent(subject)}/reset-password`,
    config.keycloakInternalUrl,
  );
  const pwRes = await fetchImpl(passwordUrl, {
    method: 'PUT',
    headers: keycloakAuthHeaders(adminToken),
    body: JSON.stringify({
      type: 'password',
      value: input.password,
      temporary: false,
    }),
  });
  if (!pwRes.ok) {
    throw new Error(
      `Keycloak initial password set failed for ${input.username} with HTTP ${pwRes.status}`,
    );
  }

  return subject;
}

function base64Url(buffer: Buffer): string {
  return buffer
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function rewriteToInternalOrigin(targetUrl: string, internalOrigin: URL): URL {
  const parsed = new URL(targetUrl, internalOrigin);
  return new URL(`${parsed.pathname}${parsed.search}`, internalOrigin);
}

function collectCookies(headers: Headers): string {
  const raw =
    typeof headers.getSetCookie === 'function'
      ? headers.getSetCookie()
      : (headers.get('set-cookie')?.split(/,(?=\s*[A-Za-z0-9_-]+=)/) ?? []);
  return raw
    .map((entry) => entry.split(';')[0]?.trim())
    .filter(Boolean)
    .join('; ');
}

/**
 * Lấy access token cục bộ cho user trong môi trường local/test (KHÔNG in token/mật khẩu).
 * Hỗ trợ direct grant nếu chỉ định DEMO_KEYCLOAK_DIRECT_GRANT_CLIENT_ID; mặc định dùng
 * OIDC Authorization Code + PKCE (S256) qua client digix-web để không phải sửa digix-realm.json.
 */
export async function obtainLocalUserAccessToken(
  config: KeycloakConnectionConfig,
  username: string,
  password: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const tokenUrl = new URL(
    `/realms/${encodeURIComponent(config.keycloakRealm)}/protocol/openid-connect/token`,
    config.keycloakInternalUrl,
  );

  if (config.directGrantClientId) {
    const res = await fetchImpl(tokenUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'password',
        client_id: config.directGrantClientId,
        username,
        password,
      }),
    });
    if (!res.ok) {
      throw new Error(
        `Keycloak direct-grant login failed for ${username} with HTTP ${res.status}`,
      );
    }
    const tokenJson = (await res.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      throw new Error(
        `Keycloak direct-grant returned no token for ${username}`,
      );
    }
    return tokenJson.access_token;
  }

  // Standard OIDC Authorization Code + PKCE S256 flow (local only)
  const verifier = base64Url(randomBytes(32));
  const challenge = base64Url(createHash('sha256').update(verifier).digest());
  const state = base64Url(randomBytes(16));

  const authUrl = new URL(
    `/realms/${encodeURIComponent(config.keycloakRealm)}/protocol/openid-connect/auth`,
    config.keycloakInternalUrl,
  );
  authUrl.searchParams.set('client_id', config.webClientId);
  authUrl.searchParams.set('redirect_uri', config.webRedirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid profile email');
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('state', state);

  const authRes = await fetchImpl(authUrl, {
    method: 'GET',
    redirect: 'manual',
  });
  if (!authRes.ok) {
    throw new Error(
      `Keycloak OIDC auth page failed for ${username} with HTTP ${authRes.status}`,
    );
  }
  const html = await authRes.text();
  const cookies = collectCookies(authRes.headers);
  const actionMatch = html.match(/action="([^"]+)"/i);
  if (!actionMatch) {
    throw new Error(`Keycloak login form action not found for ${username}`);
  }
  const rawAction = actionMatch[1].replaceAll('&amp;', '&');
  const postUrl = rewriteToInternalOrigin(
    rawAction,
    config.keycloakInternalUrl,
  );

  const loginRes = await fetchImpl(postUrl, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      ...(cookies ? { cookie: cookies } : {}),
    },
    body: new URLSearchParams({
      username,
      password,
      credentialId: '',
    }),
  });

  const redirectLocation = loginRes.headers.get('location');
  if (!redirectLocation) {
    throw new Error(
      `Keycloak login did not redirect for ${username} (HTTP ${loginRes.status})`,
    );
  }
  const redirected = new URL(redirectLocation);
  const code = redirected.searchParams.get('code');
  if (!code) {
    throw new Error(
      `Keycloak login redirect missing auth code for ${username}`,
    );
  }

  const exchangeRes = await fetchImpl(tokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: config.webClientId,
      redirect_uri: config.webRedirectUri,
      code,
      code_verifier: verifier,
    }),
  });
  if (!exchangeRes.ok) {
    throw new Error(
      `Keycloak token exchange failed for ${username} with HTTP ${exchangeRes.status}`,
    );
  }
  const tokenData = (await exchangeRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    throw new Error(
      `Keycloak token exchange returned no access_token for ${username}`,
    );
  }
  return tokenData.access_token;
}
