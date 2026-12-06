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

import { Controller, Get, Param, Query } from '@nestjs/common';
import type { TenantContext } from '../identity/identity.types';
import { RequireAppPermission } from '../identity/app-permission.decorator';
import { CurrentTenantContext } from '../identity/tenant-context.decorator';
import { parseAppId } from '../identity/app-role.input';
import {
  parseOptionalMaterialId,
  parseStockCursor,
  parseStockLimit,
} from './inventory.input';
import { InventoryService } from './inventory.service';

@Controller('v1/apps/:appId/stock')
export class StockController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  @RequireAppPermission('erp.inventory.stock.read')
  list(
    @Param('appId') appId: string,
    @Query() query: Record<string, string | undefined>,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.inventory.listStock({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      limit: parseStockLimit(query.limit),
      materialId: parseOptionalMaterialId(query.materialId),
      cursor: parseStockCursor(query.cursor),
    });
  }

  @Get('metrics')
  @RequireAppPermission('erp.inventory.stock.read')
  metrics(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.inventory.stockMetrics({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
    });
  }
}
