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

@Module({
  imports: [
    IdentityModule,
    CatalogModule,
    ValidatorModule,
    IdempotencyModule,
    WorkflowModule,
  ],
  controllers: [
    BuilderApplicationController,
    BuilderSourceController,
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
  ],
  exports: [
    BuilderApplicationService,
    BuilderSourceService,
    BuilderDraftService,
    BuilderPublishContextService,
  ],
})
export class BuilderModule {}
