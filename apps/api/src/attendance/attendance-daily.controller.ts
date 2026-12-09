import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CurrentTenantContext } from '../identity/tenant-context.decorator';
import { RequireAppPermission } from '../identity/app-permission.decorator';
import { parseAppId } from '../identity/app-role.input';
import type { TenantContext } from '../identity/identity.types';
import { uuid } from './attendance.input';
import {
  applyBody,
  calendarBody,
  changeBody,
  dailyQuery,
  editBody,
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
      isTenantAdmin: context.membership.roles.includes('tenant_admin'),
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
  @RequireAppPermission('hr.attendance.assignments.read_self')
  mine(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Query() query: Record<string, unknown>,
  ) {
    return this.daily.list(this.scope(appId, context), dailyQuery(query), true);
  }

  @Get('schedule/teams')
  @RequireAppPermission('hr.attendance.assignments.read_team')
  teams(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.daily.teams(this.scope(appId, context));
  }

  @Get('schedule')
  @RequireAppPermission('hr.attendance.assignments.read_team')
  list(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Query() query: Record<string, unknown>,
  ) {
    return this.daily.list(this.scope(appId, context), dailyQuery(query));
  }

  @Get('schedule/:dailyShiftId')
  @RequireAppPermission('hr.attendance.assignments.read_team')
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
  @RequireAppPermission('hr.attendance.assignments.change')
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

  @Post('schedule/:dailyShiftId/edit/preview')
  @RequireAppPermission('hr.attendance.assignments.change')
  previewEdit(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Param('dailyShiftId') id: string,
    @Body() body: unknown,
  ) {
    return this.daily.previewEdit(
      this.scope(appId, context),
      uuid(id, 'dailyShiftId'),
      editBody(body, true),
    );
  }

  @Post('schedule/:dailyShiftId/edit')
  @RequireAppPermission('hr.attendance.assignments.change')
  edit(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Param('dailyShiftId') id: string,
    @Body() body: unknown,
  ) {
    return this.daily.edit(
      this.scope(appId, context),
      uuid(id, 'dailyShiftId'),
      editBody(body) as Parameters<AttendanceDailyService['edit']>[2],
    );
  }

  @Get('schedule/me/:dailyShiftId')
  @RequireAppPermission('hr.attendance.assignments.read_self')
  mineDetail(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Param('dailyShiftId') id: string,
  ) {
    return this.daily.detail(
      this.scope(appId, context),
      uuid(id, 'dailyShiftId'),
      true,
    );
  }

  @Post('calendar')
  @RequireAppPermission('hr.attendance.calendar.manage')
  createCalendar(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    return this.daily.createCalendar(
      this.scope(appId, context),
      calendarBody(body),
    );
  }

  @Get('calendar')
  @RequireAppPermission('hr.attendance.assignments.read_team')
  dayMarks(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Query() query: Record<string, unknown>,
  ) {
    const parsed = dailyQuery(query);
    if (!parsed.teamId)
      throw new UnprocessableEntityException(
        'teamId is required for day marks.',
      );
    return this.daily.dayMarks(
      this.scope(appId, context),
      parsed.fromDate,
      parsed.toDate,
      parsed.teamId,
    );
  }
}
