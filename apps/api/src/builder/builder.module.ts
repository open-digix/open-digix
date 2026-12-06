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
import { IdentityModule } from '../identity/identity.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ValidatorModule } from '../validator/validator.module';
import { IdempotencyModule } from '../idempotency/idempotency.module';
import { BuilderApplicationController } from './builder-application.controller';
import { BuilderApplicationRepository } from './builder-application.repository';
import { BuilderApplicationService } from './builder-application.service';
import { BuilderDraftController } from './builder-draft.controller';
import { BuilderDraftRepository } from './builder-draft.repository';
import { BuilderDraftService } from './builder-draft.service';
import { BuilderManifestSchemaValidator } from './builder-manifest-schema.validator';
import { BuilderSemanticValidator } from './builder-semantic.validator';
import { BuilderSourceController } from './builder-source.controller';
import { BuilderSourceNormalizer } from './builder-source.normalizer';
import { BuilderSourceRepository } from './builder-source.repository';
import { BuilderSourceService } from './builder-source.service';
import { BuilderPublishContextService } from './builder-publish-context.service';
import { BuilderWorkflowCompiler } from './builder-workflow.compiler';
import { WorkflowModule } from '../workflow/workflow.module';
import { StorageModule } from '../storage/storage.module';
import { BuilderAiSourceController } from './builder-ai-source.controller';
import { BuilderAiSourceRepository } from './builder-ai-source.repository';
import { BuilderAiSourceService } from './builder-ai-source.service';

@Module({
  imports: [
    IdentityModule,
    CatalogModule,
    ValidatorModule,
    IdempotencyModule,
    WorkflowModule,
    StorageModule,
  ],
  controllers: [
    BuilderApplicationController,
    BuilderSourceController,
    BuilderAiSourceController,
    BuilderDraftController,
  ],
  providers: [
    BuilderApplicationRepository,
    BuilderApplicationService,
    BuilderSourceRepository,
    BuilderSourceService,
    BuilderDraftRepository,
    BuilderDraftService,
    BuilderSourceNormalizer,
    BuilderManifestSchemaValidator,
    BuilderSemanticValidator,
    BuilderPublishContextService,
    BuilderWorkflowCompiler,
    BuilderAiSourceRepository,
    BuilderAiSourceService,
  ],
  exports: [
    BuilderApplicationService,
    BuilderSourceService,
    BuilderDraftService,
    BuilderPublishContextService,
    BuilderAiSourceService,
  ],
})
export class BuilderModule {}
