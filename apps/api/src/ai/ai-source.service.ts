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
  HttpException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  AuditAction,
  AuditResult,
} from '../audit/constants/audit-policy.constants';
import { AuditService } from '../audit/audit.service';
import { AppShareRepository } from '../app-shares/app-share.repository';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import {
  IdempotencyService,
  replayIdempotencyClaim,
} from '../idempotency/idempotency.service';
import type { IdempotencyScope } from '../idempotency/idempotency.types';
import { AiIndexRepository } from './ai-index.repository';
import { AiSourceGrantRepository } from './ai-source-grant.repository';
import type { AiScope } from './ai.types';
import { AiUnavailableError } from './ai.types';
import type { AiGrantInput, AiSourceSelectionInput } from './ai-source.input';
import type {
  AiSourceGrant,
  AiSourceDetail,
  AiSourceListItem,
  AiFileListItem,
  AiSourceMutationResult,
} from './ai-source.types';
import { KnowledgeIndexService } from './knowledge-index.service';
import { StoredFileService } from '../storage/stored-file.service';

export interface AiSourceActor {
  readonly tenantId: string;
  readonly membershipId: string;
}

export interface AiUploadedFile {
  readonly originalname: string;
  readonly mimetype: string;
  readonly buffer: Buffer;
}

@Injectable()
export class AiSourceService {
  constructor(
    private readonly index: AiIndexRepository,
    private readonly sources: KnowledgeIndexService,
    private readonly grants: AiSourceGrantRepository,
    private readonly shares: AppShareRepository,
    private readonly authorization: AppAuthorizationService,
    private readonly idempotency: IdempotencyService,
    private readonly audit: AuditService,
    private readonly storedFiles: StoredFileService,
  ) {}

  async listFiles(
    actor: AiSourceActor,
    applicationId: string,
  ): Promise<AiFileListItem[]> {
    await this.authorization.requirePermission(
      {
        tenantId: actor.tenantId,
        applicationId,
        membershipId: actor.membershipId,
      },
      'ai.sources.manage',
    );
    const files = await this.storedFiles.listApplicationFiles(
      actor.tenantId,
      applicationId,
    );
    return files.map((file) => this.toAiFile(file));
  }

  async uploadFile(
    actor: AiSourceActor,
    applicationId: string,
    file: AiUploadedFile,
  ): Promise<AiFileListItem> {
    await this.authorization.requirePermission(
      {
        tenantId: actor.tenantId,
        applicationId,
        membershipId: actor.membershipId,
      },
      'ai.sources.manage',
    );
    const stored = await this.storedFiles.uploadPending({
      tenantId: actor.tenantId,
      applicationId,
      originalName: file.originalname,
      contentType: file.mimetype,
      body: file.buffer,
      createdByMembershipId: actor.membershipId,
    });
    return this.toAiFile(stored);
  }

  private toAiFile(file: {
    id: string;
    originalName: string;
    contentType: string;
    sizeBytes: number;
    checksumSha256: string;
    scanStatus: AiFileListItem['scanStatus'];
    createdAt: Date;
  }): AiFileListItem {
    return {
      id: file.id,
      originalName: file.originalName,
      contentType: file.contentType,
      sizeBytes: file.sizeBytes,
      checksumSha256: file.checksumSha256,
      scanStatus: file.scanStatus,
      createdAt: file.createdAt.toISOString(),
    };
  }

  async list(
    actor: AiSourceActor,
    applicationId: string,
  ): Promise<{ items: AiSourceListItem[] }> {
    const scope = {
      tenantId: actor.tenantId,
      applicationId,
      membershipId: actor.membershipId,
    };
    try {
      await this.authorization.requirePermission(scope, 'ai.sources.manage');
    } catch (error) {
      if (!(error instanceof ForbiddenException)) throw error;
      await this.authorization.requirePermission(scope, 'ai.ask');
      return {
        items: await this.index.listSources(
          actor.tenantId,
          applicationId,
          actor.membershipId,
        ),
      };
    }
    return {
      items: await this.index.listSources(actor.tenantId, applicationId),
    };
  }

