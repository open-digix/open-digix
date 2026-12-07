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
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  IdempotencyService,
  replayIdempotencyClaim,
} from '../idempotency/idempotency.service';
import type { IdempotencyScope } from '../idempotency/idempotency.types';
import { OptimisticVersionService } from '../versioning/optimistic-version.service';
import { MaterialsRepository } from './materials.repository';
import type {
  CreateMaterialBody,
  UpdateMaterialNoteBody,
} from './materials.input';
import type {
  MaterialListCursor,
  MaterialListResult,
  MaterialRecord,
} from './materials.types';

@Injectable()
export class MaterialsService {
  constructor(
    private readonly repository: MaterialsRepository,
    private readonly idempotency: IdempotencyService,
    private readonly optimisticVersion: OptimisticVersionService,
  ) {}

  async create(input: {
    tenantId: string;
    applicationId: string;
    actorMembershipId: string;
    idempotencyKey: string;
    body: CreateMaterialBody;
  }): Promise<MaterialRecord> {
    await this.requireFeature(input.tenantId, input.applicationId);

    const scope = this.scope(
      input,
      'erp.materials.materials.create',
      input.idempotencyKey,
    );
    const payload = { applicationId: input.applicationId, ...input.body };
    const claim = await this.idempotency.claim(scope, payload);
    if (claim.kind === 'replay') {
      return replayIdempotencyClaim<MaterialRecord>(claim);
    }

    try {
      const material = await this.repository.create({
        tenantId: input.tenantId,
        applicationId: input.applicationId,
        createdByMembershipId: input.actorMembershipId,
        ...input.body,
        note: input.body.note ?? null,
      });
      if (!material) {
        throw new ConflictException({
          error: {
            code: 'APP_VERSION_NOT_PUBLISHED',
            message: 'A published application version is required.',
          },
        });
      }

      await this.idempotency.complete(scope, payload, 201, material);
      return material;
    } catch (error) {
      const normalizedError = normalizeMaterialError(error);
      await this.completeFailure(scope, payload, normalizedError);
      throw normalizedError;
    }
  }

  list(input: {
    tenantId: string;
    applicationId: string;
    limit: number;
    cursor?: MaterialListCursor;
  }): Promise<MaterialListResult> {
    return this.requireFeature(input.tenantId, input.applicationId).then(() =>
      this.repository.list(
        input.tenantId,
        input.applicationId,
        input.limit,
        input.cursor,
      ),
    );
  }

  async get(input: {
    tenantId: string;
    applicationId: string;
    materialId: string;
  }): Promise<MaterialRecord> {
    await this.requireFeature(input.tenantId, input.applicationId);

    const material = await this.repository.findById(
      input.tenantId,
      input.applicationId,
      input.materialId,
    );
    if (!material) {
      throw new NotFoundException({
        error: {
          code: 'MATERIAL_NOT_FOUND',
          message: 'The material was not found in the selected application.',
        },
      });
    }
    return material;
  }

  async getShared(input: {
    tenantId: string;
    targetApplicationId: string;
    sourceApplicationId: string;
    shareId: string;
    materialId: string;
    actorMembershipId: string;
    shareRevision: number;
  }): Promise<MaterialRecord> {
    await this.requireFeature(input.tenantId, input.sourceApplicationId);

    const material = await this.repository.findBySharedId(input);
    if (!material) {
      throw new NotFoundException({
        error: {
          code: 'MATERIAL_NOT_FOUND',
          message: 'The shared material was not found.',
        },
      });
    }
    return material;
  }

