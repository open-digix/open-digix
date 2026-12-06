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
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import type { TenantContext } from '../identity/identity.types';
import { CurrentTenantContext } from '../identity/tenant-context.decorator';
import { RequireAppPermission } from '../identity/app-permission.decorator';
import type { UploadedMultipartFile } from '../storage/stored-file.controller';
import { StoredFileUploadInterceptor } from '../storage/stored-file-upload.interceptor';
import { BuilderAiSourceService } from './builder-ai-source.service';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Controller('v1/apps')
export class BuilderAiSourceController {
  constructor(private readonly sources: BuilderAiSourceService) {}

  @Get(':appId/builder-ai/sources')
  @RequireAppPermission('app.draft.write')
  list(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.sources.list(actor(context), parseUuid(appId, 'appId'));
  }

  @Post(':appId/builder-ai/files')
  @RequireAppPermission('app.draft.write')
  @UseInterceptors(StoredFileUploadInterceptor)
  upload(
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
    return this.sources.uploadFile(
      actor(context),
      parseUuid(appId, 'appId'),
      file,
    );
  }

  @Post(':appId/builder-ai/sources')
  @RequireAppPermission('app.draft.write')
  add(
    @Param('appId') appId: string,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ) {
    const fileId = parseBodyFileId(body);
    return this.sources.addFile(
      actor(context),
      parseUuid(appId, 'appId'),
      fileId,
    );
  }

  @Delete(':appId/builder-ai/sources/:sourceId')
  @RequireAppPermission('app.draft.write')
  revoke(
    @Param('appId') appId: string,
    @Param('sourceId') sourceId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.sources.revoke(
      actor(context),
      parseUuid(appId, 'appId'),
      parseUuid(sourceId, 'sourceId'),
    );
  }
}

function actor(context: TenantContext) {
  return {
    tenantId: context.membership.tenant.id,
    membershipId: context.membership.id,
  };
}

function parseUuid(value: string, label: string): string {
  const normalized = value.trim().toLowerCase();
  if (!UUID_PATTERN.test(normalized)) {
    throw new BadRequestException({
      error: {
        code: 'INVALID_INPUT',
        message: `${label} must be a valid UUID.`,
      },
    });
  }
  return normalized;
}

function parseBodyFileId(body: unknown): string {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException({
      error: { code: 'INVALID_INPUT', message: 'fileId is required.' },
    });
  }
  const value = (body as { fileId?: unknown }).fileId;
  if (typeof value !== 'string') {
    throw new BadRequestException({
      error: { code: 'INVALID_INPUT', message: 'fileId is required.' },
    });
  }
  return parseUuid(value, 'fileId');
}
