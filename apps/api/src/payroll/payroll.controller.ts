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
  Param,
  Post,
} from '@nestjs/common';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import { RequireAppPermission } from '../identity/app-permission.decorator';
import type { TenantContext } from '../identity/identity.types';
import {
  CurrentTenantContext,
  TenantScoped,
} from '../identity/tenant-context.decorator';
import {
  completeSourceInput,
  computeInput,
  inputBatchInput,
  periodInput,
  rejectInput,
  ruleSetInput,
  uuid,
  versionInput,
  writeKey,
} from './payroll.input';
import type { PayrollScope } from './payroll.repository';
import { PayrollService } from './payroll.service';

function scope(appId: string, context: TenantContext): PayrollScope {
  return {
    tenantId: context.membership.tenant.id,
    appId: uuid(appId, 'appId'),
    membershipId: context.membership.id,
  };
}

@Controller('v1/apps/:appId/payroll')
export class PayrollController {
  constructor(
    private readonly payroll: PayrollService,
    private readonly authorization: AppAuthorizationService,
  ) {}

  /**
   * Quyền Tiền lương của người gọi, để giao diện chỉ hiện nút họ dùng được.
   * Máy chủ vẫn kiểm tra quyền ở từng lệnh.
   */
  @Get('access')
  @TenantScoped()
  async access(
    @Param('appId') app: string,
    @CurrentTenantContext() ctx: TenantContext,
  ) {
    const current = scope(app, ctx);
    const access = await this.authorization.requireAppAccess({
      tenantId: current.tenantId,
      applicationId: current.appId,
      membershipId: current.membershipId,
    });
    return this.payroll.access(current, access.permissions);
  }

  /** Thành viên có vai trò trong app, để gắn tài khoản khi nhập đầu vào. */
  @Get('members')
  @RequireAppPermission('hr.payroll.inputs.import')
  members(
    @Param('appId') app: string,
    @CurrentTenantContext() ctx: TenantContext,
  ) {
    return this.payroll.members(scope(app, ctx));
  }

  // ---------- rule sets ----------

  @Get('rule-sets')
  @RequireAppPermission('hr.payroll.rules.read')
  ruleSets(
    @Param('appId') app: string,
    @CurrentTenantContext() ctx: TenantContext,
  ) {
    return this.payroll.listRuleSets(scope(app, ctx));
  }

  @Get('rule-sets/:id')
  @RequireAppPermission('hr.payroll.rules.read')
  ruleSet(
    @Param('appId') app: string,
    @Param('id') id: string,
    @CurrentTenantContext() ctx: TenantContext,
  ) {
    return this.payroll.ruleSet(scope(app, ctx), uuid(id, 'id'));
  }

  @Post('rule-sets')
  @RequireAppPermission('hr.payroll.rules.create')
  createRuleSet(
    @Param('appId') app: string,
    @CurrentTenantContext() ctx: TenantContext,
    @Headers('idempotency-key') key: unknown,
    @Body() body: unknown,
  ) {
    return this.payroll.createRuleSet(
      scope(app, ctx),
      writeKey(key),
      ruleSetInput(body),
    );
  }

  /** Dry validation for the rule editor; never stores anything. */
  @Post('rule-sets/validate')
  @HttpCode(200)
  @RequireAppPermission('hr.payroll.rules.create')
  validateRuleSet(@Body() body: unknown) {
    ruleSetInput(body);
    return { valid: true };
  }

  @Post('rule-sets/:id/actions/approve')
  @HttpCode(200)
  @RequireAppPermission('hr.payroll.rules.approve')
  approveRuleSet(
    @Param('appId') app: string,
    @Param('id') id: string,
    @CurrentTenantContext() ctx: TenantContext,
    @Headers('idempotency-key') key: unknown,
  ) {
    return this.payroll.approveRuleSet(
      scope(app, ctx),
      uuid(id, 'id'),
      writeKey(key),
    );
  }

  @Post('rule-sets/:id/actions/reject')
  @HttpCode(200)
  @RequireAppPermission('hr.payroll.rules.approve')
  rejectRuleSet(
    @Param('appId') app: string,
    @Param('id') id: string,
    @CurrentTenantContext() ctx: TenantContext,
    @Headers('idempotency-key') key: unknown,
    @Body() body: unknown,
  ) {
    return this.payroll.rejectRuleSet(
      scope(app, ctx),
      uuid(id, 'id'),
      writeKey(key),
      rejectInput(body).reason,
    );
  }

  // ---------- periods and inputs ----------

  @Get('periods')
  @RequireAppPermission('hr.payroll.periods.read')
  periods(
    @Param('appId') app: string,
    @CurrentTenantContext() ctx: TenantContext,
  ) {
    return this.payroll.listPeriods(scope(app, ctx));
  }

  @Get('periods/:id')
  @RequireAppPermission('hr.payroll.periods.read')
  period(
    @Param('appId') app: string,
    @Param('id') id: string,
    @CurrentTenantContext() ctx: TenantContext,
  ) {
    return this.payroll.period(scope(app, ctx), uuid(id, 'id'));
  }

