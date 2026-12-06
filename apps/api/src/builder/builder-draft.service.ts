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

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CatalogService } from '../catalog/catalog.service';
import {
  AppV2Validator,
  normalizeAppV2Ui,
  type AppV2Definition,
  type AppV2Issue,
} from '../validator/app-v2.validator';
import { builderJsonChecksum } from './builder-checksum';
import {
  BuilderDraftRepository,
  BuilderReconciliationConflictError,
  BuilderPublishedVersionError,
  BuilderPublishConflictError,
  BuilderVersionConflictError,
  type DraftDetailsRecord,
  type PublishedDraftResult,
  type SavedNormalizedDraftResult,
} from './builder-draft.repository';
import { BuilderManifestSchemaValidator } from './builder-manifest-schema.validator';
import { BuilderSemanticValidator } from './builder-semantic.validator';
import { BuilderSourceNormalizer } from './builder-source.normalizer';
import type {
  BuilderApplicationDefinitionV1,
  BuilderDesignMetadata,
  BuilderOpenIssue,
  BuilderSourceMapping,
  BuilderValidationResult,
} from './builder.types';
import type { PreviewDraftInput } from './preview-draft.input';
import { BuilderPublishContextService } from './builder-publish-context.service';
import {
  BuilderWorkflowCompiler,
  UnsupportedBuilderWorkflowError,
} from './builder-workflow.compiler';
import {
  WorkflowDeploymentService,
  type WorkflowDeployment,
} from '../workflow/workflow-deployment.service';
import { WorkflowRequestError } from '../workflow/workflow.client';

export interface NormalizeDraftCommand {
  readonly tenantId: string;
  readonly tenantSlug: string;
  readonly applicationId: string;
  readonly version: number;
  readonly createdByMembershipId: string;
  readonly sourceRevisionId?: string;
}

export interface PatchDraftCommand {
  readonly tenantId: string;
  readonly applicationId: string;
  readonly version: number;
  readonly lockVersion: number;
  readonly createdByMembershipId: string;
  readonly definition: BuilderApplicationDefinitionV1 | Record<string, unknown>;
  readonly designMetadata?: BuilderDesignMetadata;
}

export interface PatchDraftResult extends SavedNormalizedDraftResult {
  /** Semantic draft issues are persisted so Builder AI can repair them. */
  readonly validationIssues: readonly AppV2Issue[];
}

export interface NormalizedDraftResult {
  readonly revisionId: string;
  readonly revisionNo: number;
  readonly lockVersion: number;
  readonly snapshotChecksum: string;
  readonly definition: BuilderApplicationDefinitionV1;
  readonly sourceMappings: readonly BuilderSourceMapping[];
  readonly openIssues: readonly BuilderOpenIssue[];
  readonly createdAt: Date;
}

export interface PreviewDraftResult {
  readonly appId: string;
  readonly version: number;
  readonly mode: 'preview';
  readonly roleId: string;
  readonly viewport: PreviewDraftInput['viewport'];
  readonly snapshotChecksum: string;
  readonly snapshot: {
    readonly schemaVersion: '2.5';
    readonly name: string;
    readonly features: readonly { id: string; version: number }[];
    readonly pages: readonly Record<string, unknown>[];
  };
  readonly sampleData: {
    readonly label: 'Dữ liệu thử - chỉ xem';
    readonly readOnly: true;
    readonly records: readonly [];
  };
}

export interface PublishDraftCommand {
  readonly tenantId: string;
  readonly applicationId: string;
  readonly version: number;
  readonly expectedChecksum: string;
  readonly lockVersion: number;
}

export interface ReconcilePublishCommand {
  readonly tenantId: string;
  readonly applicationId: string;
  readonly version: number;
}

export interface PublishValidationResult {
  readonly appId: string;
  readonly version: number;
  readonly versionId: string;
  readonly lockVersion: number;
  readonly snapshotChecksum: string;
  readonly definition: AppV2Definition;
}

@Injectable()
export class BuilderDraftService {
  constructor(
    private readonly repository: BuilderDraftRepository,
    private readonly normalizer: BuilderSourceNormalizer,
    private readonly schemaValidator: BuilderManifestSchemaValidator,
    private readonly semanticValidator: BuilderSemanticValidator,
    private readonly appV2Validator: AppV2Validator,
    private readonly catalog: CatalogService,
    private readonly publishContext: BuilderPublishContextService,
    private readonly workflowCompiler: BuilderWorkflowCompiler,
    private readonly workflowDeployment: WorkflowDeploymentService,
  ) {}

