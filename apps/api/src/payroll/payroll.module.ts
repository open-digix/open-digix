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

import { Module, NotImplementedException, OnModuleInit } from '@nestjs/common';
import { FeatureModuleModule } from '../feature-modules/feature-module.module';
import { FeatureModuleRegistry } from '../feature-modules/feature-module.registry';
import { IdentityModule } from '../identity/identity.module';
import { PayrollController } from './payroll.controller';
import { PayrollRepository } from './payroll.repository';
import { PayrollService } from './payroll.service';
import { PAYROLL_SOURCE, UnconnectedPayrollSource } from './payroll-sources';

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
    // Replaced by the Employee/Attendance adapter in the integration PR.
    { provide: PAYROLL_SOURCE, useClass: UnconnectedPayrollSource },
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
