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
import { Pool } from 'pg';
import { DATABASE_POOL, DatabaseModule } from '../database/database.module';
import { IdentityModule } from '../identity/identity.module';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import { StorageModule } from '../storage/storage.module';
import { StorageObjectService } from '../storage/storage-object.service';
import { AI_CONFIG, loadAiConfig, type AiConfig } from './ai.config';
import { ThirdPartyAiAdapter } from './third-party-ai.adapter';
import { AiIndexRepository } from './ai-index.repository';
import { KnowledgeSourceReader } from './knowledge-source.reader';
import { KnowledgeIndexService } from './knowledge-index.service';
import { AiIndexWorker, indexPipeline } from './ai-index.worker';
import { SHARED_SOURCE_RESOLVER, type SharedSourceResolver } from './ai.types';
import { requireDemoSafeSharedSourceResolver } from './stub-shared-source.resolver';
import { StoredFileRepository } from '../storage/stored-file.repository';
import { AuditModule } from '../audit/audit.module';
import { AuditService } from '../audit/audit.service';
import { OwnSourceAccess } from './own-source-access';
import { AiAskService } from './ai-ask.service';
import { AiController } from './ai.controller';
import { AiSuggestionService } from './ai-suggestion.service';
import { BuilderModule } from '../builder/builder.module';
import { BuilderAiSourceService } from '../builder/builder-ai-source.service';
import { BuilderDraftService } from '../builder/builder-draft.service';
import { BuilderPublishContextService } from '../builder/builder-publish-context.service';
import { CatalogModule } from '../catalog/catalog.module';
import { CatalogService } from '../catalog/catalog.service';
import { ValidatorModule } from '../validator/validator.module';
import { AppV2Validator } from '../validator/app-v2.validator';
import { AiSourceGrantRepository } from './ai-source-grant.repository';
import { SharedSourceResolverService } from './shared-source.resolver';
import { IdempotencyModule } from '../idempotency/idempotency.module';
import { AppShareModule } from '../app-shares/app-share.module';
import { AiSourceController } from './ai-source.controller';
import { AiSourceService } from './ai-source.service';
import { RuntimeAiContextProvider } from './runtime-ai-context.provider';
import { AiConversationRepository } from './ai-conversation.repository';
import { AiEgressPolicyRepository } from './ai-egress-policy.repository';
import { AiEgressPolicyService } from './ai-egress-policy.service';
import { CrmModule } from '../crm/crm.module';
import { EmployeesModule } from '../employees/employees.module';
import { InventoryModule } from '../inventory/inventory.module';
import { MaterialsModule } from '../materials/materials.module';
import { PurchaseRequestsModule } from '../purchase-requests/purchase-requests.module';
import { PayrollModule } from '../payroll/payroll.module';
import { AiActionController } from './ai-action.controller';
import { AiActionExecutorService } from './ai-action-executor.service';
import { AiActionPlannerService } from './ai-action-planner.service';
import { AiActionProposalRepository } from './ai-action-proposal.repository';
import { AiWriteIntentService } from './ai-write-intent.service';

export { AI_CONFIG } from './ai.config';

/** AI-off needs no vector schema; no automatic worker startup in the API.
 */
