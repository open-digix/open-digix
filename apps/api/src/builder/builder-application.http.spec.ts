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

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Response } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { IdempotencyService } from '../idempotency/idempotency.service';
import type { TenantContextRequest } from '../identity/tenant-context.types';
import type { TenantContext } from '../identity/identity.types';
import { BuilderApplicationController } from './builder-application.controller';
import { BuilderApplicationService } from './builder-application.service';

describe('BuilderApplicationController draft-version HTTP integration', () => {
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

  let app: INestApplication<App>;
  let createDraftVersion: jest.Mock;
  let idempotency: {
    claim: jest.Mock;
    complete: jest.Mock;
    fail: jest.Mock;
  };

  beforeEach(async () => {
    createDraftVersion = jest.fn().mockResolvedValue({
      appId,
      versionId: '55555555-5555-4555-8555-555555555555',
      version: 2,
      status: 'draft',
      schemaVersion: '2.5',
      lockVersion: 1,
      snapshotChecksum: 'b'.repeat(64),
      pinnedCatalogVersion: '2026-11-demo-1',
      baseVersion: 1,
    });
    idempotency = {
      claim: jest.fn().mockResolvedValue({
        kind: 'claimed',
        requestHash: 'request-hash',
      }),
      complete: jest.fn().mockResolvedValue(undefined),
      fail: jest.fn().mockResolvedValue(undefined),
    };

    const moduleFixture = await Test.createTestingModule({
      controllers: [BuilderApplicationController],
      providers: [
        {
          provide: BuilderApplicationService,
          useValue: { createDraftVersion },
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
  });

  it('creates a new draft version with the public response contract', async () => {
    const response = await request(app.getHttpServer())
      .post(`/v1/apps/${appId}/drafts`)
      .set('Idempotency-Key', 'http-draft-version-1')
      .send({ baseVersion: 1 })
      .expect(201);

    expect(response.body).toEqual({
      appId,
      version: 2,
      status: 'draft',
      schemaVersion: '2.5',
      lockVersion: 1,
      snapshotChecksum: 'b'.repeat(64),
      pinnedCatalogVersion: '2026-11-demo-1',
      baseVersion: 1,
    });
    expect(createDraftVersion).toHaveBeenCalledWith({
      tenantId: context.membership.tenant.id,
      applicationId: appId,
      baseVersion: 1,
      createdByMembershipId: context.membership.id,
    });
  });

  it('returns INVALID_BASE_VERSION for an invalid body', async () => {
    const response = await request(app.getHttpServer())
      .post(`/v1/apps/${appId}/drafts`)
      .set('Idempotency-Key', 'http-draft-version-invalid-1')
      .send({ baseVersion: 0 })
      .expect(400);

    expect((response.body as { error: { code: string } }).error.code).toBe(
      'INVALID_BASE_VERSION',
    );
    expect(createDraftVersion).not.toHaveBeenCalled();
  });

  it('does not persist a transient 5xx failure in idempotency', async () => {
    createDraftVersion.mockRejectedValueOnce(new Error('database unavailable'));

    await request(app.getHttpServer())
      .post(`/v1/apps/${appId}/drafts`)
      .set('Idempotency-Key', 'http-draft-version-transient-1')
      .send({ baseVersion: 1 })
      .expect(500);

    expect(idempotency.fail).not.toHaveBeenCalled();
  });
});
