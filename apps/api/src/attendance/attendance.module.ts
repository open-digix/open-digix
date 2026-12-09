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
import { HrEmployeeReadModule } from '../app-shares/hr-employee-read.module';
import { HrEmployeeReadService } from '../app-shares/hr-employee-read.service';
import { FeatureModuleModule } from '../feature-modules/feature-module.module';
import { FeatureModuleRegistry } from '../feature-modules/feature-module.registry';
import { C2EmployeeProjectionSource } from './attendance.c2-source';
import { AttendanceController } from './attendance.controller';
import { AttendanceRepository } from './attendance.repository';
import { AttendanceService } from './attendance.service';
import { AttendanceDailyController } from './attendance-daily.controller';
import { AttendanceDailyRepository } from './attendance-daily.repository';
import { AttendanceDailyService } from './attendance-daily.service';
import {
  EMPLOYEE_PROJECTION_SOURCE,
  EmployeeSourceAdapter,
} from './attendance.source';

/**
 * Registered only when the integration environment gate is explicitly on.
 */
@Module({
  imports: [HrEmployeeReadModule, FeatureModuleModule],
  controllers: [AttendanceController, AttendanceDailyController],
  providers: [
    AttendanceRepository,
    AttendanceService,
    AttendanceDailyRepository,
    AttendanceDailyService,
    EmployeeSourceAdapter,
    {
      provide: C2EmployeeProjectionSource,
      useFactory: (c2: HrEmployeeReadService) =>
        new C2EmployeeProjectionSource(c2),
      inject: [HrEmployeeReadService],
    },
    {
      provide: EMPLOYEE_PROJECTION_SOURCE,
      useExisting: C2EmployeeProjectionSource,
    },
  ],
  // Exported for AiModule (AI write executor, Phase 4 self-request only).
  exports: [AttendanceService],
})
export class AttendanceModule implements OnModuleInit {
  constructor(private readonly registry: FeatureModuleRegistry) {}

  onModuleInit(): void {
    this.registry.register({
      featureId: 'hr.attendance',
      version: 1,
      route: '/v1/apps/:appId/attendance',
      permissions: [
        'hr.attendance.shifts.create',
        'hr.attendance.shifts.read',
        'hr.attendance.assignments.create',
        'hr.attendance.assignments.read',
        'hr.attendance.assignments.read_self',
        'hr.attendance.assignments.read_team',
        'hr.attendance.assignments.change',
        'hr.attendance.calendar.manage',
        'hr.attendance.events.record_self',
        'hr.attendance.events.read_self',
        'hr.attendance.events.read',
        'hr.attendance.requests.create_self',
        'hr.attendance.requests.read',
        'hr.attendance.requests.submit',
        'hr.attendance.requests.approve',
        'hr.attendance.requests.reject',
        'hr.attendance.periods.create',
        'hr.attendance.periods.read',
        'hr.attendance.periods.review',
        'hr.attendance.periods.confirm',
        'hr.attendance.periods.reconcile',
      ],
      metric: 'hr.attendance.events.count',
      handler: () =>
        Promise.reject(
          new NotImplementedException('Use the scoped Attendance API routes.'),
        ),
    });
  }
}
