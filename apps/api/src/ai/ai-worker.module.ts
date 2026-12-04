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
      ],
      useFactory: (
        repo: AiIndexRepository,
        reader: KnowledgeSourceReader,
        adapter: ThirdPartyAiAdapter,
        config: AiConfig,
      ) => new AiIndexWorker(repo, reader, adapter, config),
    },
  ],
  exports: [AiIndexWorker],
})
export class AiWorkerModule {}
