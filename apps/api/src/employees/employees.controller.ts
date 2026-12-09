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
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { RequireAppPermission } from '../identity/app-permission.decorator';
import type { TenantContext } from '../identity/identity.types';
import { parseAppId } from '../identity/app-role.input';
import {
  CurrentTenantContext,
  TenantScoped,
} from '../identity/tenant-context.decorator';
import {
  parseCreateEmployeeBody,
  parseDeleteEmployeeBody,
  parseEmployeeId,
  parseLinkEmployeeAccountBody,
  parseProvisionEmployeeAccountBody,
  parseListEmployeesQuery,
  parseUpdateEmployeeBody,
  requireEmployeeIdempotencyKey,
} from './employees.input';
import { EmployeesService } from './employees.service';
import { RequireRoles } from '../identity/roles.decorator';

@Controller('v1/apps/:appId/employees')
export class EmployeesController {
  constructor(private readonly employees: EmployeesService) {}

  @Get('approvers')
  @TenantScoped()
  @RequireAppPermission('hr.employees.employees.update')
  listApprovers(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.employees.listApprovers(
      context.membership.tenant.id,
      parseAppId(appId),
    );
  }

  @Get()
  @TenantScoped()
  @RequireAppPermission('hr.employees.employees.read')
  list(
    @Param('appId') appId: string,
    @Query() query: Record<string, unknown>,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.employees.list({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      query: parseListEmployeesQuery(query),
      actorMembershipId: context.membership.id,
    });
  }

  @Post()
  @TenantScoped()
  @HttpCode(HttpStatus.CREATED)
  @RequireAppPermission('hr.employees.employees.create')
  create(
    @Param('appId') appId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.employees.create({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      actorMembershipId: context.membership.id,
      idempotencyKey: requireEmployeeIdempotencyKey(idempotencyKey),
      body: parseCreateEmployeeBody(body),
    });
  }

  @Get(':employeeId')
  @TenantScoped()
  @RequireAppPermission('hr.employees.employees.read')
  get(
    @Param('appId') appId: string,
    @Param('employeeId') employeeId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.employees.get({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      employeeId: parseEmployeeId(employeeId),
      actorMembershipId: context.membership.id,
    });
  }

  @Get(':employeeId/history')
  @TenantScoped()
  @RequireAppPermission('hr.employees.employees.read')
  history(
    @Param('appId') appId: string,
    @Param('employeeId') employeeId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.employees.history({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      employeeId: parseEmployeeId(employeeId),
      actorMembershipId: context.membership.id,
    });
  }

  @Post(':employeeId/actions/update')
  @TenantScoped()
  @HttpCode(HttpStatus.OK)
  @RequireAppPermission('hr.employees.employees.update')
  update(
    @Param('appId') appId: string,
    @Param('employeeId') employeeId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.employees.update({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      actorMembershipId: context.membership.id,
      employeeId: parseEmployeeId(employeeId),
      idempotencyKey: requireEmployeeIdempotencyKey(idempotencyKey),
      body: parseUpdateEmployeeBody(body),
    });
  }

  @Post(':employeeId/actions/delete')
  @TenantScoped()
  @HttpCode(HttpStatus.OK)
  @RequireAppPermission('hr.employees.employees.delete')
  delete(
    @Param('appId') appId: string,
    @Param('employeeId') employeeId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.employees.softDelete({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      actorMembershipId: context.membership.id,
      employeeId: parseEmployeeId(employeeId),
      idempotencyKey: requireEmployeeIdempotencyKey(idempotencyKey),
      body: parseDeleteEmployeeBody(body),
    });
  }

  @Post(':employeeId/actions/link-account')
  @TenantScoped()
  @HttpCode(HttpStatus.OK)
  @RequireAppPermission('hr.employees.employees.link_account')
  linkAccount(
    @Param('appId') appId: string,
    @Param('employeeId') employeeId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.employees.linkExistingMembership({
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      actorMembershipId: context.membership.id,
      employeeId: parseEmployeeId(employeeId),
      idempotencyKey: requireEmployeeIdempotencyKey(idempotencyKey),
      body: parseLinkEmployeeAccountBody(body),
    });
  }

  @Post(':employeeId/actions/provision-account')
  @RequireRoles('tenant_admin')
  @RequireAppPermission('hr.employees.employees.link_account')
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  provisionAccount(
    @Param('appId') appId: string,
    @Param('employeeId') employeeId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.employees.provisionAccount({
      context,
      applicationId: parseAppId(appId),
      actorMembershipId: context.membership.id,
      employeeId: parseEmployeeId(employeeId),
      idempotencyKey: requireEmployeeIdempotencyKey(idempotencyKey),
      body: parseProvisionEmployeeAccountBody(body),
    });
  }
}
