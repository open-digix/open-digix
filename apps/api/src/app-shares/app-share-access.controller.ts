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
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import type { TenantContext } from '../identity/identity.types';
import {
  CurrentTenantContext,
  TenantScoped,
} from '../identity/tenant-context.decorator';
import { parseAppId } from '../identity/app-role.input';
import {
  parseMaterialId,
  parseUpdateMaterialNoteBody,
  requireIdempotencyKey,
} from '../materials/materials.input';
import { AppShareAccessService } from './app-share-access.service';
import { appShareAppId } from './app-share.input';

function action(value: string): string {
  const normalized = value.trim().toLowerCase();
  if (!/^[a-z][a-z0-9_.-]{1,119}$/.test(normalized)) {
    throw new BadRequestException({
      error: {
        code: 'INVALID_SHARED_ACTION',
        message: 'Invalid shared action.',
      },
    });
  }
  return normalized;
}

@Controller('v1/apps/:targetAppId/shares/:shareId/records/:recordId')
export class AppShareAccessController {
  constructor(private readonly access: AppShareAccessService) {}

  @Get()
  @TenantScoped()
  read(
    @Param('targetAppId') targetAppId: string,
    @Param('shareId') shareId: string,
    @Param('recordId') recordId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.access.readMaterial(
      {
        tenantId: context.membership.tenant.id,
        membershipId: context.membership.id,
      },
      {
        targetApplicationId: parseAppId(targetAppId),
        shareId: appShareAppId(shareId),
        materialId: parseMaterialId(recordId),
      },
    );
  }

  @Post('actions/:action')
  @HttpCode(HttpStatus.OK)
  @TenantScoped()
  update(
    @Param('targetAppId') targetAppId: string,
    @Param('shareId') shareId: string,
    @Param('recordId') recordId: string,
    @Param('action') requestedAction: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ) {
    if (action(requestedAction) !== 'update_note') {
      throw new BadRequestException({
        error: {
          code: 'UNSUPPORTED_SHARED_ACTION',
          message: 'Only update_note is supported for shared materials.',
        },
      });
    }
    const parsed = parseUpdateMaterialNoteBody(body);
    return this.access.updateMaterialNote(
      {
        tenantId: context.membership.tenant.id,
        membershipId: context.membership.id,
      },
      {
        targetApplicationId: parseAppId(targetAppId),
        shareId: appShareAppId(shareId),
        materialId: parseMaterialId(recordId),
        idempotencyKey: requireIdempotencyKey(idempotencyKey),
        note: parsed.note,
        expectedVersion: parsed.expectedVersion,
      },
    );
  }
}
