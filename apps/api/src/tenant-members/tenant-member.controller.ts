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
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import type { TenantContext } from '../identity/identity.types';
import { CurrentTenantContext } from '../identity/tenant-context.decorator';
import { RequireRoles } from '../identity/roles.decorator';
import {
  parseCreateTenantMemberBody,
  parseTenantMembershipId,
  parseUpdateTenantMemberBody,
} from './tenant-member.input';
import { TenantMemberService } from './tenant-member.service';

/**
 * Quản lý thành viên của doanh nghiệp đang chọn (X-Tenant-Id).
 * Chỉ `tenant_admin`. Phản hồi có mật khẩu tạm không được cache.
 */
@Controller('v1/tenant/memberships')
export class TenantMemberController {
  constructor(private readonly members: TenantMemberService) {}

  @Get()
  @RequireRoles('tenant_admin')
  async list(@CurrentTenantContext() context: TenantContext) {
    return { memberships: await this.members.list(context) };
  }

  @Post()
  @RequireRoles('tenant_admin')
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  async create(
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.members.create(context, parseCreateTenantMemberBody(body));
  }

  @Patch(':membershipId')
  @RequireRoles('tenant_admin')
  async update(
    @Param('membershipId') membershipIdParam: string,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.members.updateStatus(
      context,
      parseTenantMembershipId(membershipIdParam),
      parseUpdateTenantMemberBody(body).status,
    );
  }

  @Post(':membershipId/reset-password')
  @RequireRoles('tenant_admin')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async resetPassword(
    @Param('membershipId') membershipIdParam: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.members.resetPassword(
      context,
      parseTenantMembershipId(membershipIdParam),
    );
  }
}