  async detail(
    actor: AiSourceActor,
    applicationId: string,
    sourceId: string,
  ): Promise<AiSourceDetail> {
    const scope = {
      tenantId: actor.tenantId,
      applicationId,
      membershipId: actor.membershipId,
    };
    let source: AiSourceDetail | null;
    try {
      await this.authorization.requirePermission(scope, 'ai.sources.manage');
      source = await this.index.getSourceDetail(
        actor.tenantId,
        applicationId,
        sourceId,
      );
    } catch (error) {
      if (!(error instanceof ForbiddenException)) throw error;
      await this.authorization.requirePermission(scope, 'ai.ask');
      source = await this.index.getSourceDetail(
        actor.tenantId,
        applicationId,
        sourceId,
        actor.membershipId,
      );
    }
    if (!source) {
      throw new NotFoundException({
        error: {
          code: 'AI_SOURCE_NOT_FOUND',
          message: 'AI source was not found in this application.',
        },
      });
    }
    return source;
  }

  async select(
    actor: AiSourceActor,
    applicationId: string,
    input: AiSourceSelectionInput,
    idempotencyKey: string,
  ): Promise<AiSourceMutationResult> {
    await this.authorization.requirePermission(
      {
        tenantId: actor.tenantId,
        applicationId,
        membershipId: actor.membershipId,
      },
      'ai.sources.manage',
    );
    const applicationVersionId = await this.requirePublishedVersion(
      actor.tenantId,
      applicationId,
    );
    const scope = this.scope(actor, applicationId, applicationVersionId);
    const payload = { ...input, applicationVersionId };
    return this.runIdempotent(
      this.idempotencyScope(scope, 'ai.source.select', idempotencyKey),
      payload,
      async () => {
        const selected =
          input.kind === 'published_config'
            ? await this.sources.selectPublishedConfig(
                scope,
                input.readerRoleIds,
              )
            : await this.sources.selectCleanTextFile(
                scope,
                input.fileId,
                input.readerRoleIds,
              );
        return { ...selected, applicationVersionId };
      },
    );
  }

  async revokeSource(
    actor: AiSourceActor,
    applicationId: string,
    sourceId: string,
    idempotencyKey: string,
  ): Promise<{ sourceId: string; status: 'revoked' }> {
    await this.authorization.requirePermission(
      {
        tenantId: actor.tenantId,
        applicationId,
        membershipId: actor.membershipId,
      },
      'ai.sources.manage',
    );
    const scope: AiScope = {
      tenantId: actor.tenantId,
      applicationId,
      applicationVersionId: '',
      membershipId: actor.membershipId,
    };
    const payload = { sourceId };
    return this.runIdempotent(
      this.idempotencyScope(scope, 'ai.source.revoke', idempotencyKey),
      payload,
      async () => {
        await this.sources.revokeSource(scope, sourceId);
        return { sourceId, status: 'revoked' as const };
      },
    );
  }

