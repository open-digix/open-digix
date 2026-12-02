import {
  ConflictException,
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
    this.requireApproval(actor);
    this.assertDifferentApplications(
      input.sourceApplicationId,
      input.targetApplicationId,
    );
    await this.authorizeSource(actor, input.sourceApplicationId);
    await this.ensureTargetApplication(
      actor.tenantId,
      input.targetApplicationId,
    );

    return this.repository.transaction(async (client) => {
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
  }

  async list(actor: AppShareActor, applicationId: string): Promise<AppShare[]> {
    await this.authorizeSource(actor, applicationId);
    await this.ensureTargetApplication(actor.tenantId, applicationId);
    return this.repository.list(actor.tenantId, applicationId);
  }

  async update(
    actor: AppShareActor,
    shareId: string,
    input: AppShareUpdateInput,
  ): Promise<AppShare> {
    this.requireApproval(actor);
    const current = await this.requireShare(actor.tenantId, shareId);
    await this.authorizeSource(actor, current.sourceApplicationId);
    return this.repository.transaction(async (client) => {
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
  }

  async revoke(
    actor: AppShareActor,
    shareId: string,
    expectedRevision: number,
  ): Promise<AppShare> {
    this.requireApproval(actor);
    const current = await this.requireShare(actor.tenantId, shareId);
    await this.authorizeSource(actor, current.sourceApplicationId);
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
  ): Promise<void> {
    await this.authorization.requirePermission(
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

  private requireApproval(actor: AppShareActor): void {
    if (
      !actor.tenantRoles.includes('publisher') &&
      !actor.tenantRoles.includes('tenant_admin')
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
