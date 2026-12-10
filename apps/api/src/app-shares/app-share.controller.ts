/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
