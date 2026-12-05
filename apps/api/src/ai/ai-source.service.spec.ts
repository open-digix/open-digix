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

import { ForbiddenException } from '@nestjs/common';
import { AiSourceService } from './ai-source.service';
import { AiUnavailableError } from './ai.types';

const actor = {
  tenantId: 'tenant-a',
  membershipId: 'membership-a',
};

function makeService() {
  const index = {
    publishedVersion: jest.fn().mockResolvedValue('version-a'),
    listSources: jest.fn().mockResolvedValue([]),
    getSourceDetail: jest.fn().mockResolvedValue(null),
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
    linkMaterial: jest.fn().mockResolvedValue(null),
    unlinkMaterial: jest.fn(),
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
  const storedFiles = {
    listApplicationFiles: jest.fn().mockResolvedValue([]),
    uploadPending: jest.fn(),
  };

  const service = new AiSourceService(
    index as never,
    sources as never,
    grants as never,
    shares as never,
    authorization as never,
    idempotency as never,
    audit as never,
    storedFiles as never,
  );
  return {
    service,
    index,
    sources,
    grants,
    authorization,
    idempotency,
    storedFiles,
  };
}

describe('AiSourceService', () => {
  it('lists application-scoped files only with source-management permission', async () => {
    const { service, storedFiles, authorization } = makeService();
    const createdAt = new Date('2026-12-05T00:00:00.000Z');
    storedFiles.listApplicationFiles.mockResolvedValueOnce([
      {
        id: 'file-a',
        originalName: 'rules.txt',
        contentType: 'text/plain',
        sizeBytes: 12,
        checksumSha256: 'a'.repeat(64),
        scanStatus: 'clean',
        createdAt,
      },
    ]);

    await expect(service.listFiles(actor, 'app-a')).resolves.toEqual([
      {
        id: 'file-a',
        originalName: 'rules.txt',
        contentType: 'text/plain',
        sizeBytes: 12,
        checksumSha256: 'a'.repeat(64),
        scanStatus: 'clean',
        createdAt: createdAt.toISOString(),
      },
    ]);
    expect(authorization.requirePermission).toHaveBeenCalledWith(
      {
        tenantId: actor.tenantId,
        applicationId: 'app-a',
        membershipId: actor.membershipId,
      },
      'ai.sources.manage',
    );
    expect(storedFiles.listApplicationFiles).toHaveBeenCalledWith(
      actor.tenantId,
      'app-a',
    );
  });

  it('uploads a standalone application file with tenant and app scope', async () => {
    const { service, storedFiles } = makeService();
    const createdAt = new Date('2026-12-05T00:00:00.000Z');
    storedFiles.uploadPending.mockResolvedValueOnce({
      id: 'file-a',
      originalName: 'rules.txt',
      contentType: 'text/plain',
      sizeBytes: 12,
      checksumSha256: 'a'.repeat(64),
      scanStatus: 'clean',
      createdAt,
    });

    await expect(
      service.uploadFile(actor, 'app-a', {
        originalname: 'rules.txt',
        mimetype: 'text/plain',
        buffer: Buffer.from('hello rules'),
      }),
    ).resolves.toMatchObject({
      id: 'file-a',
      originalName: 'rules.txt',
      scanStatus: 'clean',
      createdAt: createdAt.toISOString(),
    });
    expect(storedFiles.uploadPending).toHaveBeenCalledWith({
      tenantId: actor.tenantId,
      applicationId: 'app-a',
      originalName: 'rules.txt',
      contentType: 'text/plain',
      body: Buffer.from('hello rules'),
      createdByMembershipId: actor.membershipId,
    });
  });

  it('lists persisted sources only with the source-management permission', async () => {
    const { service, index, authorization } = makeService();
    index.listSources.mockResolvedValueOnce([
      { sourceId: 'source-a', status: 'active' },
    ]);

    await expect(service.list(actor, 'app-a')).resolves.toEqual({
      items: [{ sourceId: 'source-a', status: 'active' }],
    });
    expect(authorization.requirePermission).toHaveBeenCalledWith(
      {
        tenantId: actor.tenantId,
        applicationId: 'app-a',
        membershipId: actor.membershipId,
      },
      'ai.sources.manage',
    );
    expect(index.listSources).toHaveBeenCalledWith(actor.tenantId, 'app-a');
  });

  it('falls back to readable sources for an assistant user without source-management permission', async () => {
    const { service, index, authorization } = makeService();
    authorization.requirePermission
      .mockRejectedValueOnce(new ForbiddenException())
      .mockResolvedValueOnce(undefined);
    index.listSources.mockResolvedValueOnce([
      { sourceId: 'source-readable', status: 'active' },
    ]);

    await expect(service.list(actor, 'app-a')).resolves.toEqual({
      items: [{ sourceId: 'source-readable', status: 'active' }],
    });
    expect(authorization.requirePermission).toHaveBeenNthCalledWith(
      2,
      {
        tenantId: actor.tenantId,
        applicationId: 'app-a',
        membershipId: actor.membershipId,
      },
      'ai.ask',
    );
    expect(index.listSources).toHaveBeenCalledWith(
      actor.tenantId,
      'app-a',
      actor.membershipId,
    );
  });

  it('returns source details only with source-management permission', async () => {
    const { service, index, authorization } = makeService();
    const detail = {
      sourceId: 'source-a',
      status: 'active',
      chunkCount: 1,
      chunks: [{ id: 'chunk-a', preview: 'preview' }],
    };
    index.getSourceDetail.mockResolvedValueOnce(detail);

    await expect(service.detail(actor, 'app-a', 'source-a')).resolves.toEqual(
      detail,
    );
    expect(authorization.requirePermission).toHaveBeenCalledWith(
      {
        tenantId: actor.tenantId,
        applicationId: 'app-a',
        membershipId: actor.membershipId,
      },
      'ai.sources.manage',
    );
    expect(index.getSourceDetail).toHaveBeenCalledWith(
      actor.tenantId,
      'app-a',
      'source-a',
    );
  });

  it('returns source details only when an assistant user can read that source', async () => {
    const { service, index, authorization } = makeService();
    const detail = {
      sourceId: 'source-readable',
      status: 'active',
      chunkCount: 1,
      chunks: [{ id: 'chunk-a', preview: 'preview' }],
    };
    authorization.requirePermission
      .mockRejectedValueOnce(new ForbiddenException())
      .mockResolvedValueOnce(undefined);
    index.getSourceDetail.mockResolvedValueOnce(detail);

    await expect(
      service.detail(actor, 'app-a', 'source-readable'),
    ).resolves.toEqual(detail);
    expect(index.getSourceDetail).toHaveBeenCalledWith(
      actor.tenantId,
      'app-a',
      'source-readable',
      actor.membershipId,
    );
  });

  it('does not expose details for a source outside the app scope', async () => {
    const { service } = makeService();
    await expect(
      service.detail(actor, 'app-a', 'source-missing'),
    ).rejects.toMatchObject({
      status: 404,
      response: { error: { code: 'AI_SOURCE_NOT_FOUND' } },
    });
  });

  it('requires both source management and material read before linking', async () => {
    const { service, grants, authorization } = makeService();
    await expect(
      service.linkMaterial(
        actor,
        'source-app',
        '550e8400-e29b-41d4-a716-446655440000',
        '550e8400-e29b-41d4-a716-446655440001',
        'link-key',
      ),
    ).rejects.toMatchObject({
      status: 422,
      response: {
        error: { code: 'AI_MATERIAL_LINK_INVALID' },
      },
    });
    expect(authorization.requirePermission).toHaveBeenCalledWith(
      expect.objectContaining({ applicationId: 'source-app' }),
      'erp.materials.materials.read',
    );
    expect(grants.transaction).toHaveBeenCalled();
  });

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

  it('stores the normalized 422 response for a failed source selection', async () => {
    const { service, sources, idempotency } = makeService();
    sources.selectCleanTextFile.mockRejectedValueOnce(
      new AiUnavailableError('SOURCE_UNAVAILABLE'),
    );
    const input = {
      kind: 'file' as const,
      fileId: 'file-a',
      readerRoleIds: ['role-a'],
    };
    await expect(
      service.select(actor, 'app-a', input, 'key-a'),
    ).rejects.toMatchObject({ status: 422 });
    const [[scope, , status, body]] = idempotency.fail.mock
      .calls as unknown as [
      { action: string },
      unknown,
      number,
      { error: { code: string } },
    ][];
    expect(scope.action).toBe('ai.source.select');
    expect(status).toBe(422);
    expect(body.error.code).toBe('SOURCE_UNAVAILABLE');
  });

  it('stores a normalized 404 when a grant is missing', async () => {
    const { service, grants, idempotency } = makeService();
    grants.revoke.mockRejectedValueOnce(new Error('AI_SOURCE_GRANT_NOT_FOUND'));
    await expect(
      service.revokeGrant(actor, 'app-a', 'source-a', 'grant-a', 'key-a'),
    ).rejects.toMatchObject({ status: 404 });
    const [[scope, , status, body]] = idempotency.fail.mock
      .calls as unknown as [
      { action: string },
      unknown,
      number,
      { error: { code: string } },
    ][];
    expect(scope.action).toBe('ai.source.grant.revoke');
    expect(status).toBe(404);
    expect(body.error.code).toBe('AI_SOURCE_GRANT_NOT_FOUND');
  });
});
