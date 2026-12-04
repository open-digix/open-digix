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

import { ConflictException, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Response } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { IdempotencyService } from '../idempotency/idempotency.service';
import type { IdempotencyScope } from '../idempotency/idempotency.types';
import type { TenantContextRequest } from '../identity/tenant-context.types';
import type { TenantContext } from '../identity/identity.types';
import { BuilderDraftController } from './builder-draft.controller';
import { BuilderDraftService } from './builder-draft.service';

describe('BuilderDraftController HTTP integration', () => {
  const appId = '33333333-3333-4333-8333-333333333333';
  const context: TenantContext = {
    user: {
      id: '11111111-1111-4111-8111-111111111111',
      subject: 'keycloak-subject',
      email: 'designer@example.test',
      displayName: 'Designer',
      status: 'active',
    },
    membership: {
      id: '22222222-2222-4222-8222-222222222222',
      status: 'active',
      tenant: {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        slug: 'tenant_alpha',
        name: 'Tenant Alpha',
        status: 'active',
      },
      roles: ['designer'],
    },
  };
  const draft = {
    applicationId: appId,
    appKey: 'purchase-request',
    appName: 'Purchase Request',
    appStatus: 'draft',
    versionId: '44444444-4444-4444-8444-444444444444',
    version: 1,
    versionStatus: 'draft',
    lockVersion: 1,
    revisionId: '55555555-5555-4555-8555-555555555555',
    revisionNo: 1,
    snapshotChecksum: 'a'.repeat(64),
    definition: {
      schemaVersion: '2.5',
      tenantId: context.membership.tenant.id,
      appId,
      version: 1,
      name: 'Purchase Request',
      features: [],
      roles: [],
      pages: [],
    },
    sourceMappings: [],
    openIssues: [],
    createdAt: new Date('2026-11-29T10:00:00.000Z'),
    schemaVersion: '2.5',
    pinnedCatalogVersion: '2026-11-demo-1',
  };
  const patched = {
    revisionId: '66666666-6666-4666-8666-666666666666',
    revisionNo: 2,
    lockVersion: 2,
    snapshotChecksum: 'b'.repeat(64),
    createdAt: new Date('2026-11-29T10:01:00.000Z'),
  };

  let app: INestApplication<App>;
  let getDraft: jest.Mock;
  let patchDraft: jest.Mock;
  let publishDraft: jest.Mock;
  let reconcilePublish: jest.Mock;
  let idempotency: {
    claim: jest.Mock;
    complete: jest.Mock;
    fail: jest.Mock;
  };
  const completed = new Map<string, unknown>();

  beforeEach(async () => {
    getDraft = jest.fn().mockResolvedValue(draft);
    patchDraft = jest.fn().mockResolvedValue(patched);
    publishDraft = jest.fn().mockResolvedValue({
      version: 1,
      lockVersion: 2,
      snapshotChecksum: 'a'.repeat(64),
      publishedAt: new Date('2026-11-29T10:02:00.000Z'),
    });
    reconcilePublish = jest.fn().mockResolvedValue({
      version: 1,
      lockVersion: 3,
      snapshotChecksum: 'a'.repeat(64),
      publishedAt: new Date('2026-11-29T10:03:00.000Z'),
    });
    idempotency = {
      claim: jest.fn().mockImplementation((scope: IdempotencyScope) => {
        const responseBody = completed.get(scope.idempotencyKey);
        if (responseBody !== undefined) {
          return {
            kind: 'replay',
            status: 'completed',
            responseStatus: 200,
            responseBody,
          };
        }
        return { kind: 'claimed', requestHash: 'http-test-hash' };
      }),
      complete: jest
        .fn()
        .mockImplementation(
          (
            scope: IdempotencyScope,
            _payload: unknown,
            _status: number,
            body: unknown,
          ) => {
            completed.set(scope.idempotencyKey, body);
          },
        ),
      fail: jest.fn(),
    };

    const moduleFixture = await Test.createTestingModule({
      controllers: [BuilderDraftController],
      providers: [
        {
          provide: BuilderDraftService,
          useValue: {
            getDraft,
            patchDraft,
            publishDraft,
            reconcilePublish,
          },
        },
        {
          provide: IdempotencyService,
          useValue: idempotency,
        },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use((req: TenantContextRequest, _res: Response, next: NextFunction) => {
      req.tenantContext = context;
      next();
    });
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    completed.clear();
  });

  it('returns 400 when v2.5 draft update has no idempotency key', async () => {
    const response = await request(app.getHttpServer())
      .patch(`/v1/apps/${appId}/drafts/1`)
      .send({ lockVersion: 1, definition: draft.definition })
      .expect(400);

    expect((response.body as { error: { code: string } }).error.code).toBe(
      'MISSING_IDEMPOTENCY_KEY',
    );
    expect(patchDraft).not.toHaveBeenCalled();
  });

  it('replays the same response and writes only once for a repeated key', async () => {
    const body = { lockVersion: 1, definition: draft.definition };
    const first = await request(app.getHttpServer())
      .patch(`/v1/apps/${appId}/drafts/1`)
      .set('Idempotency-Key', 'http-draft-save-1')
      .send(body)
      .expect(200);
    const second = await request(app.getHttpServer())
      .patch(`/v1/apps/${appId}/drafts/1`)
      .set('Idempotency-Key', 'http-draft-save-1')
      .send(body)
      .expect(200);

    expect(second.body).toEqual(first.body);
    expect(patchDraft).toHaveBeenCalledTimes(1);
    expect(idempotency.complete).toHaveBeenCalledTimes(1);
  });

  it('returns VERSION_CONFLICT through HTTP and records the failed claim', async () => {
    patchDraft.mockRejectedValueOnce(
      new ConflictException({
        error: {
          code: 'VERSION_CONFLICT',
          message: 'The draft has been modified by another change.',
        },
      }),
    );

    const response = await request(app.getHttpServer())
      .patch(`/v1/apps/${appId}/drafts/1`)
      .set('Idempotency-Key', 'http-draft-conflict-1')
      .send({ lockVersion: 1, definition: draft.definition })
      .expect(409);

    expect((response.body as { error: { code: string } }).error.code).toBe(
      'VERSION_CONFLICT',
    );
    expect(idempotency.fail).toHaveBeenCalledTimes(1);
  });

  it('publishes a draft with checksum, lock and idempotency preconditions', async () => {
    const response = await request(app.getHttpServer())
      .post(`/v1/apps/${appId}/drafts/1/publish`)
      .set('Idempotency-Key', 'http-publish-1')
      .send({ expectedChecksum: 'a'.repeat(64), lockVersion: 1 })
      .expect(200);

    expect(response.body).toEqual({
      appId,
      version: 1,
      publishedAt: '2026-11-29T10:02:00.000Z',
      checksum: 'a'.repeat(64),
      lockVersion: 2,
    });
    expect(publishDraft).toHaveBeenCalledWith(
      {
        tenantId: context.membership.tenant.id,
        applicationId: appId,
        version: 1,
        expectedChecksum: 'a'.repeat(64),
        lockVersion: 1,
      },
      context.membership.id,
    );
    expect(idempotency.complete).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'app.publish:v1' }),
      { version: 1, expectedChecksum: 'a'.repeat(64), lockVersion: 1 },
      200,
      response.body,
    );
  });

  it('replays a completed publish without calling the service again', async () => {
    const body = { expectedChecksum: 'a'.repeat(64), lockVersion: 1 };
    await request(app.getHttpServer())
      .post(`/v1/apps/${appId}/drafts/1/publish`)
      .set('Idempotency-Key', 'http-publish-replay')
      .send(body)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/v1/apps/${appId}/drafts/1/publish`)
      .set('Idempotency-Key', 'http-publish-replay')
      .send(body)
      .expect(200);

    expect(publishDraft).toHaveBeenCalledTimes(1);
  });

  it('requires an idempotency key for publish', async () => {
    const response = await request(app.getHttpServer())
      .post(`/v1/apps/${appId}/drafts/1/publish`)
      .send({ expectedChecksum: 'a'.repeat(64), lockVersion: 1 })
      .expect(400);

    expect((response.body as { error: { code: string } }).error.code).toBe(
      'MISSING_IDEMPOTENCY_KEY',
    );
    expect(publishDraft).not.toHaveBeenCalled();
  });

  it('does not cache a transient publish failure for retry', async () => {
    publishDraft.mockRejectedValueOnce(
      new Error('Flowable temporarily unavailable'),
    );

    await request(app.getHttpServer())
      .post(`/v1/apps/${appId}/drafts/1/publish`)
      .set('Idempotency-Key', 'http-publish-transient-1')
      .send({ expectedChecksum: 'a'.repeat(64), lockVersion: 1 })
      .expect(500);

    expect(idempotency.fail).not.toHaveBeenCalled();
  });

  it('reconciles a deployed publish using only server-owned workflow metadata', async () => {
    const response = await request(app.getHttpServer())
      .post(`/v1/apps/${appId}/drafts/1/publish/reconcile`)
      .set('Idempotency-Key', 'http-publish-reconcile-1')
      .expect(200);

    expect(response.body).toEqual({
      appId,
      version: 1,
      publishedAt: '2026-11-29T10:03:00.000Z',
      checksum: 'a'.repeat(64),
      lockVersion: 3,
    });
    expect(reconcilePublish).toHaveBeenCalledWith(
      {
        tenantId: context.membership.tenant.id,
        applicationId: appId,
        version: 1,
      },
      context.membership.id,
    );
    expect(idempotency.complete).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'app.publish.reconcile:v1' }),
      { version: 1 },
      200,
      response.body,
    );
  });

  it('requires an idempotency key for reconciliation', async () => {
    const response = await request(app.getHttpServer())
      .post(`/v1/apps/${appId}/drafts/1/publish/reconcile`)
      .expect(400);

    expect((response.body as { error: { code: string } }).error.code).toBe(
      'MISSING_IDEMPOTENCY_KEY',
    );
    expect(reconcilePublish).not.toHaveBeenCalled();
  });

  it('replays a completed reconciliation without calling the service again', async () => {
    const first = await request(app.getHttpServer())
      .post(`/v1/apps/${appId}/drafts/1/publish/reconcile`)
      .set('Idempotency-Key', 'http-publish-reconcile-replay')
      .expect(200);
    const second = await request(app.getHttpServer())
      .post(`/v1/apps/${appId}/drafts/1/publish/reconcile`)
      .set('Idempotency-Key', 'http-publish-reconcile-replay')
      .expect(200);

    expect(second.body).toEqual(first.body);
    expect(reconcilePublish).toHaveBeenCalledTimes(1);
  });
});
