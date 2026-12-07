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
  Delete,
  Get,
  Headers,
  HttpException,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import type { TenantContext } from '../identity/identity.types';
import { IdempotencyService } from '../idempotency/idempotency.service';
import { RequireAppPermission } from '../identity/app-permission.decorator';
import { RequireRoles } from '../identity/roles.decorator';
import {
  CurrentTenantContext,
  TenantScoped,
} from '../identity/tenant-context.decorator';
import { BuilderApplicationService } from './builder-application.service';
import { parseCreateBuilderApplicationBody } from './create-builder-application.input';
import { parseCreateDraftVersionBody } from './create-draft-version.input';
import { parseApplicationId } from './normalize-draft.input';

export interface CreatedBuilderApplicationResponse {
  readonly appId: string;
  readonly appKey: string;
  readonly name: string;
  readonly status: 'draft';
  readonly version: number;
  readonly versionStatus: 'draft';
  readonly lockVersion: number;
  readonly schemaVersion?: '2.5';
  readonly pinnedCatalogVersion?: string;
}

export interface BuilderApplicationListItemResponse {
  readonly appId: string;
  readonly appKey: string;
  readonly name: string;
  readonly status: string;
  readonly updatedAt?: string;
  readonly schemaVersion: string;
  readonly version: number;
  readonly versionStatus: string;
  readonly lockVersion: number;
  readonly snapshotChecksum: string;
  readonly pinnedCatalogVersion: string | null;
}

export interface CreatedBuilderDraftVersionResponse {
  readonly appId: string;
  readonly version: number;
  readonly status: 'draft';
  readonly schemaVersion: string;
  readonly lockVersion: number;
  readonly snapshotChecksum: string;
  readonly pinnedCatalogVersion: string | null;
  readonly baseVersion: number;
}

@Controller('v1/apps')
export class BuilderApplicationController {
  constructor(
    private readonly applications: BuilderApplicationService,
    private readonly idempotency: IdempotencyService,
  ) {}

  @Get()
  @TenantScoped()
  async list(
    @CurrentTenantContext() context: TenantContext,
  ): Promise<readonly BuilderApplicationListItemResponse[]> {
    const applications = await this.applications.listAccessibleApplications(
      context.membership.tenant.id,
      context.membership.id,
    );

    return applications.map((application) => ({
      appId: application.appId,
      appKey: application.appKey,
      name: application.name,
      status: application.appStatus,
      updatedAt: application.updatedAt,
      schemaVersion: application.schemaVersion,
      version: application.version,
      versionStatus: application.versionStatus,
      lockVersion: application.lockVersion,
      snapshotChecksum: application.snapshotChecksum,
      pinnedCatalogVersion: application.pinnedCatalogVersion,
    }));
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequireRoles('designer', 'tenant_admin')
  async create(
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ): Promise<CreatedBuilderApplicationResponse> {
    const input = parseCreateBuilderApplicationBody(body);
    if (input.templateKey) {
      throw new BadRequestException({
        error: {
          code: 'APP_TEMPLATE_NOT_AVAILABLE',
          message: `Application template '${input.templateKey}' is not available yet.`,
        },
      });
    }

    const created = await this.applications.createBlankDraft({
      tenantId: context.membership.tenant.id,
      createdByMembershipId: context.membership.id,
      appKey: input.appKey,
      name: input.name,
      goal: input.goal,
      departmentRefs: input.departmentRefs,
      ...(input.schemaVersion
        ? {
            schemaVersion: input.schemaVersion,
            ...(input.startingPoint
              ? { startingPoint: input.startingPoint }
              : {}),
            ...(input.presetVersion !== undefined
              ? { presetVersion: input.presetVersion }
              : {}),
          }
        : {}),
    });

    return {
      appId: created.appId,
      appKey: created.appKey,
      name: created.name,
      status: created.status,
      version: created.version,
      versionStatus: created.versionStatus,
      lockVersion: created.lockVersion,
      ...(input.schemaVersion ? { schemaVersion: input.schemaVersion } : {}),
    };
  }

  @Post(':appId/drafts')
  @HttpCode(HttpStatus.CREATED)
  @RequireAppPermission('app.draft.write')
  async createDraftVersion(
    @Param('appId') appId: string,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
    @Headers('Idempotency-Key') idempotencyKeyHeader?: string,
  ): Promise<CreatedBuilderDraftVersionResponse> {
    const applicationId = parseApplicationId(appId);
    const input = parseCreateDraftVersionBody(body);
    const idempotencyKey = parseIdempotencyKey(idempotencyKeyHeader);
    if (!idempotencyKey) {
      throw new BadRequestException({
        error: {
          code: 'MISSING_IDEMPOTENCY_KEY',
          message: 'Idempotency-Key is required when creating a draft version.',
        },
      });
    }

    const tenantId = context.membership.tenant.id;
    const payload = { baseVersion: input.baseVersion };
    const scope = {
      tenantId,
      applicationId,
      actorMembershipId: context.membership.id,
      action: 'app.draft.write',
      idempotencyKey,
    };
    const claim = await this.idempotency.claim(scope, payload);
    if (claim.kind === 'replay') {
      if (claim.responseStatus >= 400) {
        throw new HttpException(
          claim.responseBody as string | Record<string, unknown>,
          claim.responseStatus,
        );
      }
      return claim.responseBody as CreatedBuilderDraftVersionResponse;
    }

    try {
      const result = await this.applications.createDraftVersion({
        tenantId,
        applicationId,
        baseVersion: input.baseVersion,
        createdByMembershipId: context.membership.id,
      });
      const response: CreatedBuilderDraftVersionResponse = {
        appId: result.appId,
        version: result.version,
        status: result.status,
        schemaVersion: result.schemaVersion,
        lockVersion: result.lockVersion,
        snapshotChecksum: result.snapshotChecksum,
        pinnedCatalogVersion: result.pinnedCatalogVersion,
        baseVersion: result.baseVersion,
      };
      await this.idempotency.complete(
        scope,
        payload,
        HttpStatus.CREATED,
        response,
      );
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
          // Preserve the original application error if idempotency persistence fails.
        }
      }
      throw error;
    }
  }

  @Delete(':appId')
  @RequireRoles('designer', 'tenant_admin')
  async retire(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
  ): Promise<{ readonly appId: string; readonly status: 'retired' }> {
    return this.applications.retireApplication(
      context.membership.tenant.id,
      parseApplicationId(appId),
    );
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
        message: 'The draft version could not be created.',
      },
    },
  };
}
