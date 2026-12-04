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
import { WorkflowClient } from './workflow.client';
import { loadWorkflowConfig } from './workflow.config';
import { WORKFLOW_CONFIG } from './workflow.constants';
import { WorkflowDeploymentService } from './workflow-deployment.service';
import { WorkflowRuntimeService } from './workflow-runtime.service';
import { WorkflowTaskService } from './workflow-task.service';

@Module({
  providers: [
    {
      provide: WORKFLOW_CONFIG,
      useFactory: loadWorkflowConfig,
    },
    WorkflowClient,
    WorkflowDeploymentService,
    WorkflowRuntimeService,
    WorkflowTaskService,
  ],
  exports: [
    WORKFLOW_CONFIG,
    WorkflowClient,
    WorkflowDeploymentService,
    WorkflowRuntimeService,
    WorkflowTaskService,
  ],
})
export class WorkflowModule {}