@Module({
  imports: [
    DatabaseModule,
    AuditModule,
    IdentityModule,
    StorageModule,
    BuilderModule,
    CatalogModule,
    ValidatorModule,
    IdempotencyModule,
    AppShareModule,
    CrmModule,
    MaterialsModule,
    EmployeesModule,
    PurchaseRequestsModule,
    InventoryModule,
    PayrollModule,
    // AttendanceModule is intentionally NOT imported: AppModule only
    // imports it when the integration gate is on. The planner and
    // executor inject AttendanceService with @Optional() instead.
    // PayrollModule IS imported here (it exports PayrollService for
    // AiModule, PR #235): without it the @Optional() payroll injection
    // stays null and payroll tools fail with AI_WRITE_UNAVAILABLE.
  ],
  controllers: [AiController, AiSourceController, AiActionController],
  providers: [
    // Unified AI write proposal system (plan sections 3-6). It replaces
    // the gateway branch's token-based AiActionService.
    {
      provide: AiActionProposalRepository,
      inject: [DATABASE_POOL],
      useFactory: (pool: Pool) => new AiActionProposalRepository(pool),
    },
    AiWriteIntentService,
    AiActionPlannerService,
    AiActionExecutorService,
    { provide: AI_CONFIG, useFactory: loadAiConfig },
    {
      provide: ThirdPartyAiAdapter,
      inject: [AI_CONFIG],
      useFactory: (config: AiConfig) => new ThirdPartyAiAdapter(config),
    },
    {
      provide: AiIndexRepository,
      inject: [DATABASE_POOL],
      useFactory: (pool: Pool) => new AiIndexRepository(pool),
    },
    {
      provide: AiConversationRepository,
      inject: [DATABASE_POOL],
      useFactory: (pool: Pool) => new AiConversationRepository(pool),
    },
    {
      provide: AiEgressPolicyRepository,
      inject: [DATABASE_POOL],
      useFactory: (pool: Pool) => new AiEgressPolicyRepository(pool),
    },
    {
      provide: AiEgressPolicyService,
      inject: [AiEgressPolicyRepository, AI_CONFIG],
      useFactory: (repository: AiEgressPolicyRepository, config: AiConfig) =>
        new AiEgressPolicyService(repository, config),
    },
    {
      provide: AiSourceGrantRepository,
      inject: [DATABASE_POOL],
      useFactory: (pool: Pool) => new AiSourceGrantRepository(pool),
    },
    {
      provide: KnowledgeSourceReader,
      inject: [
        DATABASE_POOL,
        AppAuthorizationService,
        StorageObjectService,
        AI_CONFIG,
      ],
      useFactory: (
        pool: Pool,
        auth: AppAuthorizationService,
        objects: StorageObjectService,
        config: AiConfig,
      ) =>
        new KnowledgeSourceReader(
          pool,
          auth,
          objects,
          config.maxSourceBytes,
          config.timeoutMs,
        ),
    },
    AiSourceService,
    {
      provide: KnowledgeIndexService,
      inject: [
        AiIndexRepository,
        AppAuthorizationService,
        ThirdPartyAiAdapter,
        AI_CONFIG,
        AiEgressPolicyService,
      ],
      useFactory: (
        repo: AiIndexRepository,
        auth: AppAuthorizationService,
        adapter: ThirdPartyAiAdapter,
        config: AiConfig,
        egressPolicy: AiEgressPolicyService,
      ) =>
        new KnowledgeIndexService(
          repo,
          auth,
          adapter.model,
          indexPipeline(config),
          config.maxSourceBytes,
          egressPolicy,
        ),
    },
    {
      provide: AiIndexWorker,
      inject: [
        AiIndexRepository,
        KnowledgeSourceReader,
        ThirdPartyAiAdapter,
        AI_CONFIG,
        AiEgressPolicyService,
      ],
      useFactory: (
        repo: AiIndexRepository,
        reader: KnowledgeSourceReader,
        adapter: ThirdPartyAiAdapter,
        config: AiConfig,
        egressPolicy: AiEgressPolicyService,
      ) => new AiIndexWorker(repo, reader, adapter, config, egressPolicy),
    },
    {
      provide: SHARED_SOURCE_RESOLVER,
      inject: [AiSourceGrantRepository],
      useFactory: (repository: AiSourceGrantRepository) =>
        requireDemoSafeSharedSourceResolver(
          new SharedSourceResolverService(repository),
        ),
    },
    {
      provide: OwnSourceAccess,
      inject: [
        AppAuthorizationService,
        StoredFileRepository,
        AiIndexRepository,
      ],
      useFactory: (
        auth: AppAuthorizationService,
        files: StoredFileRepository,
        index: AiIndexRepository,
      ) => new OwnSourceAccess(auth, files, index),
    },
    {
      provide: RuntimeAiContextProvider,
      inject: [DATABASE_POOL, AppAuthorizationService, CatalogService],
      useFactory: (
        pool: Pool,
        auth: AppAuthorizationService,
        catalog: CatalogService,
      ) => new RuntimeAiContextProvider(pool, auth, undefined, catalog),
    },
    {
      provide: AiAskService,
      inject: [
        AppAuthorizationService,
        AiIndexRepository,
        OwnSourceAccess,
        ThirdPartyAiAdapter,
        SHARED_SOURCE_RESOLVER,
        RuntimeAiContextProvider,
        AuditService,
        AI_CONFIG,
        AiConversationRepository,
        AiEgressPolicyService,
      ],
      useFactory: (
        auth: AppAuthorizationService,
        index: AiIndexRepository,
        access: OwnSourceAccess,
        model: ThirdPartyAiAdapter,
        shared: SharedSourceResolver,
        runtime: RuntimeAiContextProvider,
        audit: AuditService,
        config: AiConfig,
        conversations: AiConversationRepository,
        egressPolicy: AiEgressPolicyService,
      ) =>
        new AiAskService(
          auth,
          index,
          access,
          model,
          shared,
          runtime,
          audit,
          config,
          conversations,
          egressPolicy,
        ),
    },
    {
      provide: AiSuggestionService,
      inject: [
        AppAuthorizationService,
        BuilderDraftService,
        ThirdPartyAiAdapter,
        AppV2Validator,
        CatalogService,
        BuilderPublishContextService,
        AuditService,
        AI_CONFIG,
        AiEgressPolicyService,
        BuilderAiSourceService,
      ],
      useFactory: (
        auth: AppAuthorizationService,
        drafts: BuilderDraftService,
        model: ThirdPartyAiAdapter,
        validator: AppV2Validator,
        catalog: CatalogService,
        context: BuilderPublishContextService,
        audit: AuditService,
        config: AiConfig,
        egressPolicy: AiEgressPolicyService,
        builderSources: BuilderAiSourceService,
      ) =>
        new AiSuggestionService(
          auth,
          drafts,
          model,
          validator,
          catalog,
          context,
          audit,
          config,
          egressPolicy,
          builderSources,
        ),
    },
  ],
  exports: [
    AI_CONFIG,
    ThirdPartyAiAdapter,
    AiIndexRepository,
    KnowledgeIndexService,
    SHARED_SOURCE_RESOLVER,
    AiSourceService,
    AiConversationRepository,
    AiEgressPolicyService,
  ],
})
export class AiModule {}
