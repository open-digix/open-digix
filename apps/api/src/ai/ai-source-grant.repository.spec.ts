import type { Pool } from 'pg';
import type { AiScope } from './ai.types';
import { AiSourceGrantRepository } from './ai-source-grant.repository';

describe('AiSourceGrantRepository', () => {
  const scope: AiScope = {
    tenantId: 'tenant-a',
    applicationId: 'target-app',
    applicationVersionId: 'target-version',
    membershipId: 'member-a',
  };

  it('uses live tenant/app/version/membership and source policy predicates', async () => {
    const query = jest.fn().mockResolvedValue({
      rows: [
        {
          source_id: 'source-1',
          source_version: 2,
          source_auth_revision: 4,
          owner_application_id: 'source-app',
          policy_stamp: 'policy',
        },
      ],
    });
    const repository = new AiSourceGrantRepository({
      query,
    } as unknown as Pool);

    await expect(repository.findEligible(scope, ['source-1'])).resolves.toEqual(
      [
        {
          sourceId: 'source-1',
          version: 2,
          authRevision: 4,
          ownerApplicationId: 'source-app',
          policyStamp: 'policy',
        },
      ],
    );

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('s.tenant_id = $1');
    expect(sql).toContain('g.target_application_id = $2');
    expect(sql).toContain('g.target_application_version_id = $3');
    expect(sql).toContain('tm.id = $4');
    expect(sql).toContain('s.id = ANY($5::uuid[])');
    expect(sql).toContain("share.status = 'active'");
    expect(sql).toContain("scope_version.status = 'published'");
    expect(sql).toContain("f.scan_status = 'clean'");
    expect(sql).toContain(
      'r.application_version_id = s.application_version_id',
    );
    expect(sql).toContain('target_role.code = ANY(share.target_roles)');
    expect(sql).toContain("target_permission.permission = 'ai.ask'");
    expect(sql).toContain("owner_permission.permission = 'ai.sources.manage'");
    expect(sql).toContain('owner_tm.id = s.selected_by_membership_id');
    expect(params).toEqual([
      scope.tenantId,
      scope.applicationId,
      scope.applicationVersionId,
      scope.membershipId,
      ['source-1'],
    ]);
  });

  it('does not query when no source was requested', async () => {
    const query = jest.fn();
    const repository = new AiSourceGrantRepository({
      query,
    } as unknown as Pool);

    await expect(repository.findEligible(scope, [])).resolves.toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it('does not recreate a revoked grant with the same identity', async () => {
    const query = jest.fn().mockResolvedValue({
      rows: [{ status: 'revoked' }],
    });
    const repository = new AiSourceGrantRepository({
      query,
    } as unknown as Pool);
    const writer = { query } as never;

    await expect(
      repository.create(writer, {
        tenantId: 'tenant-a',
        sourceApplicationId: 'source-app',
        sourceId: 'source-a',
        targetApplicationId: 'target-app',
        targetApplicationVersionId: 'target-version',
        appShareId: 'share-a',
        membershipId: 'member-a',
      }),
    ).rejects.toThrow('AI_SOURCE_GRANT_REVOKED');
    expect(query).toHaveBeenCalledTimes(1);
  });
});