  @Post('periods')
  @RequireAppPermission('hr.payroll.periods.create')
  createPeriod(
    @Param('appId') app: string,
    @CurrentTenantContext() ctx: TenantContext,
    @Headers('idempotency-key') key: unknown,
    @Body() body: unknown,
  ) {
    return this.payroll.createPeriod(
      scope(app, ctx),
      writeKey(key),
      periodInput(body),
    );
  }

  @Get('periods/:id/inputs/:batchId')
  @RequireAppPermission('hr.payroll.inputs.read')
  batch(
    @Param('appId') app: string,
    @Param('id') id: string,
    @Param('batchId') batchId: string,
    @CurrentTenantContext() ctx: TenantContext,
  ) {
    return this.payroll.batchLines(
      scope(app, ctx),
      uuid(id, 'id'),
      uuid(batchId, 'batchId'),
    );
  }

  @Post('periods/:id/inputs')
  @RequireAppPermission('hr.payroll.inputs.import')
  importInputs(
    @Param('appId') app: string,
    @Param('id') id: string,
    @CurrentTenantContext() ctx: TenantContext,
    @Headers('idempotency-key') key: unknown,
    @Body() body: unknown,
  ) {
    return this.payroll.importManual(
      scope(app, ctx),
      uuid(id, 'id'),
      writeKey(key),
      inputBatchInput(body),
    );
  }

  @Post('periods/:id/inputs/sync')
  @RequireAppPermission('hr.payroll.inputs.import')
  syncInputs(
    @Param('appId') app: string,
    @Param('id') id: string,
    @CurrentTenantContext() ctx: TenantContext,
    @Headers('idempotency-key') key: unknown,
  ) {
    return this.payroll.syncFromSources(
      scope(app, ctx),
      uuid(id, 'id'),
      writeKey(key),
    );
  }

  @Post('periods/:id/inputs/complete')
  @RequireAppPermission('hr.payroll.inputs.import')
  completeInputs(
    @Param('appId') app: string,
    @Param('id') id: string,
    @CurrentTenantContext() ctx: TenantContext,
    @Headers('idempotency-key') key: unknown,
    @Body() body: unknown,
  ) {
    return this.payroll.completeSourceBatch(
      scope(app, ctx),
      uuid(id, 'id'),
      writeKey(key),
      completeSourceInput(body),
    );
  }

  // ---------- runs ----------

  @Post('periods/:id/runs')
  @RequireAppPermission('hr.payroll.runs.compute')
  compute(
    @Param('appId') app: string,
    @Param('id') id: string,
    @CurrentTenantContext() ctx: TenantContext,
    @Headers('idempotency-key') key: unknown,
    @Body() body: unknown,
  ) {
    return this.payroll.compute(
      scope(app, ctx),
      uuid(id, 'id'),
      writeKey(key),
      computeInput(body),
    );
  }

  @Get('runs/:id')
  @RequireAppPermission('hr.payroll.runs.read')
  run(
    @Param('appId') app: string,
    @Param('id') id: string,
    @CurrentTenantContext() ctx: TenantContext,
  ) {
    return this.payroll.run(scope(app, ctx), uuid(id, 'id'));
  }

  @Post('runs/:id/actions/submit')
  @HttpCode(200)
  @RequireAppPermission('hr.payroll.runs.submit')
  submit(
    @Param('appId') app: string,
    @Param('id') id: string,
    @CurrentTenantContext() ctx: TenantContext,
    @Headers('idempotency-key') key: unknown,
    @Body() body: unknown,
  ) {
    return this.payroll.submit(
      scope(app, ctx),
      uuid(id, 'id'),
      writeKey(key),
      versionInput(body).expectedVersion,
    );
  }

  @Post('runs/:id/actions/approve')
  @HttpCode(200)
  @RequireAppPermission('hr.payroll.runs.approve')
  approve(
    @Param('appId') app: string,
    @Param('id') id: string,
    @CurrentTenantContext() ctx: TenantContext,
    @Headers('idempotency-key') key: unknown,
    @Body() body: unknown,
  ) {
    return this.payroll.approve(
      scope(app, ctx),
      uuid(id, 'id'),
      writeKey(key),
      versionInput(body).expectedVersion,
    );
  }

  @Post('runs/:id/actions/reject')
  @HttpCode(200)
  @RequireAppPermission('hr.payroll.runs.reject')
  reject(
    @Param('appId') app: string,
    @Param('id') id: string,
    @CurrentTenantContext() ctx: TenantContext,
    @Headers('idempotency-key') key: unknown,
    @Body() body: unknown,
  ) {
    return this.payroll.reject(
      scope(app, ctx),
      uuid(id, 'id'),
      writeKey(key),
      rejectInput(body),
    );
  }

  // ---------- self service ----------

  /** Only the caller's own lines from approved runs are returned. */
  @Get('payslips/me')
  @RequireAppPermission('hr.payroll.payslips.read')
  myPayslips(
    @Param('appId') app: string,
    @CurrentTenantContext() ctx: TenantContext,
  ) {
    return this.payroll.myPayslips(scope(app, ctx));
  }
}
