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
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  CurrentTenantContext,
  TenantScoped,
} from '../identity/tenant-context.decorator';
import type { TenantContext } from '../identity/identity.types';
import {
  appShareAppId,
  appShareExpectedRevision,
  appShareMutationInput,
  appShareUpdateInput,
} from './app-share.input';
import { AppShareService } from './app-share.service';

function actor(context: TenantContext) {
  return {
    tenantId: context.membership.tenant.id,
    membershipId: context.membership.id,
    tenantRoles: context.membership.roles,
  };
}

@Controller('v1/app-shares')
export class AppShareController {
  constructor(private readonly shares: AppShareService) {}

  @Post()
  @TenantScoped()
  create(
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    return this.shares.create(actor(context), appShareMutationInput(body));
  }

  @Get()
  @TenantScoped()
  list(
    @CurrentTenantContext() context: TenantContext,
    @Query('appId') appId: unknown,
  ) {
    return this.shares.list(actor(context), appShareAppId(appId));
  }

  @Patch(':shareId')
  @TenantScoped()
  update(
    @CurrentTenantContext() context: TenantContext,
    @Param('shareId') shareId: string,
    @Body() body: unknown,
  ) {
    return this.shares.update(
      actor(context),
      appShareAppId(shareId),
      appShareUpdateInput(body),
    );
  }

  @Post(':shareId/revoke')
  @TenantScoped()
  revoke(
    @CurrentTenantContext() context: TenantContext,
    @Param('shareId') shareId: string,
    @Body() body: unknown,
  ) {
    return this.shares.revoke(
      actor(context),
      appShareAppId(shareId),
      appShareExpectedRevision(body),
    );
  }
}
