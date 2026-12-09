import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentTenantContext } from '../identity/tenant-context.decorator';
import { RequireAppPermission } from '../identity/app-permission.decorator';
import { parseAppId } from '../identity/app-role.input';
import type { TenantContext } from '../identity/identity.types';
import { uuid } from './attendance.input';
import {
  applyBody,
  changeBody,
  dailyQuery,
  eventKey,
  selection,
} from './attendance-daily.input';
import { AttendanceDailyService } from './attendance-daily.service';

@Controller('v1/apps/:appId/attendance')
export class AttendanceDailyController {
  constructor(private readonly daily: AttendanceDailyService) {}

  private scope(appId: string, context: TenantContext) {
    return {
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      actorMembershipId: context.membership.id,
    };
  }

  @Post('schedules/preview')
  @RequireAppPermission('hr.attendance.assignments.create')
  preview(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    const scope = this.scope(appId, context);
    return this.daily.preview(scope, selection(body, scope.tenantId));
  }

  @Post('schedules')
  @RequireAppPermission('hr.attendance.assignments.create')
  apply(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Headers('idempotency-key') key: string | undefined,
    @Body() body: unknown,
  ) {
    const scope = this.scope(appId, context);
    const input = applyBody(body, scope.tenantId);
    return this.daily.apply(
      scope,
      input.selection,
      input.previewToken,
      eventKey(key),
    );
  }

  @Get('schedule/me')
  @RequireAppPermission('hr.attendance.events.record_self')
  mine(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Query() query: Record<string, unknown>,
  ) {
    return this.daily.list(this.scope(appId, context), dailyQuery(query), true);
  }

  @Get('schedule')
  @RequireAppPermission('hr.attendance.assignments.read')
  list(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Query() query: Record<string, unknown>,
  ) {
    return this.daily.list(this.scope(appId, context), dailyQuery(query));
  }

  @Get('schedule/:dailyShiftId')
  @RequireAppPermission('hr.attendance.assignments.read')
  detail(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Param('dailyShiftId') id: string,
  ) {
    return this.daily.detail(
      this.scope(appId, context),
      uuid(id, 'dailyShiftId'),
    );
  }

  @Post('schedule/:dailyShiftId/cancel')
  @RequireAppPermission('hr.attendance.assignments.create')
  cancel(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Param('dailyShiftId') id: string,
    @Body() body: unknown,
  ) {
    const { expectedVersion, reason } = changeBody({
      ...(body as object),
      action: 'cancel',
    });
    return this.daily.cancel(
      this.scope(appId, context),
      uuid(id, 'dailyShiftId'),
      expectedVersion,
      reason,
    );
  }
}
