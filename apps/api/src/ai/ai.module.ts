import { Module } from '@nestjs/common';
import { Pool } from 'pg';
import { DATABASE_POOL, DatabaseModule } from '../database/database.module';
import { IdentityModule } from '../identity/identity.module';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import { StorageModule } from '../storage/storage.module';
import { StorageObjectService } from '../storage/storage-object.service';
import { loadAiConfig, type AiConfig } from './ai.config';
import { LocalAiAdapter } from './local-ai.adapter';
import { AiIndexRepository } from './ai-index.repository';
import { KnowledgeSourceReader } from './knowledge-source.reader';
import { KnowledgeIndexService } from './knowledge-index.service';
import { AiIndexWorker, indexPipeline } from './ai-index.worker';
import { DenySharedSourceResolver, SHARED_SOURCE_RESOLVER } from './ai.types';
import { requireDemoSafeSharedSourceResolver } from './stub-shared-source.resolver';

export const AI_CONFIG = Symbol('AI_CONFIG');

/** Provides B13a internals only. No ask/search/grant HTTP controllers, and no
 * automatic worker startup in the API process. AI-off needs no vector schema.
 */
@Module({
  imports: [DatabaseModule, IdentityModule, StorageModule],
  providers: [
    { provide: AI_CONFIG, useFactory: loadAiConfig },
    {
      provide: LocalAiAdapter,
      inject: [AI_CONFIG],
      useFactory: (config: AiConfig) => new LocalAiAdapter(config),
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
      provide: KnowledgeIndexService,
      inject: [
        AiIndexRepository,
        AppAuthorizationService,
        LocalAiAdapter,
        AI_CONFIG,
      ],
      useFactory: (
        repo: AiIndexRepository,
        auth: AppAuthorizationService,
        adapter: LocalAiAdapter,
        config: AiConfig,
      ) =>
        new KnowledgeIndexService(
          repo,
          auth,
          adapter.model,
          indexPipeline(config),
          config.maxSourceBytes,
        ),
    },
    {
      provide: AiIndexWorker,
      inject: [
        AiIndexRepository,
        KnowledgeSourceReader,
        LocalAiAdapter,
        AI_CONFIG,
      ],
      useFactory: (
        repo: AiIndexRepository,
        reader: KnowledgeSourceReader,
        adapter: LocalAiAdapter,
        config: AiConfig,
      ) => new AiIndexWorker(repo, reader, adapter, config),
    },
    {
      provide: SHARED_SOURCE_RESOLVER,
      useFactory: () =>
        requireDemoSafeSharedSourceResolver(new DenySharedSourceResolver()),
    },
  ],
  exports: [
    AI_CONFIG,
    LocalAiAdapter,
    AiIndexRepository,
    KnowledgeIndexService,
    SHARED_SOURCE_RESOLVER,
  ],
})
export class AiModule {}
