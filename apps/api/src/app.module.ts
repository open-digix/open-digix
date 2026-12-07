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

import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthModule } from './auth/auth.module';
import { AuditModule } from './audit/audit.module';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { BuilderModule } from './builder/builder.module';
import { CatalogModule } from './catalog/catalog.module';
import { DatabaseModule } from './database/database.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';
import { IdempotencyModule } from './idempotency/idempotency.module';
import { InventoryModule } from './inventory/inventory.module';
import { IdentityModule } from './identity/identity.module';
import { AppPermissionGuard } from './identity/app-permission.guard';
import { RolesGuard } from './identity/roles.guard';
import { TenantContextGuard } from './identity/tenant-context.guard';
import { OnboardingModule } from './onboarding/onboarding.module';
import { StorageModule } from './storage/storage.module';
import { OptimisticVersionModule } from './versioning/optimistic-version.module';
import { FeatureModuleModule } from './feature-modules/feature-module.module';
import { CrmModule } from './crm/crm.module';
import { WorkflowModule } from './workflow/workflow.module';
import { AiModule } from './ai/ai.module';
import { MaterialsModule } from './materials/materials.module';
import { PurchaseRequestsModule } from './purchase-requests/purchase-requests.module';
import { RuntimeModule } from './runtime/runtime.module';
import { AppShareModule } from './app-shares/app-share.module';
import { TenantMemberModule } from './tenant-members/tenant-member.module';
import { EmployeesModule } from './employees/employees.module';
import { AttendanceModule } from './attendance/attendance.module';
import { attendanceRuntimeEnabled } from './attendance/attendance.integration-gate';
import { PayrollModule } from './payroll/payroll.module';

const enabledAttendanceModules = attendanceRuntimeEnabled()
  ? [AttendanceModule]
  : [];

@Module({
  imports: [
    DatabaseModule,
    AuditModule,
    AuthModule,
    IdentityModule,
    IdempotencyModule,
    InventoryModule,
    OnboardingModule,
    TenantMemberModule,
    BuilderModule,
    CatalogModule,
    StorageModule,
    OptimisticVersionModule,
    FeatureModuleModule,
    CrmModule,
    WorkflowModule,
    AiModule,
    MaterialsModule,
    PurchaseRequestsModule,
    RuntimeModule,
    AppShareModule,
    EmployeesModule,
    ...enabledAttendanceModules,
    PayrollModule,
  ],
  controllers: [AppController, HealthController],
  providers: [
    AppService,
    HealthService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: TenantContextGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: AppPermissionGuard },
  ],
})
export class AppModule {}
