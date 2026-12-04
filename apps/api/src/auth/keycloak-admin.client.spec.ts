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

import {
  KeycloakAdminClient,
  KeycloakAdminUnavailableError,
  KeycloakPasswordPolicyError,
  KeycloakUserConflictError,
  type KeycloakAdminClientConfig,
} from './keycloak-admin.client';

describe('KeycloakAdminClient', () => {
  const config: KeycloakAdminClientConfig = {
    internalUrl: new URL('http://keycloak:8080'),
    realm: 'digix',
    adminUsername: 'admin',
    adminPassword: 'admin-password',
    requestTimeoutMs: 5000,
  };
  const user = {
    username: 'admin',
    email: 'admin@example.com',
    firstName: 'Nguyen',
    lastName: 'Van A',
    password: 'correct-horse-battery',
  };

  it('creates a Keycloak user with the admin access token', async () => {
    const fetchImplementation = jest.fn() as jest.MockedFunction<typeof fetch>;
    fetchImplementation
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'admin-token' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(null, {
          status: 201,
          headers: {
            location:
              'http://keycloak:8080/admin/realms/digix/users/keycloak-subject',
          },
        }),
      );
    const client = new KeycloakAdminClient(config, fetchImplementation);

    await expect(client.createUser(user)).resolves.toBe('keycloak-subject');

    expect(fetchImplementation).toHaveBeenNthCalledWith(
      1,
      new URL(
        'http://keycloak:8080/realms/master/protocol/openid-connect/token',
      ),
      expect.objectContaining({
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
      }),
    );
    expect(fetchImplementation).toHaveBeenNthCalledWith(
      2,
      new URL('http://keycloak:8080/admin/realms/digix/users'),
      expect.objectContaining({
        method: 'POST',
        headers: {
          authorization: 'Bearer admin-token',
          'content-type': 'application/json',
        },
      }),
    );
    const createRequest = fetchImplementation.mock.calls[1]?.[1];
    expect(createRequest?.body).toContain('"username":"admin"');
    expect(createRequest?.body).toContain('"firstName":"Nguyen"');
    expect(createRequest?.body).toContain('"lastName":"Van A"');
  });

  it('reports a duplicate Keycloak email as a typed conflict', async () => {
    const fetchImplementation = jest.fn() as jest.MockedFunction<typeof fetch>;
    fetchImplementation
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'admin-token' }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ errorMessage: 'same email' }), {
          status: 409,
        }),
      );
    const client = new KeycloakAdminClient(config, fetchImplementation);

    await expect(client.createUser(user)).rejects.toEqual(
      new KeycloakUserConflictError('email'),
    );
  });

  it('reports a network failure as Keycloak unavailable', async () => {
    const fetchImplementation = jest.fn() as jest.MockedFunction<typeof fetch>;
    fetchImplementation.mockRejectedValue(new Error('connection refused'));
    const client = new KeycloakAdminClient(config, fetchImplementation);

    await expect(client.createUser(user)).rejects.toEqual(
      new KeycloakAdminUnavailableError('Keycloak admin login request failed.'),
    );
  });

  it('aborts a Keycloak request that exceeds the configured timeout', async () => {
    jest.useFakeTimers();
    const fetchImplementation = jest.fn(
      (_input: URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        }),
    ) as jest.MockedFunction<typeof fetch>;
    const client = new KeycloakAdminClient(
      { ...config, requestTimeoutMs: 10 },
      fetchImplementation,
    );

    const registration = expect(client.createUser(user)).rejects.toEqual(
      new KeycloakAdminUnavailableError('Keycloak admin login timed out.'),
    );
    await jest.advanceTimersByTimeAsync(10);

    try {
      await registration;
    } finally {
      jest.useRealTimers();
    }
  });

  it('fails when Keycloak admin login returns no token', async () => {
    const fetchImplementation = jest.fn() as jest.MockedFunction<typeof fetch>;
    fetchImplementation.mockResolvedValue(
      new Response(JSON.stringify({}), { status: 200 }),
    );
    const client = new KeycloakAdminClient(config, fetchImplementation);

    await expect(client.createUser(user)).rejects.toThrow(
      'Keycloak admin login returned no access token',
    );
    expect(fetchImplementation).toHaveBeenCalledTimes(1);
  });

  it('fails when Keycloak does not return the created user location', async () => {
    const fetchImplementation = jest.fn() as jest.MockedFunction<typeof fetch>;
    fetchImplementation
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'admin-token' }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 201 }));
    const client = new KeycloakAdminClient(config, fetchImplementation);

    await expect(client.createUser(user)).rejects.toThrow(
      'Keycloak user creation returned no user location',
    );
  });

  it('deletes a Keycloak user with the admin access token', async () => {
    const fetchImplementation = jest.fn() as jest.MockedFunction<typeof fetch>;
    fetchImplementation
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'admin-token' }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const client = new KeycloakAdminClient(config, fetchImplementation);

    await expect(
      client.deleteUser('keycloak-subject'),
    ).resolves.toBeUndefined();

    expect(fetchImplementation).toHaveBeenNthCalledWith(
      2,
      new URL('http://keycloak:8080/admin/realms/digix/users/keycloak-subject'),
      expect.objectContaining({
        method: 'DELETE',
        headers: {
          authorization: 'Bearer admin-token',
          'content-type': 'application/json',
        },
      }),
    );
  });

  function adminTokenThen(response: Response) {
    const fetchImplementation = jest.fn() as jest.MockedFunction<typeof fetch>;
    fetchImplementation
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'admin-token' }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(response);
    return fetchImplementation;
  }

  it('creates a user with a temporary password and UPDATE_PASSWORD', async () => {
    const fetchImplementation = adminTokenThen(
      new Response(null, {
        status: 201,
        headers: {
          location: 'http://keycloak:8080/admin/realms/digix/users/new-sub',
        },
      }),
    );
    const client = new KeycloakAdminClient(config, fetchImplementation);

    await expect(
      client.createUser({ ...user, temporaryPassword: true }),
    ).resolves.toBe('new-sub');

    const body = JSON.parse(
      fetchImplementation.mock.calls[1]?.[1]?.body as string,
    ) as Record<string, unknown>;
    expect(body.credentials).toEqual([
      { type: 'password', value: user.password, temporary: true },
    ]);
    expect(body.requiredActions).toEqual(['UPDATE_PASSWORD']);
  });

  it('keeps self-registration passwords permanent', async () => {
    const fetchImplementation = adminTokenThen(
      new Response(null, {
        status: 201,
        headers: {
          location: 'http://keycloak:8080/admin/realms/digix/users/new-sub',
        },
      }),
    );
    const client = new KeycloakAdminClient(config, fetchImplementation);

    await client.createUser(user);

    const body = JSON.parse(
      fetchImplementation.mock.calls[1]?.[1]?.body as string,
    ) as Record<string, unknown>;
    expect(body.credentials).toEqual([
      { type: 'password', value: user.password, temporary: false },
    ]);
    expect(body).not.toHaveProperty('requiredActions');
  });

  it('resets a password as temporary', async () => {
    const fetchImplementation = adminTokenThen(
      new Response(null, { status: 204 }),
    );
    const client = new KeycloakAdminClient(config, fetchImplementation);

    await expect(
      client.resetTemporaryPassword('sub-1', 'Tmp-Password-123'),
    ).resolves.toBeUndefined();

    expect(fetchImplementation).toHaveBeenNthCalledWith(
      2,
      new URL(
        'http://keycloak:8080/admin/realms/digix/users/sub-1/reset-password',
      ),
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({
          type: 'password',
          value: 'Tmp-Password-123',
          temporary: true,
        }),
      }),
    );
  });

  it('maps a rejected password reset to a policy error', async () => {
    const client = new KeycloakAdminClient(
      config,
      adminTokenThen(
        new Response('{"error":"invalidPassword"}', { status: 400 }),
      ),
    );

    await expect(
      client.resetTemporaryPassword('sub-1', 'short'),
    ).rejects.toBeInstanceOf(KeycloakPasswordPolicyError);
  });

  it('reports other password reset failures as unavailable', async () => {
    const client = new KeycloakAdminClient(
      config,
      adminTokenThen(new Response('boom', { status: 500 })),
    );

    await expect(
      client.resetTemporaryPassword('sub-1', 'Tmp-Password-123'),
    ).rejects.toBeInstanceOf(KeycloakAdminUnavailableError);
  });
});
