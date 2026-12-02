import { AiSourceService } from './ai-source.service';

const actor = {
  tenantId: 'tenant-a',
  membershipId: 'membership-a',
};

function makeService() {
  const index = {
    publishedVersion: jest.fn().mockResolvedValue('version-a'),
  };
  const sources = {
    selectPublishedConfig: jest
      .fn()
      .mockResolvedValue({ sourceId: 'source-a', jobId: 'job-a' }),
    selectCleanTextFile: jest
      .fn()
      .mockResolvedValue({ sourceId: 'source-a', jobId: 'job-a' }),
    revokeSource: jest.fn().mockResolvedValue(undefined),
  };
  const grants = {
    transaction: jest.fn((operation: (client: unknown) => Promise<unknown>) =>
      operation({ query: jest.fn() }),
    ),
    create: jest.fn(),
    revoke: jest.fn(),
  };
  const shares = { findByIdForUpdate: jest.fn() };
  const authorization = {
    requirePermission: jest.fn().mockResolvedValue(undefined),
  };
  const idempotency = {
    claim: jest
      .fn()
      .mockResolvedValue({ kind: 'claimed', requestHash: 'hash' }),
    complete: jest.fn().mockResolvedValue(undefined),
    fail: jest.fn().mockResolvedValue(undefined),
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };

  const service = new AiSourceService(
    index as never,
    sources as never,
    grants as never,
    shares as never,
    authorization as never,
    idempotency as never,
    audit as never,
  );
  return { service, index, sources, grants, authorization, idempotency };
}

describe('AiSourceService', () => {
  it('selects only through the source-management permission and pins the published version', async () => {
    const { service, sources, authorization } = makeService();
    await expect(
      service.select(
        actor,
        'app-a',
        {
          kind: 'published_config',
          readerRoleIds: ['role-a'],
        },
        'select-key',
      ),
    ).resolves.toEqual({
      sourceId: 'source-a',
      jobId: 'job-a',
      applicationVersionId: 'version-a',
    });
    expect(authorization.requirePermission).toHaveBeenCalledWith(
      {
        tenantId: actor.tenantId,
        applicationId: 'app-a',
        membershipId: actor.membershipId,
      },
      'ai.sources.manage',
    );
    expect(sources.selectPublishedConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: actor.tenantId,
        applicationId: 'app-a',
        applicationVersionId: 'version-a',
      }),
      ['role-a'],
    );
  });

  it('revokes by source owner app without requiring a current published version', async () => {
    const { service, sources, index } = makeService();
    await expect(
      service.revokeSource(
        actor,
        'app-a',
        '550e8400-e29b-41d4-a716-446655440000',
        'revoke-key',
      ),
    ).resolves.toEqual({
      sourceId: '550e8400-e29b-41d4-a716-446655440000',
      status: 'revoked',
    });
    expect(index.publishedVersion).not.toHaveBeenCalled();
    expect(sources.revokeSource).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: actor.tenantId,
        applicationId: 'app-a',
        applicationVersionId: '',
      }),
      '550e8400-e29b-41d4-a716-446655440000',
    );
  });
});
