/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Module, NotImplementedException, OnModuleInit } from '@nestjs/common';
import { FeatureModuleModule } from '../feature-modules/feature-module.module';
import { FeatureModuleRegistry } from '../feature-modules/feature-module.registry';
import { IdentityModule } from '../identity/identity.module';
import { PayrollController } from './payroll.controller';
import { PayrollRepository } from './payroll.repository';
import { PayrollService } from './payroll.service';
import { PAYROLL_SOURCE } from './payroll-sources';
import { ConnectedPayrollSource } from './connected-payroll-source';

export const PAYROLL_PERMISSIONS = [
  'hr.payroll.rules.read',
  'hr.payroll.rules.create',
  'hr.payroll.rules.approve',
  'hr.payroll.periods.read',
  'hr.payroll.periods.create',
  'hr.payroll.inputs.read',
  'hr.payroll.inputs.import',
  'hr.payroll.runs.read',
  'hr.payroll.runs.compute',
  'hr.payroll.runs.submit',
  'hr.payroll.runs.approve',
  'hr.payroll.runs.reject',
  'hr.payroll.payslips.read',
] as const;

@Module({
  imports: [FeatureModuleModule, IdentityModule],
  controllers: [PayrollController],
  providers: [
    PayrollRepository,
    PayrollService,
    ConnectedPayrollSource,
    { provide: PAYROLL_SOURCE, useExisting: ConnectedPayrollSource },
  ],
  // Exported for AiModule (AI write executor, Phase 4 period/compute only).
  exports: [PayrollService],
})
export class PayrollModule implements OnModuleInit {
  constructor(private readonly registry: FeatureModuleRegistry) {}

  onModuleInit(): void {
    this.registry.register({
      featureId: 'hr.payroll',
      version: 1,
      route: '/v1/apps/:appId/payroll',
      permissions: [...PAYROLL_PERMISSIONS],
      metric: 'hr.payroll.runs.count',
      handler: () =>
        Promise.reject(
          new NotImplementedException('Use the scoped payroll API routes.'),
        ),
    });
  }
}