  async getDraft(
    tenantId: string,
    applicationId: string,
    version: number,
  ): Promise<DraftDetailsRecord> {
    const draft = await this.repository.findDraftDetails(
      tenantId,
      applicationId,
      version,
    );

    if (!draft) {
      throw new NotFoundException({
        error: {
          code: 'APP_NOT_FOUND',
          message: 'Application draft was not found in the active tenant.',
        },
      });
    }

    return draft;
  }

  async normalizeDraft(
    command: NormalizeDraftCommand,
  ): Promise<NormalizedDraftResult> {
    const appVersion = await this.repository.findApplicationVersion(
      command.tenantId,
      command.applicationId,
      command.version,
    );

    if (!appVersion) {
      throw new NotFoundException({
        error: {
          code: 'APP_NOT_FOUND',
          message: 'Application or version was not found in the active tenant.',
        },
      });
    }

    if (
      !['draft', 'active'].includes(appVersion.appStatus) ||
      appVersion.versionStatus !== 'draft'
    ) {
      throw new BadRequestException({
        error: {
          code: 'CANNOT_NORMALIZE_NON_DRAFT',
          message: 'Only draft application versions can be normalized.',
        },
      });
    }

    const sourceRevision = await this.repository.findSourceRevision(
      command.tenantId,
      command.applicationId,
      command.sourceRevisionId,
    );

    if (!sourceRevision) {
      throw new BadRequestException({
        error: {
          code: 'SOURCE_REVISION_NOT_FOUND',
          message: 'No source revision found to normalize.',
        },
      });
    }

    const normalized = this.normalizer.normalize({
      appId: appVersion.appKey,
      tenantId: command.tenantSlug,
      version: appVersion.version,
      name: appVersion.appName,
      sourceRevisionId: sourceRevision.id,
      sections: sourceRevision.sections,
      segments: sourceRevision.segments,
    });

    const snapshotChecksum = builderJsonChecksum(normalized.definition);

    const saved: SavedNormalizedDraftResult =
      await this.repository.saveNormalizedDraft({
        tenantId: command.tenantId,
        applicationId: command.applicationId,
        applicationVersionId: appVersion.versionId,
        version: appVersion.version,
        sourceRevisionId: sourceRevision.id,
        definition: normalized.definition,
        sourceMappings: normalized.sourceMappings,
        openIssues: normalized.openIssues,
        snapshotChecksum,
        createdByMembershipId: command.createdByMembershipId,
      });

    return {
      revisionId: saved.revisionId,
      revisionNo: saved.revisionNo,
      lockVersion: saved.lockVersion,
      snapshotChecksum: saved.snapshotChecksum,
      definition: normalized.definition,
      sourceMappings: normalized.sourceMappings,
      openIssues: normalized.openIssues,
      createdAt: saved.createdAt,
    };
  }

  async patchDraft(command: PatchDraftCommand): Promise<PatchDraftResult> {
    const appVersion = await this.repository.findApplicationVersion(
      command.tenantId,
      command.applicationId,
      command.version,
    );

    if (!appVersion) {
      throw new NotFoundException({
        error: {
          code: 'APP_NOT_FOUND',
          message: 'Application draft was not found in the active tenant.',
        },
      });
    }

    if (
      !['draft', 'active'].includes(appVersion.appStatus) ||
      appVersion.versionStatus !== 'draft'
    ) {
      throw new BadRequestException({
        error: {
          code: 'CANNOT_EDIT_NON_DRAFT',
          message: 'Only draft application versions can be edited.',
        },
      });
    }

    let validationIssues: readonly AppV2Issue[] = [];
    if (appVersion.schemaVersion === '2.5') {
      validationIssues = this.validateV25Draft(
        command.definition,
        command.tenantId,
        command.applicationId,
        command.version,
        appVersion.pinnedCatalogVersion,
      );
    }

    const snapshotChecksum = builderJsonChecksum(command.definition);
    const metadata = {
      sourceMappings: command.designMetadata?.sourceMappings ?? [],
      openIssues: validationIssues.map((issue) => ({
        code: issue.code,
        targetId: issue.path,
        message: issue.message,
        blocking: true,
      })),
    };

    try {
      const saved = await this.repository.updateDraftRevision({
        tenantId: command.tenantId,
        applicationId: command.applicationId,
        applicationVersionId: appVersion.versionId,
        version: command.version,
        lockVersion: command.lockVersion,
        definition: command.definition,
        sourceMappings: metadata.sourceMappings ?? [],
        openIssues: metadata.openIssues ?? [],
        snapshotChecksum,
        createdByMembershipId: command.createdByMembershipId,
      });
      return { ...saved, validationIssues };
    } catch (error) {
      if (error instanceof BuilderVersionConflictError) {
        throw new ConflictException({
          error: {
            code: 'VERSION_CONFLICT',
            message:
              'The draft has been modified by another change. Please reload.',
          },
        });
      }
      throw error;
    }
  }

