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
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentTenantContext } from '../identity/tenant-context.decorator';
import { RequireAppPermission } from '../identity/app-permission.decorator';
import { parseAppId } from '../identity/app-role.input';
import type { TenantContext } from '../identity/identity.types';
import {
  employeeRef,
  adjustmentBody,
  eventBody,
  eventDecisionBody,
  eventPageQuery,
  eventKey,
  periodBody,
  reconciliationBody,
  rangeQuery,
  requestActionBody,
  requestBody,
  requestPageQuery,
  timesheetPageQuery,
  timesheetMatrixQuery,
  shiftBody,
  shiftTemplateBody,
  scheduleBody,
  uuid,
} from './attendance.input';
import { AttendanceService } from './attendance.service';

@Controller('v1/apps/:appId/attendance')
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  private scope(appId: string, context: TenantContext) {
    return {
      tenantId: context.membership.tenant.id,
      applicationId: parseAppId(appId),
      actorMembershipId: context.membership.id,
    };
  }

  @Get('me/employee')
  @RequireAppPermission('hr.attendance.events.record_self')
  selfEmployee(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.attendance.selfEmployeeRef(this.scope(appId, context));
  }

  @Post('shifts')
  @RequireAppPermission('hr.attendance.shifts.create')
  createShift(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    return this.attendance.createShift(
      this.scope(appId, context),
      shiftBody(body),
    );
  }

  @Get('shifts')
  @RequireAppPermission('hr.attendance.shifts.read')
  shifts(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.attendance.shifts(this.scope(appId, context));
  }

  @Get('templates')
  @RequireAppPermission('hr.attendance.shifts.read')
  templates(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.attendance.templates(this.scope(appId, context));
  }

  @Post('templates')
  @RequireAppPermission('hr.attendance.shifts.create')
  createTemplate(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    return this.attendance.createTemplate(
      this.scope(appId, context),
      shiftTemplateBody(body),
    );
  }

  @Post('templates/:templateId/schedule')
  @RequireAppPermission('hr.attendance.assignments.create')
  scheduleTemplate(
    @Param('appId') appId: string,
    @Param('templateId') templateId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    const scope = this.scope(appId, context);
    const { employee, ...input } = scheduleBody(body, scope.tenantId);
    return this.attendance.scheduleTemplate(
      scope,
      uuid(templateId, 'templateId'),
      employee,
      input,
    );
  }

  @Post('shifts/:shiftId/assignments')
  @RequireAppPermission('hr.attendance.assignments.create')
  assign(
    @Param('appId') appId: string,
    @Param('shiftId') shiftId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    const scope = this.scope(appId, context);
    return this.attendance.assign(
      scope,
      uuid(shiftId, 'shiftId'),
      employeeRef(body, scope.tenantId),
    );
  }

  @Get('assignments')
  @RequireAppPermission('hr.attendance.assignments.read')
  assignments(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Query() query: Record<string, unknown>,
  ) {
    const { from, to } = rangeQuery(query);
    return this.attendance.assignments(this.scope(appId, context), from, to);
  }

  @Post('events')
  @HttpCode(HttpStatus.CREATED)
  @RequireAppPermission('hr.attendance.events.record_self')
  recordEvent(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Headers('idempotency-key') key: string | undefined,
    @Body() body: unknown,
  ) {
    const scope = this.scope(appId, context);
    return this.attendance.recordEvent(scope, {
      ...eventBody(body, scope.tenantId),
      sourceKey: eventKey(key),
    });
  }

  @Get('events')
  @RequireAppPermission('hr.attendance.events.read')
  events(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Query() query: Record<string, unknown>,
  ) {
    const { from, to } = rangeQuery(query);
    return this.attendance.events(this.scope(appId, context), from, to);
  }

  @Get('events/page')
  @RequireAppPermission('hr.attendance.events.read')
  eventPage(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Query() query: Record<string, unknown>,
  ) {
    return this.attendance.eventPage(
      this.scope(appId, context),
      eventPageQuery(query),
    );
  }

  @Get('events/me/page')
  @RequireAppPermission('hr.attendance.events.read_self')
  myEventPage(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Query() query: Record<string, unknown>,
  ) {
    return this.attendance.eventPage(
      this.scope(appId, context),
      eventPageQuery(query),
      true,
    );
  }

  @Get('events/me/:eventId')
  @RequireAppPermission('hr.attendance.events.read_self')
  myEventDetail(
    @Param('appId') appId: string,
    @Param('eventId') eventId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.attendance.eventDetail(
      this.scope(appId, context),
      uuid(eventId, 'eventId'),
      true,
    );
  }

  @Get('events/:eventId')
  @RequireAppPermission('hr.attendance.events.read')
  eventDetail(
    @Param('appId') appId: string,
    @Param('eventId') eventId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.attendance.eventDetail(
      this.scope(appId, context),
      uuid(eventId, 'eventId'),
    );
  }

  @Post('requests')
  @RequireAppPermission('hr.attendance.requests.create_self')
  createRequest(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    const scope = this.scope(appId, context);
    return this.attendance.createRequest(
      scope,
      requestBody(body, scope.tenantId),
    );
  }

  @Get('requests')
  @RequireAppPermission('hr.attendance.requests.read')
  requests(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Query() query: Record<string, unknown>,
  ) {
    const { from, to } = rangeQuery(query);
    return this.attendance.requests(this.scope(appId, context), from, to);
  }

  @Get('requests/page')
  @RequireAppPermission('hr.attendance.requests.read')
  requestPage(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Query() query: Record<string, unknown>,
  ) {
    return this.attendance.requestPage(
      this.scope(appId, context),
      requestPageQuery(query),
    );
  }

  @Get('requests/inbox')
  @RequireAppPermission('hr.attendance.requests.approve')
  approvalInbox(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.attendance.approvalInbox(this.scope(appId, context));
  }

  @Get('requests/:requestId')
  @RequireAppPermission('hr.attendance.requests.read')
  requestDetail(
    @Param('appId') appId: string,
    @Param('requestId') requestId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.attendance.requestDetail(
      this.scope(appId, context),
      uuid(requestId, 'requestId'),
    );
  }

  @Post('requests/:requestId/actions/submit')
  @RequireAppPermission('hr.attendance.requests.submit')
  submit(
    @Param('appId') appId: string,
    @Param('requestId') requestId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    return this.attendance.transitionRequest(this.scope(appId, context), {
      id: uuid(requestId, 'requestId'),
      ...requestActionBody(body),
      action: 'submit',
    });
  }

  @Post('requests/:requestId/actions/approve')
  @RequireAppPermission('hr.attendance.requests.approve')
  approve(
    @Param('appId') appId: string,
    @Param('requestId') requestId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    return this.attendance.transitionRequest(this.scope(appId, context), {
      id: uuid(requestId, 'requestId'),
      ...requestActionBody(body),
      action: 'approve',
    });
  }

  @Post('requests/:requestId/actions/reject')
  @RequireAppPermission('hr.attendance.requests.reject')
  reject(
    @Param('appId') appId: string,
    @Param('requestId') requestId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    return this.attendance.transitionRequest(this.scope(appId, context), {
      id: uuid(requestId, 'requestId'),
      ...requestActionBody(body),
      action: 'reject',
    });
  }

  @Post('requests/:requestId/adjustments')
  @RequireAppPermission('hr.attendance.requests.approve')
  createAdjustment(
    @Param('appId') appId: string,
    @Param('requestId') requestId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    return this.attendance.createAdjustment(
      this.scope(appId, context),
      uuid(requestId, 'requestId'),
      adjustmentBody(body),
    );
  }

  @Post('periods')
  @RequireAppPermission('hr.attendance.periods.create')
  createPeriod(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    return this.attendance.createPeriod(
      this.scope(appId, context),
      periodBody(body),
    );
  }

  @Get('periods')
  @RequireAppPermission('hr.attendance.periods.read')
  periods(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.attendance.periods(this.scope(appId, context));
  }

  @Get('policy')
  @RequireAppPermission('hr.attendance.periods.read')
  policy(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    this.scope(appId, context);
    return this.attendance.policy();
  }

  @Get('periods/:periodId/review')
  @RequireAppPermission('hr.attendance.periods.review')
  review(
    @Param('appId') appId: string,
    @Param('periodId') periodId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.attendance.reviewPeriod(
      this.scope(appId, context),
      uuid(periodId, 'periodId'),
    );
  }

  @Post('periods/:periodId/events/:eventId/exclude')
  @RequireAppPermission('hr.attendance.periods.confirm')
  excludeEvent(
    @Param('appId') appId: string,
    @Param('periodId') periodId: string,
    @Param('eventId') eventId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    return this.attendance.decideUnscheduledEvent(
      this.scope(appId, context),
      uuid(periodId, 'periodId'),
      uuid(eventId, 'eventId'),
      'exclude',
      eventDecisionBody(body).reason,
    );
  }

  @Post('periods/:periodId/events/:eventId/restore')
  @RequireAppPermission('hr.attendance.periods.confirm')
  restoreEvent(
    @Param('appId') appId: string,
    @Param('periodId') periodId: string,
    @Param('eventId') eventId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    return this.attendance.decideUnscheduledEvent(
      this.scope(appId, context),
      uuid(periodId, 'periodId'),
      uuid(eventId, 'eventId'),
      'restore',
      eventDecisionBody(body).reason,
    );
  }

  @Get('periods/:periodId/timesheet')
  @RequireAppPermission('hr.attendance.periods.review')
  timesheet(
    @Param('appId') appId: string,
    @Param('periodId') periodId: string,
    @CurrentTenantContext() context: TenantContext,
    @Query() query: Record<string, unknown>,
  ) {
    return this.attendance.timesheetPage(
      this.scope(appId, context),
      uuid(periodId, 'periodId'),
      timesheetPageQuery(query),
    );
  }

  @Get('periods/:periodId/timesheet/matrix')
  @RequireAppPermission('hr.attendance.periods.review')
  timesheetMatrix(
    @Param('appId') appId: string,
    @Param('periodId') periodId: string,
    @CurrentTenantContext() context: TenantContext,
    @Query() query: Record<string, unknown>,
  ) {
    return this.attendance.timesheetMatrix(
      this.scope(appId, context),
      uuid(periodId, 'periodId'),
      timesheetMatrixQuery(query),
    );
  }

  @Post('periods/:periodId/actions/confirm')
  @RequireAppPermission('hr.attendance.periods.confirm')
  confirm(
    @Param('appId') appId: string,
    @Param('periodId') periodId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.attendance.confirmPeriod(
      this.scope(appId, context),
      uuid(periodId, 'periodId'),
    );
  }

  @Post('periods/:periodId/actions/reconcile')
  @RequireAppPermission('hr.attendance.periods.reconcile')
  reconcile(
    @Param('appId') appId: string,
    @Param('periodId') periodId: string,
    @CurrentTenantContext() context: TenantContext,
    @Body() body: unknown,
  ) {
    return this.attendance.reconcilePeriod(
      this.scope(appId, context),
      uuid(periodId, 'periodId'),
      reconciliationBody(body),
    );
  }
}
