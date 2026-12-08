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
  Param,
  Post,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CurrentTenantContext } from '../identity/tenant-context.decorator';
import { RequireAppPermission } from '../identity/app-permission.decorator';
import type { TenantContext } from '../identity/identity.types';
import { HrEmployeeReadService } from './hr-employee-read.service';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function grantBody(value: unknown): {
  targetAppId: string;
  employeeIds: string[];
  targetRoles: string[];
  expiresAt: string;
} {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new UnprocessableEntityException('Invalid Employee grant body.');
  }
  const body = value as Record<string, unknown>;
  if (
    typeof body.targetAppId !== 'string' ||
    !UUID.test(body.targetAppId) ||
    !Array.isArray(body.employeeIds) ||
    body.employeeIds.length === 0 ||
    !body.employeeIds.every((id) => typeof id === 'string' && UUID.test(id)) ||
    !Array.isArray(body.targetRoles) ||
    body.targetRoles.length === 0 ||
    !body.targetRoles.every(
      (role) => typeof role === 'string' && role.trim().length > 0,
    ) ||
    typeof body.expiresAt !== 'string'
  ) {
    throw new UnprocessableEntityException('Invalid Employee grant body.');
  }
  return {
    targetAppId: body.targetAppId,
    employeeIds: body.employeeIds as string[],
    targetRoles: body.targetRoles as string[],
    expiresAt: body.expiresAt,
  };
}

function revisionBody(value: unknown): number {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    !Number.isSafeInteger(
      (value as Record<string, unknown>).expectedRevision,
    ) ||
    ((value as Record<string, unknown>).expectedRevision as number) < 1
  ) {
    throw new UnprocessableEntityException('Invalid grant revision.');
  }
  return (value as Record<string, number>).expectedRevision;
}

@Controller('v1/apps/:appId/employee-read-grants')
export class HrEmployeeReadController {
  constructor(private readonly shares: HrEmployeeReadService) {}

  @Post()
  @RequireAppPermission('hr.employees.employees.update')
  async grant(
    @Param('appId') sourceAppId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    if (!UUID.test(sourceAppId)) {
      throw new UnprocessableEntityException('Invalid source application ID.');
    }
    const input = grantBody(body);
    const id = await this.shares.grant(
      {
        tenantId: context.membership.tenant.id,
        membershipId: context.membership.id,
      },
      { ...input, sourceAppId },
    );
    return { id, status: 'active', revision: 1 };
  }

  @Delete(':grantId')
  @RequireAppPermission('hr.employees.employees.update')
  async revoke(
    @Param('appId') sourceAppId: string,
    @Param('grantId') grantId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    if (!UUID.test(sourceAppId) || !UUID.test(grantId)) {
      throw new UnprocessableEntityException('Invalid Employee grant ID.');
    }
    const expectedRevision = revisionBody(body);
    await this.shares.revoke(
      {
        tenantId: context.membership.tenant.id,
        membershipId: context.membership.id,
      },
      sourceAppId,
      grantId,
      expectedRevision,
    );
    return { id: grantId, status: 'revoked', revision: expectedRevision + 1 };
  }
}
