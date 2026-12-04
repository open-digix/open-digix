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
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Put,
} from '@nestjs/common';
import type { TenantContext } from './identity.types';
import { CurrentTenantContext } from './tenant-context.decorator';
import { RequireRoles } from './roles.decorator';
import { AppRoleManagementService } from './app-role-management.service';
import {
  parseAppId,
  parseAppRoleBody,
  parseMembershipId,
} from './app-role.input';

export interface ManagedAppRoleResponse {
  readonly appId: string;
  readonly membershipId: string;
  readonly roleCode: string;
  readonly status: 'assigned' | 'revoked';
}

@Controller('v1/apps')
export class AppRoleController {
  constructor(private readonly roles: AppRoleManagementService) {}

  @Get(':appId/roles')
  @RequireRoles('tenant_admin')
  async listRoles(
    @Param('appId') appIdParam: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    const roles = await this.roles.listRoles(
      context.membership.tenant.id,
      parseAppId(appIdParam),
    );
    return {
      roles: roles.map((role) => ({
        // id dùng cho readerRoleIds khi chọn nguồn AI (POST /v1/apps/:appId/ai/sources)
        id: role.id,
        code: role.code,
        name: role.name,
        isSystem: role.is_system,
      })),
    };
  }

  @Get(':appId/memberships')
  @RequireRoles('tenant_admin')
  async listMemberships(
    @Param('appId') appIdParam: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    const memberships = await this.roles.listMemberships(
      context.membership.tenant.id,
      parseAppId(appIdParam),
    );
    return {
      memberships: memberships.map((membership) => ({
        membershipId: membership.membership_id,
        name: membership.display_name,
        email: membership.email,
        roles: membership.roles,
      })),
    };
  }

  @Put(':appId/memberships/:membershipId/roles')
  @RequireRoles('tenant_admin')
  async assign(
    @Param('appId') appIdParam: string,
    @Param('membershipId') membershipIdParam: string,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ): Promise<ManagedAppRoleResponse> {
    const result = await this.roles.assign({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appIdParam),
      membershipId: parseMembershipId(membershipIdParam),
      roleCode: parseAppRoleBody(body).roleCode,
      assignedByMembershipId: context.membership.id,
    });

    return toResponse(result);
  }

  @Delete(':appId/memberships/:membershipId/roles')
  @HttpCode(HttpStatus.OK)
  @RequireRoles('tenant_admin')
  async revoke(
    @Param('appId') appIdParam: string,
    @Param('membershipId') membershipIdParam: string,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ): Promise<ManagedAppRoleResponse> {
    const result = await this.roles.revoke({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appIdParam),
      membershipId: parseMembershipId(membershipIdParam),
      roleCode: parseAppRoleBody(body).roleCode,
      assignedByMembershipId: context.membership.id,
    });

    return toResponse(result);
  }
}

function toResponse(result: {
  applicationId: string;
  membershipId: string;
  roleCode: string;
  status: 'assigned' | 'revoked';
}): ManagedAppRoleResponse {
  return {
    appId: result.applicationId,
    membershipId: result.membershipId,
    roleCode: result.roleCode,
    status: result.status,
  };
}