  async updateNote(input: {
    tenantId: string;
    applicationId: string;
    actorMembershipId: string;
    materialId: string;
    idempotencyKey: string;
    body: UpdateMaterialNoteBody;
  }): Promise<MaterialRecord> {
    await this.requireFeature(input.tenantId, input.applicationId);

    const scope = this.scope(
      input,
      'erp.materials.materials.update_note',
      input.idempotencyKey,
    );
    const payload = {
      applicationId: input.applicationId,
      materialId: input.materialId,
      ...input.body,
    };
    const claim = await this.idempotency.claim(scope, payload);
    if (claim.kind === 'replay') {
      return replayIdempotencyClaim<MaterialRecord>(claim);
    }

    try {
      const material = await this.optimisticVersion.update({
        expectedVersion: input.body.expectedVersion,
        updateIfVersionMatches: (expectedVersion) =>
          this.repository.updateNoteIfVersionMatches({
            tenantId: input.tenantId,
            applicationId: input.applicationId,
            materialId: input.materialId,
            note: input.body.note,
            expectedVersion,
          }),
        getCurrentVersion: () =>
          this.repository.currentVersion(
            input.tenantId,
            input.applicationId,
            input.materialId,
          ),
      });
      await this.idempotency.complete(scope, payload, 200, material);
      return material;
    } catch (error) {
      const normalizedError = normalizeMaterialError(error);
      await this.completeFailure(scope, payload, normalizedError);
      throw normalizedError;
    }
  }

  /**
   * Soft-delete a material (Phase 2, second approver required upstream).
   * Idempotency + optimistic locking, same pattern as updateNote.
   */
  async softDelete(input: {
    tenantId: string;
    applicationId: string;
    actorMembershipId: string;
    materialId: string;
    idempotencyKey: string;
    expectedVersion: number;
    reason: string;
  }): Promise<MaterialRecord> {
    await this.requireFeature(input.tenantId, input.applicationId);

    const scope = this.scope(
      input,
      'erp.materials.materials.delete',
      input.idempotencyKey,
    );
    const payload = {
      applicationId: input.applicationId,
      materialId: input.materialId,
      expectedVersion: input.expectedVersion,
      reason: input.reason,
    };
    const claim = await this.idempotency.claim(scope, payload);
    if (claim.kind === 'replay') {
      return replayIdempotencyClaim<MaterialRecord>(claim);
    }

    try {
      const material = await this.optimisticVersion.update({
        expectedVersion: input.expectedVersion,
        updateIfVersionMatches: (expectedVersion) =>
          this.repository.softDeleteIfVersionMatches({
            tenantId: input.tenantId,
            applicationId: input.applicationId,
            materialId: input.materialId,
            expectedVersion,
            deletedByMembershipId: input.actorMembershipId,
          }),
        getCurrentVersion: () =>
          this.repository.currentVersion(
            input.tenantId,
            input.applicationId,
            input.materialId,
          ),
      });
      await this.idempotency.complete(scope, payload, 200, material);
      return material;
    } catch (error) {
      const normalizedError = normalizeMaterialError(error);
      await this.completeFailure(scope, payload, normalizedError);
      throw normalizedError;
    }
  }

  /** Restore a soft-deleted material (Decision 6, within 30 days). */
  async restore(input: {
    tenantId: string;
    applicationId: string;
    actorMembershipId: string;
    materialId: string;
    idempotencyKey: string;
  }): Promise<MaterialRecord> {
    await this.requireFeature(input.tenantId, input.applicationId);

    const scope = this.scope(
      input,
      'erp.materials.materials.restore',
      input.idempotencyKey,
    );
    const payload = {
      applicationId: input.applicationId,
      materialId: input.materialId,
    };
    const claim = await this.idempotency.claim(scope, payload);
    if (claim.kind === 'replay') {
      return replayIdempotencyClaim<MaterialRecord>(claim);
    }

    try {
      const material = await this.repository.restoreIfVersionMatches({
        tenantId: input.tenantId,
        applicationId: input.applicationId,
        materialId: input.materialId,
      });
      if (!material) {
        throw new NotFoundException({
          error: {
            code: 'MATERIAL_NOT_FOUND',
            message: 'The material was not found or is not deleted.',
          },
        });
      }
      await this.idempotency.complete(scope, payload, 200, material);
      return material;
    } catch (error) {
      const normalizedError = normalizeMaterialError(error);
      await this.completeFailure(scope, payload, normalizedError);
      throw normalizedError;
    }
  }

