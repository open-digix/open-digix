import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import {
  CurrentTenantContext,
  TenantScoped,
} from '../identity/tenant-context.decorator';
import type { TenantContext } from '../identity/identity.types';
import { parseAppId } from '../identity/app-role.input';
import { AiActionService } from './ai-action.service';

@Controller('v1/apps/:appId/ai/actions')
@TenantScoped()
export class AiActionController {
  constructor(private readonly actions: AiActionService) {}

  @Post('preview')
  @HttpCode(200)
  preview(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    return this.actions.preview(
      {
        tenantId: context.membership.tenant.id,
        applicationId: parseAppId(appId),
        membershipId: context.membership.id,
      },
      body,
    );
  }

  @Post('confirm')
  @HttpCode(200)
  confirm(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    return this.actions.confirm(
      {
        tenantId: context.membership.tenant.id,
        applicationId: parseAppId(appId),
        membershipId: context.membership.id,
      },
      body,
    );
  }
}
