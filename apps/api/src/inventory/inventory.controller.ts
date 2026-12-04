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
import { requirePurchaseRequestIdempotencyKey } from '../purchase-requests/purchase-requests.input';
import {
  parseInventoryReceiptId,
  parseReceiptCursor,
  parseReceiptLimit,
  parseReceiveInventoryBody,
} from './inventory.input';
import { InventoryService } from './inventory.service';

@Controller('v1/apps/:appId/receipts')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequireAppPermission('erp.inventory.receipts.receive')
  receive(
    @Param('appId') appId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ) {
    const parsed = parseReceiveInventoryBody(body);
    return this.inventory.receive({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      actorMembershipId: context.membership.id,
      idempotencyKey: requirePurchaseRequestIdempotencyKey(idempotencyKey),
      ...parsed,
    });
  }

  @Get()
  @RequireAppPermission('erp.inventory.receipts.read')
  list(
    @Param('appId') appId: string,
    @Query('limit') limit: string | undefined,
    @Query('cursor') cursor: string | undefined,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.inventory.listReceipts({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      limit: parseReceiptLimit(limit),
      cursor: parseReceiptCursor(cursor),
    });
  }

  @Get(':receiptId')
  @RequireAppPermission('erp.inventory.receipts.read')
  get(
    @Param('appId') appId: string,
    @Param('receiptId') receiptId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.inventory.get({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      receiptId: parseInventoryReceiptId(receiptId),
    });
  }
}
