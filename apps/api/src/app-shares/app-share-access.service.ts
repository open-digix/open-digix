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
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AuditAction,
  AuditResult,
} from '../audit/constants/audit-policy.constants';
import { AuditService } from '../audit/audit.service';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import { MaterialsService } from '../materials/materials.service';
import { AppShareRepository } from './app-share.repository';
import type { AppShare, IncomingAppShare } from './app-share.types';

export interface SharedMaterialActor {
  readonly tenantId: string;
  readonly membershipId: string;
}

export interface SharedMaterialInput {
  readonly targetApplicationId: string;
  readonly shareId: string;
  readonly materialId: string;
}

function sharedResourceNotFound(): never {
  throw new NotFoundException({
    error: {
      code: 'SHARED_RESOURCE_NOT_FOUND',
      message: 'The shared resource was not found.',
    },
  });
}

function targetRoleRequired(): never {
  throw new ForbiddenException({
    error: {
      code: 'APP_SHARE_TARGET_ROLE_REQUIRED',
      message: 'The membership does not have a role allowed by this share.',
    },
  });
}

@Injectable()
export class AppShareAccessService {
  constructor(
    private readonly shares: AppShareRepository,
    private readonly authorization: AppAuthorizationService,
    private readonly materials: MaterialsService,
    private readonly audit: AuditService,
  ) {}

  async listIncoming(
    actor: SharedMaterialActor,
    targetApplicationId: string,
  ): Promise<IncomingAppShare[]> {
    await this.authorization.requireAppAccess({
      tenantId: actor.tenantId,
      applicationId: targetApplicationId,
      membershipId: actor.membershipId,
    });
    await this.authorization.requirePermission(
      {
        tenantId: actor.tenantId,
        applicationId: targetApplicationId,
        membershipId: actor.membershipId,
      },
      'erp.materials.materials.read',
    );
    return this.shares.listIncoming(
      actor.tenantId,
      targetApplicationId,
      actor.membershipId,
    );
  }

  async readMaterial(actor: SharedMaterialActor, input: SharedMaterialInput) {
    const share = await this.authorize(
      actor,
      input,
      'erp.materials.materials.read',
      'read',
    );
    const material = await this.materials.getShared({
      tenantId: actor.tenantId,
      targetApplicationId: input.targetApplicationId,
      sourceApplicationId: share.sourceApplicationId,
      shareId: share.id,
      materialId: input.materialId,
      actorMembershipId: actor.membershipId,
      shareRevision: share.revision,
    });
    await this.auditAccess(actor, input, share, 'read');
    return material;
  }

  async updateMaterialNote(
    actor: SharedMaterialActor,
    input: SharedMaterialInput & {
      readonly idempotencyKey: string;
      readonly note: string;
      readonly expectedVersion: number;
    },
  ) {
    const share = await this.authorize(
      actor,
      input,
      'erp.materials.materials.update_note',
      'write',
      'update_note',
    );
    const material = await this.materials.updateSharedNote({
      tenantId: actor.tenantId,
      targetApplicationId: input.targetApplicationId,
      sourceApplicationId: share.sourceApplicationId,
      shareId: share.id,
      actorMembershipId: actor.membershipId,
      materialId: input.materialId,
      shareRevision: share.revision,
      idempotencyKey: input.idempotencyKey,
      body: {
        note: input.note,
        expectedVersion: input.expectedVersion,
      },
    });
    await this.auditAccess(actor, input, share, 'update_note');
    return material;
  }

  private async authorize(
    actor: SharedMaterialActor,
    input: SharedMaterialInput,
    permission: string,
    allowedAction: 'read' | 'write',
    writeAction?: string,
  ): Promise<AppShare> {
    const share = await this.shares.findById(actor.tenantId, input.shareId);
    if (
      !share ||
      share.status !== 'active' ||
      share.targetApplicationId !== input.targetApplicationId ||
      share.resourceType !== 'materials' ||
      !share.recordScope.ids.includes(input.materialId) ||
      !share.allowedActions.includes(allowedAction) ||
      (writeAction !== undefined && !share.writeActions.includes(writeAction))
    ) {
      return sharedResourceNotFound();
    }

    const access = await this.authorization.requirePermission(
      {
        tenantId: actor.tenantId,
        applicationId: input.targetApplicationId,
        membershipId: actor.membershipId,
      },
      permission,
    );
    if (!share.targetRoles.some((role) => access.roleCodes.includes(role))) {
      return targetRoleRequired();
    }
    return share;
  }

  private auditAccess(
    actor: SharedMaterialActor,
    input: SharedMaterialInput,
    share: AppShare,
    action: 'read' | 'update_note',
  ): Promise<unknown> {
    return this.audit.record({
      tenantId: actor.tenantId,
      actorMembershipId: actor.membershipId,
      action: AuditAction.SHARE_ACCESSED,
      resourceType: 'shared_material',
      resourceId: input.materialId,
      result: AuditResult.SUCCESS,
      metadata: {
        sourceAppId: share.sourceApplicationId,
        targetAppId: share.targetApplicationId,
        resourceType: share.resourceType,
        action,
        revision: share.revision,
      },
    });
  }
}
