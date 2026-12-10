/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Controller, Get, Param } from '@nestjs/common';
import type { TenantContext } from '../identity/identity.types';
import {
  CurrentTenantContext,
  TenantScoped,
} from '../identity/tenant-context.decorator';
import { parseAppId } from '../identity/app-role.input';
import { AppShareAccessService } from './app-share-access.service';

@Controller('v1/apps/:targetAppId/incoming-shares')
export class AppShareIncomingController {
  constructor(private readonly access: AppShareAccessService) {}

  @Get()
  @TenantScoped()
  list(
    @Param('targetAppId') targetAppId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.access.listIncoming(
      {
        tenantId: context.membership.tenant.id,
        membershipId: context.membership.id,
      },
      parseAppId(targetAppId),
    );
  }
}
