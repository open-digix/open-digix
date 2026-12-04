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
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  AuditAction,
  AuditResult,
} from '../audit/constants/audit-policy.constants';
import { AuditService } from '../audit/audit.service';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import type { AppAuthorizationResult } from '../identity/app-authorization.types';
import { AppShareRepository } from './app-share.repository';
import type {
  AppShare,
  AppShareMutationInput,
  AppShareUpdateInput,
} from './app-share.types';

export interface AppShareActor {
  readonly tenantId: string;
  readonly membershipId: string;
  readonly tenantRoles: readonly string[];
}

function approvalRequired(): never {
  throw new ForbiddenException({
    error: {
      code: 'SHARE_APPROVAL_REQUIRED',
      message: 'A publisher or tenant administrator approval is required.',
    },
  });
}

function targetNotFound(): never {
  throw new NotFoundException({
    error: {
      code: 'APP_SHARE_TARGET_NOT_FOUND',
      message: 'Target application not found.',
    },
  });
}

@Injectable()
export class AppShareService {
  constructor(
    private readonly repository: AppShareRepository,
    private readonly authorization: AppAuthorizationService,
    private readonly audit: AuditService,
  ) {}

  async create(
    actor: AppShareActor,
    input: AppShareMutationInput,
  ): Promise<AppShare> {
    this.assertDifferentApplications(
      input.sourceApplicationId,
      input.targetApplicationId,
    );
    const sourceAccess = await this.authorizeSource(
      actor,
      input.sourceApplicationId,
    );
    this.requireApproval(actor, sourceAccess);
    await this.ensureTargetApplication(
      actor.tenantId,
      input.targetApplicationId,
    );

    try {
      return await this.repository.transaction(async (client) => {
        const share = await this.repository.create(
          client,
          actor.tenantId,
          actor.membershipId,
          input,
        );
        await this.audit.record(
          {
            tenantId: actor.tenantId,
            actorMembershipId: actor.membershipId,
            action: AuditAction.SHARE_CREATED,
            resourceType: 'app_share',
            resourceId: share.id,
            result: AuditResult.SUCCESS,
            metadata: {
              sourceAppId: share.sourceApplicationId,
              targetAppId: share.targetApplicationId,
              resourceType: share.resourceType,
              revision: share.revision,
            },
          },
          client,
        );
        return share;
      });
    } catch (error) {
      throw normalizeAppShareError(error);
    }
  }

  async list(actor: AppShareActor, applicationId: string): Promise<AppShare[]> {
    await this.authorizeSource(actor, applicationId);
    return this.repository.list(actor.tenantId, applicationId);
  }

  async update(
    actor: AppShareActor,
    shareId: string,
    input: AppShareUpdateInput,
  ): Promise<AppShare> {
    const current = await this.requireShare(actor.tenantId, shareId);
    const sourceAccess = await this.authorizeSource(
      actor,
      current.sourceApplicationId,
    );
    this.requireApproval(actor, sourceAccess);
    try {
      return await this.repository.transaction(async (client) => {
        const share = await this.repository.update(
          client,
          actor.tenantId,
          shareId,
          input,
        );
        await this.audit.record(
          {
            tenantId: actor.tenantId,
            actorMembershipId: actor.membershipId,
            action: AuditAction.SHARE_UPDATED,
            resourceType: 'app_share',
            resourceId: share.id,
            result: AuditResult.SUCCESS,
            metadata: {
              sourceAppId: share.sourceApplicationId,
              targetAppId: share.targetApplicationId,
              resourceType: share.resourceType,
              revision: share.revision,
            },
          },
          client,
        );
        return share;
      });
    } catch (error) {
      throw normalizeAppShareError(error);
    }
  }

  async revoke(
    actor: AppShareActor,
    shareId: string,
    expectedRevision: number,
  ): Promise<AppShare> {
    const current = await this.requireShare(actor.tenantId, shareId);
    const sourceAccess = await this.authorizeSource(
      actor,
      current.sourceApplicationId,
    );
    this.requireApproval(actor, sourceAccess);
    return this.repository.transaction(async (client) => {
      const share = await this.repository.revoke(
        client,
        actor.tenantId,
        shareId,
        expectedRevision,
      );
      await this.audit.record(
        {
          tenantId: actor.tenantId,
          actorMembershipId: actor.membershipId,
          action: AuditAction.SHARE_REVOKED,
          resourceType: 'app_share',
          resourceId: share.id,
          result: AuditResult.SUCCESS,
          metadata: {
            sourceAppId: share.sourceApplicationId,
            targetAppId: share.targetApplicationId,
            resourceType: share.resourceType,
            revision: share.revision,
          },
        },
        client,
      );
      return share;
    });
  }

  private async authorizeSource(
    actor: AppShareActor,
    applicationId: string,
  ): Promise<AppAuthorizationResult> {
    return this.authorization.requirePermission(
      {
        tenantId: actor.tenantId,
        applicationId,
        membershipId: actor.membershipId,
      },
      'share.manage',
    );
  }

  private async ensureTargetApplication(
    tenantId: string,
    applicationId: string,
  ): Promise<void> {
    const target = await this.authorization.requireApplication(
      tenantId,
      applicationId,
    );
    if (!target) targetNotFound();
  }

  private async requireShare(
    tenantId: string,
    shareId: string,
  ): Promise<AppShare> {
    const share = await this.repository.findById(tenantId, shareId);
    if (!share) {
      throw new NotFoundException({
        error: { code: 'APP_SHARE_NOT_FOUND', message: 'App share not found.' },
      });
    }
    return share;
  }

  private requireApproval(
    actor: AppShareActor,
    sourceAccess: AppAuthorizationResult,
  ): void {
    if (
      !actor.tenantRoles.includes('tenant_admin') &&
      !sourceAccess.roleCodes.includes('publisher')
    ) {
      approvalRequired();
    }
  }

  private assertDifferentApplications(source: string, target: string): void {
    if (source === target) {
      throw new ConflictException({
        error: {
          code: 'APP_SHARE_SAME_APPLICATION',
          message: 'Source and target applications must differ.',
        },
      });
    }
  }
}

function normalizeAppShareError(error: unknown): unknown {
  const databaseError = error as { code?: string; constraint?: string };
  if (
    databaseError.code === '23503' &&
    databaseError.constraint === 'app_share_record_ids_record_fk'
  ) {
    return new UnprocessableEntityException({
      error: {
        code: 'APP_SHARE_RECORD_SCOPE_INVALID',
        message: 'One or more records do not belong to the source application.',
      },
    });
  }
  return error;
}
