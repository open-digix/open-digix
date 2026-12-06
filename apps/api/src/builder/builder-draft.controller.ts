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
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { IdempotencyService } from '../idempotency/idempotency.service';
import type { TenantContext } from '../identity/identity.types';
import { RequireAppPermission } from '../identity/app-permission.decorator';
import { CurrentTenantContext } from '../identity/tenant-context.decorator';
import { BuilderDraftService } from './builder-draft.service';
import type {
  BuilderApplicationDefinitionV1,
  BuilderOpenIssue,
  BuilderSourceMapping,
  BuilderValidationResult,
} from './builder.types';
import {
  parseApplicationId,
  parseDraftVersion,
  parseNormalizeDraftBody,
} from './normalize-draft.input';
import { parsePatchDraftBody } from './patch-draft.input';
import { parsePreviewDraftBody } from './preview-draft.input';
import { parsePublishDraftBody } from './publish-draft.input';
import { parseValidateDraftBody } from './validate-draft.input';

export interface NormalizedDraftResponse {
  readonly revisionId: string;
  readonly revisionNo: number;
  readonly lockVersion: number;
  readonly snapshotChecksum: string;
  readonly definition: BuilderApplicationDefinitionV1;
  readonly sourceMappings: readonly BuilderSourceMapping[];
  readonly openIssues: readonly BuilderOpenIssue[];
  readonly createdAt: string;
}

export interface DraftDetailsResponse {
  readonly appId: string;
  readonly version: number;
  readonly status: string;
  readonly lockVersion: number;
  readonly revisionId: string | null;
  readonly revisionNo: number | null;
  readonly snapshotChecksum: string;
  readonly definition: BuilderApplicationDefinitionV1 | Record<string, unknown>;
  readonly sourceMappings: readonly BuilderSourceMapping[];
  readonly openIssues: readonly BuilderOpenIssue[];
  readonly createdAt: string | null;
  readonly schemaVersion: string;
  readonly pinnedCatalogVersion: string | null;
}

export interface PatchedDraftResponse {
  readonly revisionId: string;
  readonly revisionNo: number;
  readonly lockVersion: number;
  readonly snapshotChecksum: string;
  readonly createdAt: string;
  readonly issues: readonly {
    readonly code: string;
    readonly path: string;
    readonly message: string;
  }[];
}

export type PreviewDraftResponse = Awaited<
  ReturnType<BuilderDraftService['previewDraft']>
>;

export interface PublishDraftResponse {
  readonly appId: string;
  readonly version: number;
  readonly publishedAt: string;
  readonly checksum: string;
  readonly lockVersion: number;
}

@Controller('v1/apps')
export class BuilderDraftController {
  constructor(
    private readonly draftService: BuilderDraftService,
    private readonly idempotency: IdempotencyService,
  ) {}

  @Get(':appId/drafts/:version')
  @RequireAppPermission('app.draft.read')
  async get(
    @Param('appId') appId: string,
    @Param('version') versionParam: string,
    @CurrentTenantContext() context: TenantContext,
  ): Promise<DraftDetailsResponse> {
    const applicationId = parseApplicationId(appId);
    const version = parseDraftVersion(versionParam);

    const draft = await this.draftService.getDraft(
      context.membership.tenant.id,
      applicationId,
      version,
    );

    return {
      appId: draft.applicationId,
      version: draft.version,
      status: draft.versionStatus,
      lockVersion: draft.lockVersion,
      revisionId: draft.revisionId,
      revisionNo: draft.revisionNo,
      snapshotChecksum: draft.snapshotChecksum,
      definition: draft.definition,
      sourceMappings: draft.sourceMappings,
      openIssues: draft.openIssues,
      createdAt: draft.createdAt ? draft.createdAt.toISOString() : null,
      schemaVersion: draft.schemaVersion,
      pinnedCatalogVersion: draft.pinnedCatalogVersion,
    };
  }

