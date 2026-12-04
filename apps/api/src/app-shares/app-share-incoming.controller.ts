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