  async createGrant(
    actor: AiSourceActor,
    sourceApplicationId: string,
    sourceId: string,
    input: AiGrantInput,
    idempotencyKey: string,
  ): Promise<AiSourceGrant> {
    await this.authorization.requirePermission(
      {
        tenantId: actor.tenantId,
        applicationId: sourceApplicationId,
        membershipId: actor.membershipId,
      },
      'ai.sources.manage',
    );
    const targetVersionId = await this.requirePublishedVersion(
      actor.tenantId,
      input.targetApplicationId,
    );
    const scope = this.scope(actor, sourceApplicationId, targetVersionId);
    const payload = {
      sourceId,
      targetApplicationId: input.targetApplicationId,
      shareId: input.shareId,
      targetVersionId,
    };
    return this.runIdempotent(
      this.idempotencyScope(scope, 'ai.source.grant', idempotencyKey),
      payload,
      async () =>
        this.grants.transaction(async (client) => {
          const share = await this.shares.findByIdForUpdate(
            client,
            actor.tenantId,
            input.shareId,
          );
          if (
            !share ||
            share.status !== 'active' ||
            share.sourceApplicationId !== sourceApplicationId ||
            share.targetApplicationId !== input.targetApplicationId ||
            share.resourceType !== 'materials' ||
            !share.allowedActions.includes('read')
          ) {
            throw new UnprocessableEntityException({
              error: {
                code: 'AI_SHARE_NOT_ELIGIBLE',
                message: 'The active materials share is not eligible for AI.',
              },
            });
          }

          const source = await client.query<{
            application_version_id: string;
            selected_by_membership_id: string;
            stored_file_id: string | null;
            status: string;
          }>(
            `SELECT s.application_version_id, s.selected_by_membership_id,
                    s.stored_file_id, s.status
             FROM knowledge_sources s
             WHERE s.tenant_id = $1 AND s.application_id = $2 AND s.id = $3
             FOR SHARE`,
            [actor.tenantId, sourceApplicationId, sourceId],
          );
          const sourceRow = source.rows[0];
          if (!sourceRow || sourceRow.status !== 'active') {
            throw new NotFoundException({
              error: {
                code: 'AI_SOURCE_NOT_FOUND',
                message: 'AI source not found.',
              },
            });
          }
          if (!sourceRow.stored_file_id) {
            throw new UnprocessableEntityException({
              error: {
                code: 'AI_SHARED_SOURCE_UNSUPPORTED',
                message: 'Only clean file sources can use a materials share.',
              },
            });
          }

          const eligible = await client.query(
            `SELECT 1
             FROM stored_files f
             JOIN business_records r
               ON r.tenant_id = f.tenant_id AND r.id = f.record_id
             JOIN application_versions source_version
               ON source_version.tenant_id = r.tenant_id
              AND source_version.application_id = r.application_id
              AND source_version.id = r.application_version_id
              JOIN ai_material_source_links link
                ON link.tenant_id = r.tenant_id
               AND link.application_id = r.application_id
               AND link.application_version_id = r.application_version_id
               AND link.source_id = $7
              JOIN app_share_record_ids sr
                ON sr.tenant_id = link.tenant_id
                AND sr.share_id = $4
                AND sr.source_application_id = $2
               AND sr.record_id = link.material_id
             JOIN tenant_memberships owner_tm
               ON owner_tm.tenant_id = $1 AND owner_tm.id = $5
             JOIN app_membership_roles owner_amr
               ON owner_amr.tenant_id = owner_tm.tenant_id
              AND owner_amr.membership_id = owner_tm.id
              AND owner_amr.application_id = $2
             JOIN application_role_permissions owner_permission
               ON owner_permission.tenant_id = owner_amr.tenant_id
              AND owner_permission.application_id = owner_amr.application_id
              AND owner_permission.role_id = owner_amr.role_id
             WHERE f.tenant_id = $1 AND f.id = $3
               AND f.scan_status = 'clean'
               AND r.application_id = $2
               AND r.application_version_id = $6
               AND r.requester_membership_id = $5
                AND source_version.status = 'published'
               AND owner_tm.status = 'active'
                AND owner_permission.permission = 'ai.sources.manage'
                AND EXISTS (
                  SELECT 1 FROM app_membership_roles mr
                  JOIN application_role_permissions permission
                    ON permission.tenant_id = mr.tenant_id
                   AND permission.application_id = mr.application_id
                   AND permission.role_id = mr.role_id
                  WHERE mr.tenant_id = $1 AND mr.application_id = $2
                    AND mr.membership_id = $5
                    AND permission.permission = 'erp.materials.materials.read'
                )
             LIMIT 1`,
            [
              actor.tenantId,
              sourceApplicationId,
              sourceRow.stored_file_id,
              input.shareId,
              sourceRow.selected_by_membership_id,
              sourceRow.application_version_id,
              sourceId,
            ],
          );
          if (!eligible.rows[0]) {
            throw new UnprocessableEntityException({
              error: {
                code: 'AI_SHARE_SOURCE_SCOPE_INVALID',
                message:
                  'The source is not a clean record in the shared scope.',
              },
            });
          }

          const targetRole = await client.query(
            `SELECT 1
             FROM application_roles role
             JOIN application_role_permissions permission
               ON permission.tenant_id = role.tenant_id
              AND permission.application_id = role.application_id
              AND permission.role_id = role.id
             WHERE role.tenant_id = $1 AND role.application_id = $2
               AND role.code = ANY($3::text[])
               AND permission.permission = 'ai.ask'
             LIMIT 1`,
            [actor.tenantId, input.targetApplicationId, share.targetRoles],
          );
          if (!targetRole.rows[0]) {
            throw new ForbiddenException({
              error: {
                code: 'AI_TARGET_ROLE_REQUIRED',
                message:
                  'A target app role with ai.ask permission is required.',
              },
            });
          }

          const grant = await this.grants.create(client, {
            tenantId: actor.tenantId,
            sourceApplicationId,
            sourceId,
            targetApplicationId: input.targetApplicationId,
            targetApplicationVersionId: targetVersionId,
            appShareId: input.shareId,
            membershipId: actor.membershipId,
          });
          await this.audit.record(
            {
              tenantId: actor.tenantId,
              actorMembershipId: actor.membershipId,
              action: AuditAction.AI_SOURCE_GRANT_CREATED,
              resourceType: 'knowledge_source_grant',
              resourceId: grant.id,
              result: AuditResult.SUCCESS,
              metadata: {
                sourceId,
                sourceAppId: sourceApplicationId,
                targetAppId: input.targetApplicationId,
                targetVersionId,
                shareId: input.shareId,
                revision: grant.revision,
              },
            },
            client,
          );
          return grant;
        }),
    );
  }

