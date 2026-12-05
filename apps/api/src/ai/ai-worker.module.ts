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
import { AuditModule } from '../audit/audit.module';
import { AI_CONFIG, loadAiConfig, type AiConfig } from './ai.config';
import { ThirdPartyAiAdapter } from './third-party-ai.adapter';
import { AiIndexRepository } from './ai-index.repository';
import { KnowledgeSourceReader } from './knowledge-source.reader';
import { AiIndexWorker } from './ai-index.worker';
import { AiEgressPolicyRepository } from './ai-egress-policy.repository';
import { AiEgressPolicyService } from './ai-egress-policy.service';

// Indexing needs database, source authorization and storage, not the API's
// builder/workflow/Keycloak-admin graph or its unrelated deployment secrets.
@Module({
  imports: [DatabaseModule, AuditModule, IdentityModule, StorageModule],
  providers: [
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
  ],
  exports: [AiIndexWorker],
})
export class AiWorkerModule {}