  async updateSharedNote(input: {
    tenantId: string;
    targetApplicationId: string;
    sourceApplicationId: string;
    shareId: string;
    actorMembershipId: string;
    materialId: string;
    idempotencyKey: string;
    shareRevision: number;
    body: UpdateMaterialNoteBody;
  }): Promise<MaterialRecord> {
    await this.requireFeature(input.tenantId, input.sourceApplicationId);

    const scope = this.scope(
      {
        tenantId: input.tenantId,
        applicationId: input.sourceApplicationId,
        actorMembershipId: input.actorMembershipId,
      },
      'erp.materials.materials.update_note',
      input.idempotencyKey,
    );
    const payload = {
      targetApplicationId: input.targetApplicationId,
      sourceApplicationId: input.sourceApplicationId,
      shareId: input.shareId,
      materialId: input.materialId,
      ...input.body,
    };
    const claim = await this.idempotency.claim(scope, payload);
    if (claim.kind === 'replay') {
      return replayIdempotencyClaim<MaterialRecord>(claim);
    }

    try {
      const material = await this.optimisticVersion.update({
        expectedVersion: input.body.expectedVersion,
        updateIfVersionMatches: (expectedVersion) =>
          this.repository.updateSharedNoteIfVersionMatches({
            tenantId: input.tenantId,
            targetApplicationId: input.targetApplicationId,
            sourceApplicationId: input.sourceApplicationId,
            shareId: input.shareId,
            materialId: input.materialId,
            note: input.body.note,
            expectedVersion,
            actorMembershipId: input.actorMembershipId,
            shareRevision: input.shareRevision,
          }),
        getCurrentVersion: () =>
          this.repository.currentSharedVersion({
            tenantId: input.tenantId,
            targetApplicationId: input.targetApplicationId,
            sourceApplicationId: input.sourceApplicationId,
            shareId: input.shareId,
            materialId: input.materialId,
            actorMembershipId: input.actorMembershipId,
            shareRevision: input.shareRevision,
          }),
      });
      await this.idempotency.complete(scope, payload, 200, material);
      return material;
    } catch (error) {
      const normalizedError = normalizeMaterialError(error);
      await this.completeFailure(scope, payload, normalizedError);
      throw normalizedError;
    }
  }

  private scope(
    input: {
      tenantId: string;
      applicationId: string;
      actorMembershipId: string;
    },
    action: string,
    idempotencyKey: string,
  ): IdempotencyScope {
    return {
      tenantId: input.tenantId,
      applicationId: input.applicationId,
      actorMembershipId: input.actorMembershipId,
      action,
      idempotencyKey,
    };
  }

  private async requireFeature(
    tenantId: string,
    applicationId: string,
  ): Promise<void> {
    const status = await this.repository.getPublishedFeatureStatus(
      tenantId,
      applicationId,
      'erp.materials',
    );

    if (status === 'missing') {
      throw new ConflictException({
        error: {
          code: 'APP_VERSION_NOT_PUBLISHED',
          message: 'A published application version is required.',
        },
      });
    }

    if (status === 'disabled') {
      throw new ConflictException({
        error: {
          code: 'FEATURE_NOT_ENABLED',
          message:
            'The erp.materials feature is not enabled in the published application version.',
        },
      });
    }
  }

  private async completeFailure(
    scope: IdempotencyScope,
    payload: unknown,
    error: unknown,
  ): Promise<void> {
    const exception = error as {
      getStatus?: () => number;
      getResponse?: () => unknown;
    };
    const status = exception.getStatus?.() ?? 500;
    const response = exception.getResponse?.() ?? {
      error: { code: 'INTERNAL_ERROR', message: 'Request failed.' },
    };
    await this.idempotency.fail(scope, payload, status, response);
  }
}

function normalizeMaterialError(error: unknown): unknown {
  const databaseError = error as { code?: string; constraint?: string };
  if (
    databaseError.code === '23505' &&
    databaseError.constraint === 'materials_tenant_app_sku_unique'
  ) {
    return new ConflictException({
      error: {
        code: 'MATERIAL_SKU_TAKEN',
        message: 'The SKU is already used in the selected application.',
      },
    });
  }
  return error;
}