  async linkMaterial(
    actor: AiSourceActor,
    applicationId: string,
    sourceId: string,
    materialId: string,
    idempotencyKey: string,
  ): Promise<{ sourceId: string; materialId: string; status: 'linked' }> {
    await this.requireMaterialLinkPermission(actor, applicationId);
    const scope = this.scope(actor, applicationId, '');
    return this.runIdempotent(
      this.idempotencyScope(scope, 'ai.source.material.link', idempotencyKey),
      { sourceId, materialId },
      async () =>
        this.grants.transaction(async (client) => {
          const linkId = await this.grants.linkMaterial(client, {
            tenantId: actor.tenantId,
            applicationId,
            sourceId,
            materialId,
            membershipId: actor.membershipId,
          });
          if (!linkId) {
            throw new UnprocessableEntityException({
              error: {
                code: 'AI_MATERIAL_LINK_INVALID',
                message:
                  'Source and material must be readable in the same published app version.',
              },
            });
          }
          await this.audit.record(
            {
              tenantId: actor.tenantId,
              actorMembershipId: actor.membershipId,
              action: AuditAction.AI_MATERIAL_LINK_CREATED,
              resourceType: 'ai_material_source_link',
              resourceId: linkId,
              result: AuditResult.SUCCESS,
              metadata: { sourceId, materialId, applicationId },
            },
            client,
          );
          return { sourceId, materialId, status: 'linked' as const };
        }),
    );
  }

  async unlinkMaterial(
    actor: AiSourceActor,
    applicationId: string,
    sourceId: string,
    materialId: string,
    idempotencyKey: string,
  ): Promise<{ sourceId: string; materialId: string; status: 'unlinked' }> {
    await this.requireMaterialLinkPermission(actor, applicationId);
    const scope = this.scope(actor, applicationId, '');
    return this.runIdempotent(
      this.idempotencyScope(scope, 'ai.source.material.unlink', idempotencyKey),
      { sourceId, materialId },
      async () =>
        this.grants.transaction(async (client) => {
          await this.grants.unlinkMaterial(
            client,
            actor.tenantId,
            applicationId,
            sourceId,
            materialId,
            actor.membershipId,
          );
          await this.audit.record(
            {
              tenantId: actor.tenantId,
              actorMembershipId: actor.membershipId,
              action: AuditAction.AI_MATERIAL_LINK_REVOKED,
              resourceType: 'ai_material_source_link',
              resourceId: sourceId,
              result: AuditResult.SUCCESS,
              metadata: { sourceId, materialId, applicationId },
            },
            client,
          );
          return { sourceId, materialId, status: 'unlinked' as const };
        }),
    );
  }

  private async requireMaterialLinkPermission(
    actor: AiSourceActor,
    applicationId: string,
  ): Promise<void> {
    const scope = {
      tenantId: actor.tenantId,
      applicationId,
      membershipId: actor.membershipId,
    };
    await this.authorization.requirePermission(scope, 'ai.sources.manage');
    await this.authorization.requirePermission(
      scope,
      'erp.materials.materials.read',
    );
  }

