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

export interface KeycloakAdminClientConfig {
  readonly internalUrl: URL;
  readonly realm: string;
  readonly adminUsername: string;
  readonly adminPassword: string;
  readonly requestTimeoutMs: number;
}

export interface CreateKeycloakUserInput {
  readonly username: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly password: string;
  /**
   * Mật khẩu tạm do quản trị cấp: Keycloak bắt người dùng đổi mật khẩu
   * ở lần đăng nhập đầu (required action UPDATE_PASSWORD).
   */
  readonly temporaryPassword?: boolean;
}

export type KeycloakUserConflictField = 'username' | 'email';

export class KeycloakUserConflictError extends Error {
  constructor(readonly field: KeycloakUserConflictField) {
    super(`Keycloak user already exists with the same ${field}.`);
    this.name = 'KeycloakUserConflictError';
  }
}

export class KeycloakAdminUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KeycloakAdminUnavailableError';
  }
}

export class KeycloakPasswordPolicyError extends Error {
  constructor() {
    super('Keycloak rejected the password by realm password policy.');
    this.name = 'KeycloakPasswordPolicyError';
  }
}

interface KeycloakTokenResponse {
  readonly access_token?: string;
}

export class KeycloakAdminClient {
  constructor(
    private readonly config: KeycloakAdminClientConfig,
    private readonly fetchImplementation: typeof fetch = fetch,
  ) {}

  async createUser(input: CreateKeycloakUserInput): Promise<string> {
    const accessToken = await this.getAdminToken();
    const userUrl = new URL(
      `/admin/realms/${encodeURIComponent(this.config.realm)}/users`,
      this.config.internalUrl,
    );
    const response = await this.fetchWithTimeout(
      userUrl,
      {
        method: 'POST',
        headers: this.jsonHeaders(accessToken),
        body: JSON.stringify({
          username: input.username,
          enabled: true,
          email: input.email,
          emailVerified: false,
          firstName: input.firstName,
          lastName: input.lastName,
          credentials: [
            {
              type: 'password',
              value: input.password,
              temporary: input.temporaryPassword === true,
            },
          ],
          ...(input.temporaryPassword === true
            ? { requiredActions: ['UPDATE_PASSWORD'] }
            : {}),
        }),
      },
      'Keycloak user creation',
    );

    if (response.status === 409) {
      throw new KeycloakUserConflictError(
        keycloakConflictField(await response.text()),
      );
    }

    if (response.status !== 201) {
      throw new KeycloakAdminUnavailableError(
        `Keycloak user creation failed with HTTP ${response.status}: ${await response.text()}`,
      );
    }

    const location = response.headers.get('location');
    const subject = location?.split('/').filter(Boolean).at(-1);
    if (!subject) {
      throw new KeycloakAdminUnavailableError(
        'Keycloak user creation returned no user location',
      );
    }
    return subject;
  }

  async deleteUser(subject: string): Promise<void> {
    const accessToken = await this.getAdminToken();
    const userUrl = new URL(
      `/admin/realms/${encodeURIComponent(this.config.realm)}/users/${encodeURIComponent(subject)}`,
      this.config.internalUrl,
    );
    const response = await this.fetchWithTimeout(
      userUrl,
      {
        method: 'DELETE',
        headers: this.jsonHeaders(accessToken),
      },
      'Keycloak user deletion',
    );

    if (!response.ok) {
      throw new KeycloakAdminUnavailableError(
        `Keycloak user deletion failed with HTTP ${response.status}: ${await response.text()}`,
      );
    }
  }

  /**
   * Đặt mật khẩu tạm mới. Keycloak tự thêm required action UPDATE_PASSWORD
   * khi `temporary` là true nên người dùng phải đổi ở lần đăng nhập kế tiếp.
   */
  async resetTemporaryPassword(
    subject: string,
    password: string,
  ): Promise<void> {
    const accessToken = await this.getAdminToken();
    const url = new URL(
      `/admin/realms/${encodeURIComponent(this.config.realm)}/users/${encodeURIComponent(subject)}/reset-password`,
      this.config.internalUrl,
    );
    const response = await this.fetchWithTimeout(
      url,
      {
        method: 'PUT',
        headers: this.jsonHeaders(accessToken),
        body: JSON.stringify({
          type: 'password',
          value: password,
          temporary: true,
        }),
      },
      'Keycloak password reset',
    );

    if (response.status === 400) {
      throw new KeycloakPasswordPolicyError();
    }
    if (!response.ok) {
      throw new KeycloakAdminUnavailableError(
        `Keycloak password reset failed with HTTP ${response.status}`,
      );
    }
  }

  private async getAdminToken(): Promise<string> {
    const tokenUrl = new URL(
      '/realms/master/protocol/openid-connect/token',
      this.config.internalUrl,
    );
    const body = new URLSearchParams({
      grant_type: 'password',
      client_id: 'admin-cli',
      username: this.config.adminUsername,
      password: this.config.adminPassword,
    });
    const response = await this.fetchWithTimeout(
      tokenUrl,
      {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body,
      },
      'Keycloak admin login',
    );

    if (!response.ok) {
      throw new KeycloakAdminUnavailableError(
        `Keycloak admin login failed with HTTP ${response.status}: ${await response.text()}`,
      );
    }

    const token = (await response.json()) as KeycloakTokenResponse;
    if (!token.access_token) {
      throw new KeycloakAdminUnavailableError(
        'Keycloak admin login returned no access token',
      );
    }
    return token.access_token;
  }

  private jsonHeaders(accessToken: string): Record<string, string> {
    return {
      authorization: `Bearer ${accessToken}`,
      'content-type': 'application/json',
    };
  }

  private async fetchWithTimeout(
    input: URL,
    init: RequestInit,
    operation: string,
  ): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this.config.requestTimeoutMs,
    );

    try {
      return await this.fetchImplementation(input, {
        ...init,
        signal: controller.signal,
      });
    } catch {
      const suffix = controller.signal.aborted ? 'timed out' : 'request failed';
      throw new KeycloakAdminUnavailableError(`${operation} ${suffix}.`);
    } finally {
      clearTimeout(timeout);
    }
  }
}

function keycloakConflictField(
  responseBody: string,
): KeycloakUserConflictField {
  return /email/i.test(responseBody) ? 'email' : 'username';
}