  @Post(':appId/drafts/:version/normalize')
  @HttpCode(HttpStatus.OK)
  @RequireAppPermission('app.draft.write')
  async normalize(
    @Param('appId') appId: string,
    @Param('version') versionParam: string,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
    @Headers('Idempotency-Key') idempotencyKeyHeader?: string,
  ): Promise<NormalizedDraftResponse> {
    const applicationId = parseApplicationId(appId);
    const version = parseDraftVersion(versionParam);
    const input = parseNormalizeDraftBody(body);
    const tenantId = context.membership.tenant.id;
    const existingDraft = await this.draftService.getDraft(
      tenantId,
      applicationId,
      version,
    );
    const idempotencyKey = parseIdempotencyKey(idempotencyKeyHeader);

    if (existingDraft.schemaVersion === '2.5' && !idempotencyKey) {
      throw new BadRequestException({
        error: {
          code: 'MISSING_IDEMPOTENCY_KEY',
          message: 'Idempotency-Key is required for v2.5 draft updates.',
        },
      });
    }

    const payload = {
      sourceRevisionId: input.sourceRevisionId ?? null,
    };
    const scope = idempotencyKey
      ? {
          tenantId,
          applicationId,
          actorMembershipId: context.membership.id,
          action: 'app.draft.normalize',
          idempotencyKey,
        }
      : undefined;

    if (scope) {
      const claim = await this.idempotency.claim(scope, payload);
      if (claim.kind === 'replay') {
        if (claim.responseStatus >= 400) {
          throw new HttpException(
            claim.responseBody as string | Record<string, unknown>,
            claim.responseStatus,
          );
        }
        return claim.responseBody as NormalizedDraftResponse;
      }

      try {
        const result = await this.draftService.normalizeDraft({
          tenantId,
          tenantSlug: context.membership.tenant.slug,
          applicationId,
          version,
          createdByMembershipId: context.membership.id,
          sourceRevisionId: input.sourceRevisionId,
        });
        const response = toNormalizedDraftResponse(result);
        await this.idempotency.complete(
          scope,
          payload,
          HttpStatus.OK,
          response,
        );
        return response;
      } catch (error) {
        const response = toHttpErrorResponse(error);
        await this.idempotency.fail(
          scope,
          payload,
          response.status,
          response.body,
        );
        throw error;
      }
    }

    const result = await this.draftService.normalizeDraft({
      tenantId,
      tenantSlug: context.membership.tenant.slug,
      applicationId,
      version,
      createdByMembershipId: context.membership.id,
      sourceRevisionId: input.sourceRevisionId,
    });

    return toNormalizedDraftResponse(result);
  }

  @Patch(':appId/drafts/:version')
  @RequireAppPermission('app.draft.write')
  async patch(
    @Param('appId') appId: string,
    @Param('version') versionParam: string,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
    @Headers('Idempotency-Key') idempotencyKeyHeader?: string,
  ): Promise<PatchedDraftResponse> {
    const applicationId = parseApplicationId(appId);
    const version = parseDraftVersion(versionParam);
    const input = parsePatchDraftBody(body);
    const tenantId = context.membership.tenant.id;
    const existingDraft = await this.draftService.getDraft(
      tenantId,
      applicationId,
      version,
    );
    const idempotencyKey = parseIdempotencyKey(idempotencyKeyHeader);

    if (existingDraft.schemaVersion === '2.5' && !idempotencyKey) {
      throw new BadRequestException({
        error: {
          code: 'MISSING_IDEMPOTENCY_KEY',
          message: 'Idempotency-Key is required for v2.5 draft updates.',
        },
      });
    }

    const payload = {
      lockVersion: input.lockVersion,
      definition: input.definition,
      designMetadata: input.designMetadata ?? null,
    };
    const scope = idempotencyKey
      ? {
          tenantId,
          applicationId,
          actorMembershipId: context.membership.id,
          action: 'app.draft.write',
          idempotencyKey,
        }
      : undefined;

    if (scope) {
      const claim = await this.idempotency.claim(scope, payload);
      if (claim.kind === 'replay') {
        if (claim.responseStatus >= 400) {
          throw new HttpException(
            claim.responseBody as string | Record<string, unknown>,
            claim.responseStatus,
          );
        }
        return claim.responseBody as PatchedDraftResponse;
      }

      try {
        const result = await this.draftService.patchDraft({
          tenantId,
          applicationId,
          version,
          lockVersion: input.lockVersion,
          definition: input.definition,
          designMetadata: input.designMetadata,
          createdByMembershipId: context.membership.id,
        });
        const response = toPatchedDraftResponse(result);
        await this.idempotency.complete(
          scope,
          payload,
          HttpStatus.OK,
          response,
        );
        return response;
      } catch (error) {
        const response = toHttpErrorResponse(error);
        await this.idempotency.fail(
          scope,
          payload,
          response.status,
          response.body,
        );
        throw error;
      }
    }

    const res = await this.draftService.patchDraft({
      tenantId,
      applicationId,
      version,
      lockVersion: input.lockVersion,
      definition: input.definition,
      designMetadata: input.designMetadata,
      createdByMembershipId: context.membership.id,
    });

    return toPatchedDraftResponse(res);
  }