  async revokeGrant(
    actor: AiSourceActor,
    sourceApplicationId: string,
    sourceId: string,
    grantId: string,
    idempotencyKey: string,
  ): Promise<AiSourceGrant> {
    await this.authorization.requirePermission(
      {
        tenantId: actor.tenantId,
        applicationId: sourceApplicationId,
        membershipId: actor.membershipId,
      },
      'ai.sources.manage',
    );
    const scope = this.scope(
      actor,
      sourceApplicationId,
      '00000000-0000-0000-0000-000000000000',
    );
    return this.runIdempotent(
      this.idempotencyScope(scope, 'ai.source.grant.revoke', idempotencyKey),
      { sourceId, grantId },
      async () =>
        this.grants.transaction(async (client) => {
          const grant = await this.grants.revoke(
            client,
            actor.tenantId,
            sourceApplicationId,
            sourceId,
            grantId,
          );
          await this.audit.record(
            {
              tenantId: actor.tenantId,
              actorMembershipId: actor.membershipId,
              action: AuditAction.AI_SOURCE_GRANT_REVOKED,
              resourceType: 'knowledge_source_grant',
              resourceId: grant.id,
              result: AuditResult.SUCCESS,
              metadata: {
                sourceId,
                sourceAppId: sourceApplicationId,
                targetAppId: grant.targetApplicationId,
                shareId: grant.appShareId,
                revision: grant.revision,
              },
            },
            client,
          );
          return grant;
        }),
    );
  }

  private async requirePublishedVersion(
    tenantId: string,
    applicationId: string,
  ): Promise<string> {
    const version = await this.index.publishedVersion(tenantId, applicationId);
    if (!version) {
      throw new NotFoundException({
        error: {
          code: 'PUBLISHED_VERSION_NOT_FOUND',
          message: 'The application has no published version.',
        },
      });
    }
    return version;
  }

  private scope(
    actor: AiSourceActor,
    applicationId: string,
    applicationVersionId: string,
  ): AiScope {
    return {
      tenantId: actor.tenantId,
      applicationId,
      applicationVersionId,
      membershipId: actor.membershipId,
    };
  }

  private idempotencyScope(
    scope: AiScope,
    action: string,
    idempotencyKey: string,
  ): IdempotencyScope {
    return {
      tenantId: scope.tenantId,
      applicationId: scope.applicationId,
      actorMembershipId: scope.membershipId,
      action,
      idempotencyKey,
    };
  }

  private async runIdempotent<T>(
    scope: IdempotencyScope,
    payload: unknown,
    operation: () => Promise<T>,
  ): Promise<T> {
    const claim = await this.idempotency.claim(scope, payload);
    if (claim.kind === 'replay') return replayIdempotencyClaim<T>(claim);
    try {
      const result = await operation();
      await this.idempotency.complete(scope, payload, 200, result);
      return result;
    } catch (error) {
      const normalized = normalizeAiSourceError(error);
      if (normalized instanceof HttpException && normalized.getStatus() < 500) {
        try {
          await this.idempotency.fail(
            scope,
            payload,
            normalized.getStatus(),
            normalized.getResponse(),
          );
        } catch {
          // Preserve the original API error if the idempotency store is down.
        }
      }
      throw normalized;
    }
  }
}

function normalizeAiSourceError(error: unknown): unknown {
  if (error instanceof AiUnavailableError) {
    return new UnprocessableEntityException({
      error: { code: error.code, message: 'The source is not available.' },
    });
  }
  if (error instanceof Error && error.message === 'AI_SOURCE_GRANT_NOT_FOUND') {
    return new NotFoundException({
      error: {
        code: 'AI_SOURCE_GRANT_NOT_FOUND',
        message: 'The AI source grant was not found.',
      },
    });
  }
  if (error instanceof Error && error.message === 'AI_SOURCE_GRANT_REVOKED') {
    return new ConflictException({
      error: {
        code: 'AI_SOURCE_GRANT_REVOKED',
        message: 'The AI source grant has already been revoked.',
      },
    });
  }
  return error;
}
