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

import type { Pool } from 'pg';
import type { AuditService } from '../audit/audit.service';
import {
  LastTenantAdminError,
  TenantMemberNotFoundError,
  TenantMemberRepository,
  TenantMemberStatusConflictError,
} from './tenant-member.repository';

const TENANT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACTOR = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TARGET = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

describe('TenantMemberRepository', () => {
  let query: jest.Mock;
  let poolQuery: jest.Mock;
  let release: jest.Mock;
  let audit: { record: jest.Mock };
  let repository: TenantMemberRepository;

  beforeEach(() => {
    query = jest.fn().mockResolvedValue({ rows: [] });
    poolQuery = jest.fn().mockResolvedValue({ rows: [] });
    release = jest.fn();
    audit = { record: jest.fn().mockResolvedValue(undefined) };
    const pool = {
      query: poolQuery,
      connect: jest.fn().mockResolvedValue({ query, release }),
    };
    repository = new TenantMemberRepository(
      pool as unknown as Pool,
      audit as unknown as AuditService,
    );
  });

  function targetRow(overrides: Record<string, unknown> = {}) {
    return {
      rows: [
        {
          membership_id: TARGET,
          status: 'active',
          user_id: 'u',
          identity_issuer: 'iss',
          identity_subject: 'sub',
          is_admin: false,
          other_memberships: 0,
          ...overrides,
        },
      ],
    };
  }

  it('lists non-removed members of the tenant only', async () => {
    await repository.list(TENANT);
    expect(poolQuery).toHaveBeenCalledWith(
      expect.stringContaining("m.status <> 'removed'"),
      [TENANT],
    );
  });

  it('creates user, membership, admin role and audit in one transaction', async () => {
    query.mockImplementation((sql: string) => {
      if (sql.includes('INSERT INTO identity_users'))
        return { rows: [{ id: 'user-1' }] };
      if (sql.includes('INSERT INTO tenant_memberships'))
        return { rows: [{ id: TARGET }] };
      if (sql.includes('FROM tenant_roles'))
        return { rows: [{ id: 'role-admin' }] };
      return { rows: [] };
    });

    await expect(
      repository.create({
        tenantId: TENANT,
        actorMembershipId: ACTOR,
        identityIssuer: 'iss',
        identitySubject: 'sub',
        email: 'a@example.com',
        displayName: 'A',
        role: 'tenant_admin',
      }),
    ).resolves.toBe(TARGET);

    const sqls = (query.mock.calls as unknown[][]).map((call) =>
      String(call[0]),
    );
    expect(sqls[0]).toBe('BEGIN');
    expect(sqls[1]).toContain('FOR UPDATE');
    expect(
      sqls.some((sql) => sql.includes('INSERT INTO membership_roles')),
    ).toBe(true);
    expect(sqls.at(-1)).toBe('COMMIT');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'tenant.member.created',
        resourceId: TARGET,
        metadata: { targetMembershipId: TARGET, roleCode: 'tenant_admin' },
      }),
      expect.anything(),
    );
    expect(release).toHaveBeenCalled();
  });

  it('does not assign a tenant role to plain members', async () => {
    query.mockImplementation((sql: string) =>
      sql.includes('RETURNING id') ? { rows: [{ id: 'x' }] } : { rows: [] },
    );
    await repository.create({
      tenantId: TENANT,
      actorMembershipId: ACTOR,
      identityIssuer: 'iss',
      identitySubject: 'sub',
      email: 'a@example.com',
      displayName: 'A',
      role: 'member',
    });
    const sqls = (query.mock.calls as unknown[][]).map((call) =>
      String(call[0]),
    );
    expect(
      sqls.some((sql) => sql.includes('INSERT INTO membership_roles')),
    ).toBe(false);
  });

  it('rolls back when the database fails', async () => {
    query.mockImplementation((sql: string) => {
      if (sql.includes('INSERT INTO identity_users')) throw new Error('boom');
      return { rows: [] };
    });
    await expect(
      repository.create({
        tenantId: TENANT,
        actorMembershipId: ACTOR,
        identityIssuer: 'iss',
        identitySubject: 'sub',
        email: 'a@example.com',
        displayName: 'A',
        role: 'member',
      }),
    ).rejects.toThrow('boom');
    expect(query).toHaveBeenCalledWith('ROLLBACK');
  });

  it('suspends a member and audits the transition', async () => {
    query.mockImplementation((sql: string) =>
      sql.includes('AS other_memberships') ? targetRow() : { rows: [] },
    );
    await expect(
      repository.updateStatus({
        tenantId: TENANT,
        membershipId: TARGET,
        actorMembershipId: ACTOR,
        status: 'suspended',
      }),
    ).resolves.toEqual({ fromStatus: 'active', changed: true });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'tenant.member.status_changed',
        metadata: {
          targetMembershipId: TARGET,
          fromStatus: 'active',
          toStatus: 'suspended',
        },
      }),
      expect.anything(),
    );
  });

  it('refuses to suspend the last active admin', async () => {
    query.mockImplementation((sql: string) => {
      if (sql.includes('AS other_memberships'))
        return targetRow({ is_admin: true });
      if (sql.includes('count(*)::int AS count'))
        return { rows: [{ count: 0 }] };
      return { rows: [] };
    });
    await expect(
      repository.updateStatus({
        tenantId: TENANT,
        membershipId: TARGET,
        actorMembershipId: ACTOR,
        status: 'suspended',
      }),
    ).rejects.toBeInstanceOf(LastTenantAdminError);
    expect(query).toHaveBeenCalledWith('ROLLBACK');
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('allows suspending an admin when another active admin remains', async () => {
    query.mockImplementation((sql: string) => {
      if (sql.includes('AS other_memberships'))
        return targetRow({ is_admin: true });
      if (sql.includes('count(*)::int AS count'))
        return { rows: [{ count: 1 }] };
      return { rows: [] };
    });
    await expect(
      repository.updateStatus({
        tenantId: TENANT,
        membershipId: TARGET,
        actorMembershipId: ACTOR,
        status: 'removed',
      }),
    ).resolves.toEqual({ fromStatus: 'active', changed: true });
  });

  it('is a no-op when the status is unchanged', async () => {
    query.mockImplementation((sql: string) =>
      sql.includes('AS other_memberships') ? targetRow() : { rows: [] },
    );
    await expect(
      repository.updateStatus({
        tenantId: TENANT,
        membershipId: TARGET,
        actorMembershipId: ACTOR,
        status: 'active',
      }),
    ).resolves.toEqual({ fromStatus: 'active', changed: false });
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('rejects missing and removed memberships', async () => {
    await expect(
      repository.updateStatus({
        tenantId: TENANT,
        membershipId: TARGET,
        actorMembershipId: ACTOR,
        status: 'active',
      }),
    ).rejects.toBeInstanceOf(TenantMemberNotFoundError);

    query.mockImplementation((sql: string) =>
      sql.includes('AS other_memberships')
        ? targetRow({ status: 'removed' })
        : { rows: [] },
    );
    await expect(
      repository.updateStatus({
        tenantId: TENANT,
        membershipId: TARGET,
        actorMembershipId: ACTOR,
        status: 'active',
      }),
    ).rejects.toBeInstanceOf(TenantMemberStatusConflictError);
  });

  it('records password resets without secrets', async () => {
    await repository.recordPasswordReset({
      tenantId: TENANT,
      membershipId: TARGET,
      actorMembershipId: ACTOR,
    });
    expect(audit.record).toHaveBeenCalledWith({
      tenantId: TENANT,
      actorMembershipId: ACTOR,
      action: 'tenant.member.password_reset',
      resourceType: 'tenant_membership',
      resourceId: TARGET,
      result: 'success',
      metadata: { targetMembershipId: TARGET },
    });
  });
});
