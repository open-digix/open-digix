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
import { IdempotencyModule } from '../idempotency/idempotency.module';
import { IdentityModule } from '../identity/identity.module';
import { TenantMemberModule } from '../tenant-members/tenant-member.module';
import { OptimisticVersionModule } from '../versioning/optimistic-version.module';
import { EmployeesController } from './employees.controller';
import { EmployeesRepository } from './employees.repository';
import { EmployeesService } from './employees.service';
import { StorageModule } from '../storage/storage.module';
import { EmployeeImportController } from './employee-import.controller';
import { EmployeeImportService } from './employee-import.service';

@Module({
  imports: [
    IdentityModule,
    TenantMemberModule,
    IdempotencyModule,
    OptimisticVersionModule,
    FeatureModuleModule,
    StorageModule,
  ],
  controllers: [EmployeeImportController, EmployeesController],
  providers: [EmployeesRepository, EmployeesService, EmployeeImportService],
  exports: [EmployeesService],
})
export class EmployeesModule implements OnModuleInit {
  constructor(private readonly registry: FeatureModuleRegistry) {}

  onModuleInit(): void {
    this.registry.register({
      featureId: 'hr.employees',
      version: 1,
      route: '/v1/apps/:appId/employees',
      permissions: [
        'hr.employees.employees.create',
        'hr.employees.employees.read',
        'hr.employees.employees.update',
        'hr.employees.employees.link_account',
        'hr.employees.employees.delete',
      ],
      metric: 'hr.employees.count',
      handler: () =>
        Promise.reject(
          new NotImplementedException('Use the scoped Employee API routes.'),
        ),
    });
  }
}
