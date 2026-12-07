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

import { ConflictException } from '@nestjs/common';
import type { IdempotencyService } from '../idempotency/idempotency.service';
import { MaterialsRepository } from './materials.repository';
import { MaterialsService } from './materials.service';
import type { MaterialRecord } from './materials.types';

const material: MaterialRecord = {
  id: '11111111-1111-4111-8111-111111111111',
  tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  applicationId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  applicationVersionId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  sku: 'MAT-001',
  name: 'Laptop',
  unit: 'piece',
  note: null,
  createdByMembershipId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  lockVersion: 1,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe('MaterialsService', () => {
  let service: MaterialsService;
  let repository: {
    getPublishedFeatureStatus: jest.Mock;
    create: jest.Mock;
    list: jest.Mock;
    findById: jest.Mock;
    updateNoteIfVersionMatches: jest.Mock;
    currentVersion: jest.Mock;
  };
  let idempotency: { claim: jest.Mock; complete: jest.Mock; fail: jest.Mock };
  let optimisticVersion: { update: jest.Mock };

  beforeEach(() => {
    repository = {
      getPublishedFeatureStatus: jest.fn().mockResolvedValue('enabled'),
      create: jest.fn().mockResolvedValue(material),
      list: jest.fn(),
      findById: jest.fn().mockResolvedValue(material),
      updateNoteIfVersionMatches: jest.fn().mockResolvedValue(material),
      currentVersion: jest.fn().mockResolvedValue(1),
    };
    idempotency = {
      claim: jest
        .fn()
        .mockResolvedValue({ kind: 'claimed', requestHash: 'hash' }),
      complete: jest.fn().mockResolvedValue(undefined),
      fail: jest.fn().mockResolvedValue(undefined),
    };
    optimisticVersion = { update: jest.fn().mockResolvedValue(material) };
    service = new MaterialsService(
      repository as unknown as MaterialsRepository,
      idempotency as unknown as IdempotencyService,
      optimisticVersion,
    );
  });

  it('creates a material with an app-scoped idempotency key', async () => {
    await expect(
      service.create({
        tenantId: material.tenantId,
        applicationId: material.applicationId,
        actorMembershipId: material.createdByMembershipId,
        idempotencyKey: 'create-1',
        body: { sku: material.sku, name: material.name, unit: material.unit },
      }),
    ).resolves.toBe(material);

    expect(idempotency.claim).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: material.tenantId,
        applicationId: material.applicationId,
        idempotencyKey: 'create-1',
      }),
      expect.any(Object),
    );
  });

  it('returns a Vietnamese SKU conflict and finalizes the failed idempotency claim', async () => {
    repository.create.mockRejectedValueOnce(
      Object.assign(
        new Error('duplicate key value violates unique constraint'),
        {
          code: '23505',
          constraint: 'materials_tenant_app_sku_unique',
        },
      ),
    );
    await expect(
      service.create({
        tenantId: material.tenantId,
        applicationId: material.applicationId,
        actorMembershipId: material.createdByMembershipId,
        idempotencyKey: 'duplicate-sku',
        body: { sku: material.sku, name: material.name, unit: material.unit },
      }),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        error: {
          code: 'MATERIAL_SKU_TAKEN',
          message: 'Mã SKU đã tồn tại trong ứng dụng này.',
        },
      },
    });
    expect(idempotency.complete).not.toHaveBeenCalled();
    expect(idempotency.fail).toHaveBeenCalledWith(
      expect.objectContaining({ applicationId: material.applicationId }),
      expect.any(Object),
      409,
      {
        error: {
          code: 'MATERIAL_SKU_TAKEN',
          message: 'Mã SKU đã tồn tại trong ứng dụng này.',
        },
      },
    );
  });

  it('allows the same SKU in another application scope', async () => {
    const otherApplicationId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    repository.create.mockResolvedValueOnce(material).mockResolvedValueOnce({
      ...material,
      applicationId: otherApplicationId,
    });
    const input = {
      tenantId: material.tenantId,
      actorMembershipId: material.createdByMembershipId,
      body: { sku: material.sku, name: material.name, unit: material.unit },
    };
    await expect(
      service.create({
        ...input,
        applicationId: material.applicationId,
        idempotencyKey: 'same-sku',
      }),
    ).resolves.toMatchObject({ applicationId: material.applicationId });
    await expect(
      service.create({
        ...input,
        applicationId: otherApplicationId,
        idempotencyKey: 'same-sku',
      }),
    ).resolves.toMatchObject({ applicationId: otherApplicationId });
    expect(idempotency.claim).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ applicationId: material.applicationId }),
      expect.any(Object),
    );
    expect(idempotency.claim).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ applicationId: otherApplicationId }),
      expect.any(Object),
    );
    expect(repository.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        applicationId: material.applicationId,
        sku: material.sku,
      }),
    );
    expect(repository.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        applicationId: otherApplicationId,
        sku: material.sku,
      }),
    );
  });

  it('replays an existing idempotent response without inserting again', async () => {
    idempotency.claim.mockResolvedValueOnce({
      kind: 'replay',
      responseStatus: 201,
      responseBody: material,
      status: 'completed',
    });

    await expect(
      service.create({
        tenantId: material.tenantId,
        applicationId: material.applicationId,
        actorMembershipId: material.createdByMembershipId,
        idempotencyKey: 'create-1',
        body: { sku: material.sku, name: material.name, unit: material.unit },
      }),
    ).resolves.toBe(material);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('replays a failed idempotent response as the original HTTP error', async () => {
    idempotency.claim.mockResolvedValueOnce({
      kind: 'replay',
      responseStatus: 409,
      responseBody: {
        error: { code: 'MATERIAL_SKU_TAKEN', message: 'duplicate' },
      },
      status: 'failed',
    });

    await expect(
      service.create({
        tenantId: material.tenantId,
        applicationId: material.applicationId,
        actorMembershipId: material.createdByMembershipId,
        idempotencyKey: 'create-1',
        body: { sku: material.sku, name: material.name, unit: material.unit },
      }),
    ).rejects.toMatchObject({
      status: 409,
      response: { error: { code: 'MATERIAL_SKU_TAKEN' } },
    });
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('returns a conflict when no published app version is available', async () => {
    repository.getPublishedFeatureStatus.mockResolvedValueOnce('missing');
    repository.create.mockResolvedValueOnce(null);

    await expect(
      service.create({
        tenantId: material.tenantId,
        applicationId: material.applicationId,
        actorMembershipId: material.createdByMembershipId,
        idempotencyKey: 'create-1',
        body: { sku: material.sku, name: material.name, unit: material.unit },
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(idempotency.claim).not.toHaveBeenCalled();
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('rejects a material request when the published app disables the feature', async () => {
    repository.getPublishedFeatureStatus.mockResolvedValueOnce('disabled');

    await expect(
      service.list({
        tenantId: material.tenantId,
        applicationId: material.applicationId,
        limit: 20,
      }),
    ).rejects.toMatchObject({
      response: {
        error: { code: 'FEATURE_NOT_ENABLED' },
      },
    });
    expect(repository.list).not.toHaveBeenCalled();
  });
});