  @Post(':appId/drafts/:version/validate')
  @HttpCode(HttpStatus.OK)
  @RequireAppPermission('app.draft.validate')
  async validate(
    @Param('appId') appId: string,
    @Param('version') versionParam: string,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ): Promise<BuilderValidationResult> {
    const applicationId = parseApplicationId(appId);
    const version = parseDraftVersion(versionParam);
    const input = parseValidateDraftBody(body);

    return this.draftService.validateDraft(
      context.membership.tenant.id,
      applicationId,
      version,
      input.definition,
    );
  }

  @Post(':appId/drafts/:version/preview')
  @HttpCode(HttpStatus.OK)
  @RequireAppPermission('app.draft.validate')
  async preview(
    @Param('appId') appId: string,
    @Param('version') versionParam: string,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ): Promise<PreviewDraftResponse> {
    const applicationId = parseApplicationId(appId);
    const version = parseDraftVersion(versionParam);
    const input = parsePreviewDraftBody(body);

    return this.draftService.previewDraft(
      context.membership.tenant.id,
      applicationId,
      version,
      input,
    );
  }

  @Post(':appId/drafts/:version/publish')
  @HttpCode(HttpStatus.OK)
  @RequireAppPermission('app.publish')
  async publish(
    @Param('appId') appId: string,
    @Param('version') versionParam: string,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
    @Headers('Idempotency-Key') idempotencyKeyHeader?: string,
  ): Promise<PublishDraftResponse> {
    const applicationId = parseApplicationId(appId);
    const version = parseDraftVersion(versionParam);
    const input = parsePublishDraftBody(body);
    const idempotencyKey = resolveIdempotencyKey(
      idempotencyKeyHeader,
      input.idempotencyKey,
    );
    if (!idempotencyKey) {
      throw new BadRequestException({
        error: {
          code: 'MISSING_IDEMPOTENCY_KEY',
          message: 'Idempotency-Key is required for publish.',
        },
      });
    }

    const tenantId = context.membership.tenant.id;
    const scope = {
      tenantId,
      applicationId,
      actorMembershipId: context.membership.id,
      action: `app.publish:v${version}`,
      idempotencyKey,
    };
    const payload = {
      version,
      expectedChecksum: input.expectedChecksum,
      lockVersion: input.lockVersion,
    };
    const claim = await this.idempotency.claim(scope, payload);
    if (claim.kind === 'replay') {
      if (claim.responseStatus >= 400) {
        throw new HttpException(
          claim.responseBody as string | Record<string, unknown>,
          claim.responseStatus,
        );
      }
      return claim.responseBody as PublishDraftResponse;
    }

    try {
      const result = await this.draftService.publishDraft(
        {
          tenantId,
          applicationId,
          version,
          expectedChecksum: input.expectedChecksum,
          lockVersion: input.lockVersion,
        },
        context.membership.id,
      );
      const response: PublishDraftResponse = {
        appId: applicationId,
        version,
        publishedAt: result.publishedAt.toISOString(),
        checksum: result.snapshotChecksum,
        lockVersion: result.lockVersion,
      };
      await this.idempotency.complete(scope, payload, HttpStatus.OK, response);
      return response;
    } catch (error) {
      const response = toHttpErrorResponse(error);
      if (response.status < 500) {
        try {
          await this.idempotency.fail(
            scope,
            payload,
            response.status,
            response.body,
          );
        } catch {
          // Preserve the original client error if idempotency persistence is unavailable.
        }
      }
      throw error;
    }
  }

