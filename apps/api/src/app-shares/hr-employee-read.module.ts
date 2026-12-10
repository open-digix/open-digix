/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { EmployeesModule } from '../employees/employees.module';
import { HrEmployeeReadController } from './hr-employee-read.controller';
import { HrEmployeeReadService } from './hr-employee-read.service';

@Module({
  imports: [IdentityModule, EmployeesModule],
  controllers: [HrEmployeeReadController],
  providers: [HrEmployeeReadService],
  exports: [HrEmployeeReadService],
})
export class HrEmployeeReadModule {}