  private validateV25Draft(
    definition: BuilderApplicationDefinitionV1 | Record<string, unknown>,
    tenantId: string,
    applicationId: string,
    version: number,
    pinnedCatalogVersion: string | null,
  ): readonly AppV2Issue[] {
    const value = definition as Record<string, unknown>;
    const scopeIssues: AppV2Issue[] = [];
    const catalog = this.catalog.getFeatures();
    if (value.tenantId !== tenantId) {
      scopeIssues.push({
        code: 'SCOPE_MISMATCH',
        path: '/tenantId',
        message: 'Definition tenantId must match the verified tenant context.',
      });
    }
    if (value.appId !== applicationId) {
      scopeIssues.push({
        code: 'SCOPE_MISMATCH',
        path: '/appId',
        message: 'Definition appId must match the route application.',
      });
    }
    if (value.version !== version) {
      scopeIssues.push({
        code: 'SCOPE_MISMATCH',
        path: '/version',
        message: 'Definition version must match the route version.',
      });
    }
    if (
      !pinnedCatalogVersion ||
      pinnedCatalogVersion !== catalog.catalogVersion
    ) {
      scopeIssues.push({
        code: 'CATALOG_VERSION_MISMATCH',
        path: '/features',
        message: 'The draft catalog pin is not available on the server.',
      });
    }

    const result = this.appV2Validator.validate(value, {
      target: 'draft',
      catalog,
      ...this.publishContext.getContext(),
    });
    const issues = [...scopeIssues, ...result.issues];
    const schemaIssues = result.issues.filter((issue) =>
      ['SCHEMA_VALIDATION_ERROR', 'PUBLISH_CONTEXT_INCOMPLETE'].includes(
        issue.code,
      ),
    );
    if (schemaIssues.length > 0 || scopeIssues.length > 0) {
      throw new UnprocessableEntityException({
        error: {
          code: 'DRAFT_VALIDATION_FAILED',
          message: 'Draft definition is invalid for the selected application.',
          issues,
        },
      });
    }
    return result.issues;
  }

  async validateDraft(
    tenantId: string,
    applicationId: string,
    version: number,
    definitionOverride?:
      BuilderApplicationDefinitionV1 | Record<string, unknown>,
  ): Promise<BuilderValidationResult> {
    const draft = await this.getDraft(tenantId, applicationId, version);
    const definition = definitionOverride ?? draft.definition;
    const snapshotChecksum = definitionOverride
      ? builderJsonChecksum(definitionOverride)
      : draft.snapshotChecksum;

    if (draft.schemaVersion === '2.5') {
      const result = this.appV2Validator.validate(definition, {
        target: 'draft',
        scope: { tenantId, appId: applicationId, version },
        catalog: this.catalog.getFeatures(),
        ...this.publishContext.getContext(),
      });
      return {
        valid: result.valid,
        snapshotChecksum,
        issues: result.issues.map((issue) => ({
          severity: 'error' as const,
          code: issue.code,
          path: issue.path,
          message: issue.message,
        })),
      };
    }

    const schemaResult = this.schemaValidator.validate(definition);
    if (!schemaResult.valid) {
      return {
        valid: false,
        snapshotChecksum,
        issues: schemaResult.issues,
      };
    }

    const semanticResult = this.semanticValidator.validate(
      schemaResult.definition,
    );
    return {
      valid: semanticResult.valid,
      snapshotChecksum,
      issues: semanticResult.issues,
    };
  }

