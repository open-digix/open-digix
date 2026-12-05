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
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import type { TenantContext } from '../identity/identity.types';
import {
  CurrentTenantContext,
  TenantScoped,
} from '../identity/tenant-context.decorator';
import { parseAppId } from '../identity/app-role.input';
import {
  parseAiGrantBody,
  parseAiGrantId,
  parseAiMaterialId,
  parseAiMaterialLinkBody,
  parseAiSourceId,
  parseAiSourceSelectionBody,
  requireAiIdempotencyKey,
} from './ai-source.input';
import { AiSourceService } from './ai-source.service';
import type { UploadedMultipartFile } from '../storage/stored-file.controller';
import { StoredFileUploadInterceptor } from '../storage/stored-file-upload.interceptor';

@Controller('v1/apps')
export class AiSourceController {
  constructor(private readonly sources: AiSourceService) {}

  @Get(':appId/ai/files')
  @TenantScoped()
  listFiles(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.sources.listFiles(actor(context), parseAppId(appId));
  }

  @Post(':appId/ai/files')
  @TenantScoped()
  @UseInterceptors(StoredFileUploadInterceptor)
  uploadFile(
    @Param('appId') appId: string,
    @UploadedFile() file: UploadedMultipartFile | undefined,
    @CurrentTenantContext() context: TenantContext,
  ) {
    if (!file) {
      throw new BadRequestException({
        error: {
          code: 'FILE_REQUIRED',
          message: 'Multipart field "file" is required.',
        },
      });
    }
    return this.sources.uploadFile(actor(context), parseAppId(appId), file);
  }

  @Get(':appId/ai/sources')
  @TenantScoped()
  list(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.sources.list(actor(context), parseAppId(appId));
  }

  @Get(':appId/ai/sources/:sourceId')
  @TenantScoped()
  detail(
    @Param('appId') appId: string,
    @Param('sourceId') sourceId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.sources.detail(
      actor(context),
      parseAppId(appId),
      parseAiSourceId(sourceId),
    );
  }

  @Post(':appId/ai/sources')
  @TenantScoped()
  select(
    @Param('appId') appId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.sources.select(
      actor(context),
      parseAppId(appId),
      parseAiSourceSelectionBody(body),
      requireAiIdempotencyKey(idempotencyKey),
    );
  }

  @Post(':appId/ai/sources/:sourceId/revoke')
  @TenantScoped()
  revokeSource(
    @Param('appId') appId: string,
    @Param('sourceId') sourceId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.sources.revokeSource(
      actor(context),
      parseAppId(appId),
      parseAiSourceId(sourceId),
      requireAiIdempotencyKey(idempotencyKey),
    );
  }

  @Post(':appId/ai/sources/:sourceId/grants')
  @TenantScoped()
  createGrant(
    @Param('appId') appId: string,
    @Param('sourceId') sourceId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.sources.createGrant(
      actor(context),
      parseAppId(appId),
      parseAiSourceId(sourceId),
      parseAiGrantBody(body),
      requireAiIdempotencyKey(idempotencyKey),
    );
  }

  @Post(':appId/ai/sources/:sourceId/material-links')
  @TenantScoped()
  linkMaterial(
    @Param('appId') appId: string,
    @Param('sourceId') sourceId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.sources.linkMaterial(
      actor(context),
      parseAppId(appId),
      parseAiSourceId(sourceId),
      parseAiMaterialLinkBody(body),
      requireAiIdempotencyKey(idempotencyKey),
    );
  }

  @Delete(':appId/ai/sources/:sourceId/material-links/:materialId')
  @TenantScoped()
  unlinkMaterial(
    @Param('appId') appId: string,
    @Param('sourceId') sourceId: string,
    @Param('materialId') materialId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.sources.unlinkMaterial(
      actor(context),
      parseAppId(appId),
      parseAiSourceId(sourceId),
      parseAiMaterialId(materialId),
      requireAiIdempotencyKey(idempotencyKey),
    );
  }

  @Delete(':appId/ai/sources/:sourceId/grants/:grantId')
  @TenantScoped()
  revokeGrant(
    @Param('appId') appId: string,
    @Param('sourceId') sourceId: string,
    @Param('grantId') grantId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.sources.revokeGrant(
      actor(context),
      parseAppId(appId),
      parseAiSourceId(sourceId),
      parseAiGrantId(grantId),
      requireAiIdempotencyKey(idempotencyKey),
    );
  }
}

function actor(context: TenantContext) {
  return {
    tenantId: context.membership.tenant.id,
    membershipId: context.membership.id,
  };
}