  @Post(':appId/drafts/:version/publish/reconcile')
  @HttpCode(HttpStatus.OK)
  @RequireAppPermission('app.publish')
  async reconcilePublish(
    @Param('appId') appId: string,
    @Param('version') versionParam: string,
    @CurrentTenantContext() context: TenantContext,
    @Headers('Idempotency-Key') idempotencyKeyHeader?: string,
  ): Promise<PublishDraftResponse> {
    const applicationId = parseApplicationId(appId);
    const version = parseDraftVersion(versionParam);
    const idempotencyKey = parseIdempotencyKey(idempotencyKeyHeader);
    if (!idempotencyKey) {
      throw new BadRequestException({
        error: {
          code: 'MISSING_IDEMPOTENCY_KEY',
          message: 'Idempotency-Key is required for reconciliation.',
        },
      });
    }

    const tenantId = context.membership.tenant.id;
    const scope = {
      tenantId,
      applicationId,
      actorMembershipId: context.membership.id,
      action: `app.publish.reconcile:v${version}`,
      idempotencyKey,
    };
    const payload = { version };
    const claim = await this.idempotency.claim(scope, payload);
    if (claim.kind === 'replay') {
      if (claim.responseStatus >= 400) {
        throw new HttpException(
          claim.responseBody as string | Record<string, unknown>,
          claim.responseStatus,
        );
      }
      return claim.responseBody as PublishDraftResponse;
    }

    try {
      const result = await this.draftService.reconcilePublish(
        { tenantId, applicationId, version },
        context.membership.id,
      );
      const response: PublishDraftResponse = {
        appId: applicationId,
        version,
        publishedAt: result.publishedAt.toISOString(),
        checksum: result.snapshotChecksum,
        lockVersion: result.lockVersion,
      };
      await this.idempotency.complete(scope, payload, HttpStatus.OK, response);
      return response;
    } catch (error) {
      const response = toHttpErrorResponse(error);
      if (response.status < 500) {
        try {
          await this.idempotency.fail(
            scope,
            payload,
            response.status,
            response.body,
          );
        } catch {
          // Preserve the original client error if idempotency persistence is unavailable.
        }
      }
      throw error;
    }
  }
}

function parseIdempotencyKey(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const key = value.trim();
  if (!key || key.length > 255) {
    throw new BadRequestException({
      error: {
        code: 'INVALID_IDEMPOTENCY_KEY',
        message: 'Idempotency-Key must contain 1 to 255 characters.',
      },
    });
  }
  return key;
}

function resolveIdempotencyKey(
  headerValue: string | undefined,
  bodyValue: string | undefined,
): string | undefined {
  const header = parseIdempotencyKey(headerValue);
  if (header && bodyValue && header !== bodyValue) {
    throw new BadRequestException({
      error: {
        code: 'IDEMPOTENCY_KEY_MISMATCH',
        message: 'Header and body idempotency keys must match.',
      },
    });
  }
  return header ?? bodyValue;
}

function toPatchedDraftResponse(result: {
  readonly revisionId: string;
  readonly revisionNo: number;
  readonly lockVersion: number;
  readonly snapshotChecksum: string;
  readonly createdAt: Date;
  readonly validationIssues?: readonly {
    readonly code: string;
    readonly path: string;
    readonly message: string;
  }[];
}): PatchedDraftResponse {
  return {
    revisionId: result.revisionId,
    revisionNo: result.revisionNo,
    lockVersion: result.lockVersion,
    snapshotChecksum: result.snapshotChecksum,
    createdAt: result.createdAt.toISOString(),
    issues: result.validationIssues ?? [],
  };
}

function toNormalizedDraftResponse(result: {
  readonly revisionId: string;
  readonly revisionNo: number;
  readonly lockVersion: number;
  readonly snapshotChecksum: string;
  readonly definition: BuilderApplicationDefinitionV1;
  readonly sourceMappings: readonly BuilderSourceMapping[];
  readonly openIssues: readonly BuilderOpenIssue[];
  readonly createdAt: Date;
}): NormalizedDraftResponse {
  return {
    revisionId: result.revisionId,
    revisionNo: result.revisionNo,
    lockVersion: result.lockVersion,
    snapshotChecksum: result.snapshotChecksum,
    definition: result.definition,
    sourceMappings: result.sourceMappings,
    openIssues: result.openIssues,
    createdAt: result.createdAt.toISOString(),
  };
}

function toHttpErrorResponse(error: unknown): {
  readonly status: number;
  readonly body: unknown;
} {
  if (error instanceof HttpException) {
    return { status: error.getStatus(), body: error.getResponse() };
  }
  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    body: {
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'The draft update could not be completed.',
      },
    },
  };
}
