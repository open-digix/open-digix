import { Controller, Get, Param } from '@nestjs/common';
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
}
