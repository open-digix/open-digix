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
  parseCreatePurchaseRequestBody,
  parseListPurchaseRequestsQuery,
  parsePurchaseRequestActionBody,
  parsePurchaseRequestId,
  parseRejectPurchaseRequestBody,
  requirePurchaseRequestIdempotencyKey,
} from './purchase-requests.input';
import { PurchaseRequestsService } from './purchase-requests.service';

@Controller('v1/apps/:appId/purchase-requests')
export class PurchaseRequestsController {
  constructor(private readonly purchaseRequests: PurchaseRequestsService) {}

  @Get()
  @RequireAppPermission('erp.purchase_requests.requests.read')
  list(
    @Param('appId') appId: string,
    @Query() query: Record<string, unknown>,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.purchaseRequests.list({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      ...parseListPurchaseRequestsQuery(query),
    });
  }

  @Get('metrics')
  @RequireAppPermission('erp.purchase_requests.requests.read')
  metrics(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.purchaseRequests.metrics({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
    });
  }

  @Get(':purchaseRequestId')
  @RequireAppPermission('erp.purchase_requests.requests.read')
  get(
    @Param('appId') appId: string,
    @Param('purchaseRequestId') purchaseRequestId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.purchaseRequests.get({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      purchaseRequestId: parsePurchaseRequestId(purchaseRequestId),
    });
  }

  @Get(':purchaseRequestId/history')
  @RequireAppPermission('erp.purchase_requests.requests.read')
  history(
    @Param('appId') appId: string,
    @Param('purchaseRequestId') purchaseRequestId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.purchaseRequests.history({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      purchaseRequestId: parsePurchaseRequestId(purchaseRequestId),
    });
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequireAppPermission('erp.purchase_requests.requests.create')
  create(
    @Param('appId') appId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.purchaseRequests.create({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      actorMembershipId: context.membership.id,
      idempotencyKey: requirePurchaseRequestIdempotencyKey(idempotencyKey),
      body: parseCreatePurchaseRequestBody(body),
    });
  }

  @Post(':purchaseRequestId/actions/submit')
  @HttpCode(HttpStatus.OK)
  @RequireAppPermission('erp.purchase_requests.requests.submit')
  submit(
    @Param('appId') appId: string,
    @Param('purchaseRequestId') purchaseRequestId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.purchaseRequests.submit({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      actorMembershipId: context.membership.id,
      purchaseRequestId: parsePurchaseRequestId(purchaseRequestId),
      idempotencyKey: requirePurchaseRequestIdempotencyKey(idempotencyKey),
      ...parsePurchaseRequestActionBody(body),
    });
  }

  @Post(':purchaseRequestId/actions/approve')
  @HttpCode(HttpStatus.OK)
  @RequireAppPermission('erp.purchase_requests.requests.approve')
  approve(
    @Param('appId') appId: string,
    @Param('purchaseRequestId') purchaseRequestId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.purchaseRequests.approve({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      actorMembershipId: context.membership.id,
      purchaseRequestId: parsePurchaseRequestId(purchaseRequestId),
      idempotencyKey: requirePurchaseRequestIdempotencyKey(idempotencyKey),
      ...parsePurchaseRequestActionBody(body),
    });
  }

  @Post(':purchaseRequestId/actions/reject')
  @HttpCode(HttpStatus.OK)
  @RequireAppPermission('erp.purchase_requests.requests.reject')
  reject(
    @Param('appId') appId: string,
    @Param('purchaseRequestId') purchaseRequestId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.purchaseRequests.reject({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      actorMembershipId: context.membership.id,
      purchaseRequestId: parsePurchaseRequestId(purchaseRequestId),
      idempotencyKey: requirePurchaseRequestIdempotencyKey(idempotencyKey),
      ...parseRejectPurchaseRequestBody(body),
    });
  }
}