  async previewDraft(
    tenantId: string,
    applicationId: string,
    version: number,
    input: PreviewDraftInput,
  ): Promise<PreviewDraftResult> {
    const draft = await this.getDraft(tenantId, applicationId, version);

    if (draft.schemaVersion !== '2.5') {
      throw new BadRequestException({
        error: {
          code: 'PREVIEW_NOT_SUPPORTED',
          message: 'Preview is available for Builder v2.5 drafts only.',
        },
      });
    }

    const definition = draft.definition as unknown as AppV2Definition;
    const validation = this.appV2Validator.validate(definition, {
      target: 'draft',
      scope: { tenantId, appId: applicationId, version },
      catalog: this.catalog.getFeatures(),
      ...this.publishContext.getContext(),
    });

    if (!validation.valid) {
      throw new UnprocessableEntityException({
        error: {
          code: 'DRAFT_VALIDATION_FAILED',
          message: 'Draft must be valid before it can be previewed.',
          issues: validation.issues,
        },
      });
    }

    const role = definition.roles.find(
      (candidate) => candidate.id === input.roleId,
    );
    if (!role) {
      throw new BadRequestException({
        error: {
          code: 'PREVIEW_ROLE_NOT_FOUND',
          message: `Role '${input.roleId}' is not defined by this draft.`,
        },
      });
    }

    const catalog = this.catalog.getFeatures();
    const features = new Map(
      catalog.features.map((feature) => [feature.id, feature]),
    );
    const selected = new Map(
      definition.features.map((feature) => [feature.id, feature]),
    );
    const permissions = new Set(role.permissions);
    const normalized = normalizeAppV2Ui(definition);
    const pages = normalized.pages
      .filter(
        (page) =>
          !page.hidden && isVisibleToRole(page.visibleToRoles, input.roleId),
      )
      .map((page) => ({
        ...page,
        components: page.components.filter(
          (component) =>
            !component.hidden &&
            isVisibleToRole(component.visibleToRoles, input.roleId) &&
            hasComponentPermission(component, features, selected, permissions),
        ),
      }))
      .filter((page) => page.components.length > 0)
      .map((page) => page as unknown as Record<string, unknown>);
    return {
      appId: applicationId,
      version,
      mode: 'preview',
      roleId: input.roleId,
      viewport: input.viewport,
      snapshotChecksum: draft.snapshotChecksum,
      snapshot: {
        schemaVersion: '2.5',
        name: draft.appName,
        features: normalized.features,
        pages,
      },
      sampleData: {
        label: 'Dữ liệu thử - chỉ xem',
        readOnly: true,
        records: [],
      },
    };
  }

  /**
   * Validates the immutable snapshot that a future publish transaction will
   * use. This checkpoint deliberately does not change application_versions,
   * create an audit event, or deploy a workflow.
   */
  async validatePublishDraft(
    command: PublishDraftCommand,
  ): Promise<PublishValidationResult> {
    const draft = await this.getDraft(
      command.tenantId,
      command.applicationId,
      command.version,
    );

    if (draft.versionStatus === 'published') {
      throw new ConflictException({
        error: {
          code: 'PUBLISHED_VERSION_IMMUTABLE',
          message: 'A published application version cannot be published again.',
        },
      });
    }

    if (draft.versionStatus !== 'draft') {
      throw new BadRequestException({
        error: {
          code: 'CANNOT_PUBLISH_NON_DRAFT',
          message: 'Only a draft application version can be published.',
        },
      });
    }

    if (draft.lockVersion !== command.lockVersion) {
      throw new ConflictException({
        error: {
          code: 'VERSION_CONFLICT',
          message: 'The draft has changed. Reload it before publishing.',
        },
      });
    }

    if (draft.snapshotChecksum !== command.expectedChecksum) {
      throw new ConflictException({
        error: {
          code: 'CHECKSUM_CONFLICT',
          message: 'The draft checksum does not match the requested snapshot.',
        },
      });
    }

    const definition = draft.definition as unknown as AppV2Definition;
    const validation = this.appV2Validator.validate(definition, {
      target: 'published',
      catalog: this.catalog.getFeatures(),
      scope: {
        tenantId: command.tenantId,
        appId: command.applicationId,
        version: command.version,
      },
      pinnedCatalogVersion: draft.pinnedCatalogVersion ?? '',
      inUseFeatureIds: [],
      ...this.publishContext.getContext(),
    });

    if (!validation.valid) {
      throw new UnprocessableEntityException({
        error: {
          code: 'PUBLISH_VALIDATION_FAILED',
          message: 'Draft cannot be published until validation succeeds.',
          issues: validation.issues,
        },
      });
    }

    return {
      appId: command.applicationId,
      version: command.version,
      versionId: draft.versionId,
      lockVersion: draft.lockVersion,
      snapshotChecksum: draft.snapshotChecksum,
      definition,
    };
  }

