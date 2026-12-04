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

import { BadRequestException, Controller, Get, Param } from '@nestjs/common';
import { parseApplicationId } from '../builder/normalize-draft.input';
import type { TenantContext } from '../identity/identity.types';
import { CurrentTenantContext } from '../identity/tenant-context.decorator';
import { TenantScoped } from '../identity/tenant-context.decorator';
import { RuntimeService } from './runtime.service';

@Controller('v1/apps')
export class RuntimeController {
  constructor(private readonly runtime: RuntimeService) {}

  @Get(':appId/runtime')
  @TenantScoped()
  getPublishedRuntime(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.runtime.getPublishedRuntime(
      context.membership.tenant.id,
      context.membership.id,
      parseApplicationId(appId),
    );
  }

  @Get(':appId/versions/:version')
  @TenantScoped()
  getPublishedVersion(
    @Param('appId') appId: string,
    @Param('version') versionParam: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    const version = parseRuntimeVersion(versionParam);
    return this.runtime.getPublishedRuntime(
      context.membership.tenant.id,
      context.membership.id,
      parseApplicationId(appId),
      version,
    );
  }

  @Get(':appId/dashboard/summary')
  @TenantScoped()
  getDashboardSummary(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.runtime.getDashboardSummary(
      context.membership.tenant.id,
      context.membership.id,
      parseApplicationId(appId),
    );
  }
}

@Controller('v1/runtime')
export class RuntimeApplicationsController {
  constructor(private readonly runtime: RuntimeService) {}

  @Get('apps')
  @TenantScoped()
  async listRuntimeApplications(
    @CurrentTenantContext() context: TenantContext,
  ) {
    const items = await this.runtime.listRuntimeApplications(
      context.membership.tenant.id,
      context.membership.id,
    );

    return { items };
  }
}

function parseRuntimeVersion(value: string): number {
  const normalized = value.trim();
  if (!/^[1-9][0-9]*$/.test(normalized)) {
    throw new BadRequestException({
      error: {
        code: 'INVALID_VERSION',
        message: 'version must be a positive integer.',
      },
    });
  }

  const version = Number(normalized);
  if (!Number.isSafeInteger(version)) {
    throw new BadRequestException({
      error: {
        code: 'INVALID_VERSION',
        message: 'version must be a positive integer.',
      },
    });
  }
  return version;
}
