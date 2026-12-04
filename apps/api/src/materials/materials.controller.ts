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
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import type { TenantContext } from '../identity/identity.types';
import { RequireAppPermission } from '../identity/app-permission.decorator';
import { CurrentTenantContext } from '../identity/tenant-context.decorator';
import { parseAppId } from '../identity/app-role.input';
import {
  parseCreateMaterialBody,
  parseListMaterialsQuery,
  parseMaterialId,
  parseUpdateMaterialNoteBody,
  requireIdempotencyKey,
} from './materials.input';
import { MaterialsService } from './materials.service';

@Controller('v1/apps/:appId/materials')
export class MaterialsController {
  constructor(private readonly materials: MaterialsService) {}

  @Get()
  @RequireAppPermission('erp.materials.materials.read')
  list(
    @Param('appId') appId: string,
    @Query() query: Record<string, unknown>,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.materials.list({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      ...parseListMaterialsQuery(query),
    });
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequireAppPermission('erp.materials.materials.create')
  create(
    @Param('appId') appId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.materials.create({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      actorMembershipId: context.membership.id,
      idempotencyKey: requireIdempotencyKey(idempotencyKey),
      body: parseCreateMaterialBody(body),
    });
  }

  @Get(':materialId')
  @RequireAppPermission('erp.materials.materials.read')
  get(
    @Param('appId') appId: string,
    @Param('materialId') materialId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.materials.get({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      materialId: parseMaterialId(materialId),
    });
  }

  @Post(':materialId/actions/update_note')
  @HttpCode(HttpStatus.OK)
  @RequireAppPermission('erp.materials.materials.update_note')
  updateNote(
    @Param('appId') appId: string,
    @Param('materialId') materialId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.materials.updateNote({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      actorMembershipId: context.membership.id,
      materialId: parseMaterialId(materialId),
      idempotencyKey: requireIdempotencyKey(idempotencyKey),
      body: parseUpdateMaterialNoteBody(body),
    });
  }
}