  async publishDraft(
    command: PublishDraftCommand,
    publishedByMembershipId: string,
  ): Promise<PublishedDraftResult> {
    return this.repository.withPublishLock(
      command.tenantId,
      command.applicationId,
      () => this.publishDraftLocked(command, publishedByMembershipId),
    );
  }

  private async publishDraftLocked(
    command: PublishDraftCommand,
    publishedByMembershipId: string,
  ): Promise<PublishedDraftResult> {
    const validation = await this.validatePublishDraft(command);
    let deployment: WorkflowDeployment | undefined;
    let workflowDefinitionId: string | null = null;

    try {
      const compiled = this.workflowCompiler.compile(
        validation.definition,
        command.tenantId,
        command.applicationId,
        command.version,
      );

      if (compiled) {
        deployment = await this.workflowDeployment.deployGeneratedDefinition({
          tenantId: command.tenantId,
          deploymentKey: compiled.processKey,
          deploymentName: compiled.deploymentName,
          resourceName: compiled.resourceName,
          bpmnXml: compiled.bpmnXml,
        });
        workflowDefinitionId =
          await this.workflowDeployment.findProcessDefinitionId({
            tenantId: command.tenantId,
            deploymentId: deployment.id,
            processKey: compiled.processKey,
          });
      }
    } catch (error) {
      if (error instanceof UnsupportedBuilderWorkflowError) {
        throw new UnprocessableEntityException({
          error: {
            code: 'WORKFLOW_NOT_SUPPORTED',
            message: error.message,
          },
        });
      }
      if (error instanceof WorkflowRequestError) {
        if (deployment) {
          await this.markPublishReconciliationRequired(
            command,
            validation.versionId,
            deployment.id,
            workflowDefinitionId,
            publishedByMembershipId,
          );
          throw new ServiceUnavailableException({
            error: {
              code: 'PUBLISH_RECONCILIATION_REQUIRED',
              message:
                'Workflow was deployed but its definition could not be recorded. Reconciliation is required.',
            },
          });
        }
        throw new ServiceUnavailableException({
          error: {
            code: 'WORKFLOW_DEPLOY_FAILED',
            message: 'Workflow definition could not be deployed.',
          },
        });
      }
      throw error;
    }

    try {
      return await this.repository.publishDraft({
        tenantId: command.tenantId,
        applicationId: command.applicationId,
        applicationVersionId: validation.versionId,
        version: command.version,
        lockVersion: command.lockVersion,
        expectedChecksum: command.expectedChecksum,
        publishedByMembershipId,
        workflowDeploymentId: deployment?.id ?? null,
        workflowDefinitionId,
        publishLockHeld: true,
      });
    } catch (error) {
      if (error instanceof BuilderPublishedVersionError) {
        throw new ConflictException({
          error: {
            code: 'PUBLISHED_VERSION_IMMUTABLE',
            message: 'A published application version cannot be changed.',
          },
        });
      }
      if (error instanceof BuilderPublishConflictError) {
        throw new ConflictException({
          error: {
            code: 'PUBLISH_PRECONDITION_FAILED',
            message: 'The draft changed before publishing. Reload and retry.',
          },
        });
      }
      if (deployment && workflowDefinitionId) {
        await this.markPublishReconciliationRequired(
          command,
          validation.versionId,
          deployment.id,
          workflowDefinitionId,
          publishedByMembershipId,
        );
        throw new ServiceUnavailableException({
          error: {
            code: 'PUBLISH_RECONCILIATION_REQUIRED',
            message:
              'Workflow was deployed but the application could not be published. Reconciliation is required.',
          },
        });
      }
      throw error;
    }
  }

