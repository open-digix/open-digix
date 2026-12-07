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
import { IdempotencyModule } from '../idempotency/idempotency.module';
import { IdentityModule } from '../identity/identity.module';
import { OptimisticVersionModule } from '../versioning/optimistic-version.module';
import { WorkflowModule } from '../workflow/workflow.module';
import { PurchaseRequestWorkflowRepository } from './purchase-request-workflow.repository';
import { PurchaseRequestWorkflowService } from './purchase-request-workflow.service';
import { PurchaseRequestsController } from './purchase-requests.controller';
import { PurchaseRequestTasksController } from './purchase-request-tasks.controller';
import { PurchaseRequestsRepository } from './purchase-requests.repository';
import { PurchaseRequestsService } from './purchase-requests.service';

@Module({
  imports: [
    IdentityModule,
    IdempotencyModule,
    OptimisticVersionModule,
    WorkflowModule,
  ],
  controllers: [PurchaseRequestsController, PurchaseRequestTasksController],
  providers: [
    PurchaseRequestsRepository,
    PurchaseRequestsService,
    PurchaseRequestWorkflowRepository,
    PurchaseRequestWorkflowService,
  ],
  // Exported for AiModule (AI write executor, Phase 2 draft only).
  exports: [PurchaseRequestsService],
})
export class PurchaseRequestsModule {}
