/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