  async reconcilePublish(
    command: ReconcilePublishCommand,
    publishedByMembershipId: string,
  ): Promise<PublishedDraftResult> {
    const applicationVersion = await this.repository.findApplicationVersion(
      command.tenantId,
      command.applicationId,
      command.version,
    );
    if (!applicationVersion) {
      throw new NotFoundException({
        error: {
          code: 'APP_VERSION_NOT_FOUND',
          message: 'Application version was not found.',
        },
      });
    }
    if (
      applicationVersion.versionStatus !== 'reconciliation_required' ||
      !applicationVersion.workflowDeploymentId
    ) {
      throw new ConflictException({
        error: {
          code: 'RECONCILIATION_NOT_REQUIRED',
          message: 'This application version does not require reconciliation.',
        },
      });
    }

    let workflowDefinitionId = applicationVersion.workflowDefinitionId;
    try {
      if (!workflowDefinitionId) {
        workflowDefinitionId =
          await this.workflowDeployment.findProcessDefinitionId({
            tenantId: command.tenantId,
            deploymentId: applicationVersion.workflowDeploymentId,
          });
      }
      await this.workflowDeployment.verifyProcessDefinition({
        tenantId: command.tenantId,
        deploymentId: applicationVersion.workflowDeploymentId,
        definitionId: workflowDefinitionId,
      });
    } catch (error) {
      if (error instanceof WorkflowRequestError) {
        throw new ServiceUnavailableException({
          error: {
            code: 'RECONCILIATION_VERIFY_FAILED',
            message:
              'The workflow deployment could not be verified. Reconciliation remains required.',
          },
        });
      }
      throw error;
    }

    try {
      return await this.repository.reconcilePublish({
        tenantId: command.tenantId,
        applicationId: command.applicationId,
        applicationVersionId: applicationVersion.versionId,
        version: command.version,
        publishedByMembershipId,
        workflowDeploymentId: applicationVersion.workflowDeploymentId,
        workflowDefinitionId,
      });
    } catch (error) {
      if (error instanceof BuilderReconciliationConflictError) {
        throw new ConflictException({
          error: {
            code: 'RECONCILIATION_STATE_CHANGED',
            message:
              'The reconciliation state changed. Reload the application version and retry.',
          },
        });
      }
      throw error;
    }
  }

  private async markPublishReconciliationRequired(
    command: PublishDraftCommand,
    applicationVersionId: string,
    workflowDeploymentId: string,
    workflowDefinitionId: string | null,
    publishedByMembershipId: string,
  ): Promise<void> {
    try {
      await this.repository.markPublishReconciliationRequired({
        tenantId: command.tenantId,
        applicationId: command.applicationId,
        applicationVersionId,
        lockVersion: command.lockVersion,
        expectedChecksum: command.expectedChecksum,
        workflowDeploymentId,
        workflowDefinitionId,
        publishedByMembershipId,
      });
    } catch {
      // The original failure remains a reconciliation case even when the
      // best-effort marker update also cannot reach PostgreSQL.
    }
  }
}

function isVisibleToRole(
  visibleToRoles: readonly string[] | undefined,
  roleId: string,
): boolean {
  return !visibleToRoles || visibleToRoles.includes(roleId);
}

function hasComponentPermission(
  component: {
    readonly featureId: string;
    readonly resource: string;
    readonly action?: string;
    readonly type: string;
  },
  features: ReadonlyMap<
    string,
    {
      readonly actions: readonly {
        resource: string;
        action: string;
        permission: string;
      }[];
    }
  >,
  selected: ReadonlyMap<string, { readonly version: number }>,
  permissions: ReadonlySet<string>,
): boolean {
  const feature = features.get(component.featureId);
  const selectedFeature = selected.get(component.featureId);
  if (!feature || !selectedFeature) return false;
  const action = component.action ?? 'read';
  const binding = feature.actions.find(
    (candidate) =>
      candidate.resource === component.resource && candidate.action === action,
  );
  return Boolean(binding && permissions.has(binding.permission));
}
