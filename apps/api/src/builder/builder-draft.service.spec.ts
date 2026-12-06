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
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { BuilderDraftService } from './builder-draft.service';
import {
  BuilderReconciliationConflictError,
  BuilderVersionConflictError,
  type BuilderDraftRepository,
} from './builder-draft.repository';
import { UnsupportedBuilderWorkflowError } from './builder-workflow.compiler';
import type { WorkflowDeploymentService } from '../workflow/workflow-deployment.service';
import { WorkflowRequestError } from '../workflow/workflow.client';
import type { AppV2Validator } from '../validator/app-v2.validator';
import type { CatalogService } from '../catalog/catalog.service';

describe('BuilderDraftService', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const tenantSlug = 'tenant_alpha';
  const applicationId = '22222222-2222-4222-8222-222222222222';
  const versionId = '33333333-3333-4333-8333-333333333333';
  const sourceRevisionId = '44444444-4444-4444-8444-444444444444';
  const createdByMembershipId = '55555555-5555-4555-8555-555555555555';
  const createdAt = new Date('2026-11-16T12:00:00.000Z');

  const appVersionRecord = {
    applicationId,
    appKey: 'laptop_request',
    appName: 'Laptop Request',
    appStatus: 'draft',
    versionId,
    version: 1,
    versionStatus: 'draft',
    lockVersion: 1,
    currentRevisionId: null,
    schemaVersion: '1.0',
    pinnedCatalogVersion: null,
    workflowDeploymentId: null,
    workflowDefinitionId: null,
  };

  const sourceRevisionRecord = {
    id: sourceRevisionId,
    tenantId,
    applicationId,
    revisionNo: 1,
    sections: { inputs: 'device: string' },
    segments: [
      { id: 'inputs_1', section: 'inputs' as const, text: 'device: string' },
    ],
    createdByMembershipId,
    createdAt,
  };

  const normalizedResult = {
    definition: {
      schemaVersion: '1.0' as const,
      appId: 'laptop_request',
      tenantId: 'tenant_alpha',
      version: 1,
      name: 'Laptop Request',
      roles: ['employee'],
      fields: [{ id: 'device', type: 'string' as const, required: true }],
      steps: [
        { id: 'submitted', type: 'start' as const },
        { id: 'accepted', type: 'end' as const, endState: 'approved' as const },
        { id: 'declined', type: 'end' as const, endState: 'rejected' as const },
      ],
      transitions: [
        { from: 'submitted', to: 'accepted' },
        { from: 'submitted', to: 'declined' },
      ],
    },
    sourceMappings: [
      {
        targetType: 'field' as const,
        targetId: 'device',
        sourceRevisionId,
        segmentIds: ['inputs_1'],
      },
    ],
    openIssues: [],
  };

  let repository: {
    findApplicationVersion: jest.Mock;
    findDraftDetails: jest.Mock;
    findSourceRevision: jest.Mock;
    saveNormalizedDraft: jest.Mock;
    updateDraftRevision: jest.Mock;
    publishDraft: jest.Mock;
    markPublishReconciliationRequired: jest.Mock;
    reconcilePublish: jest.Mock;
    withPublishLock: jest.Mock;
  };
  let normalizer: {
    normalize: jest.Mock;
  };
  let schemaValidator: {
    validate: jest.Mock;
  };
  let semanticValidator: {
    validate: jest.Mock;
  };
  let appV2Validator: {
    validate: jest.Mock;
  };
  let catalog: {
    getFeatures: jest.Mock;
  };
  let publishContext: {
    getContext: jest.Mock;
  };
  let workflowCompiler: {
    compile: jest.Mock;
  };
  let workflowDeployment: {
    deployGeneratedDefinition: jest.Mock;
    findProcessDefinitionId: jest.Mock;
    verifyProcessDefinition: jest.Mock;
  };
  let service: BuilderDraftService;

  beforeEach(() => {
    schemaValidator = {
      validate: jest.fn().mockReturnValue({
        valid: true,
        definition: normalizedResult.definition,
        issues: [],
      }),
    };
    semanticValidator = {
      validate: jest.fn().mockReturnValue({ valid: true, issues: [] }),
    };
    appV2Validator = {
      validate: jest.fn().mockReturnValue({ valid: true, issues: [] }),
    };
    catalog = {
      getFeatures: jest.fn().mockReturnValue({
        catalogVersion: '2026-11-demo-1',
        features: [],
      }),
    };
    publishContext = {
      getContext: jest.fn().mockReturnValue({
        workflowTriggers: [],
        systemPermissions: [],
        componentVersions: {
          form: [1],
          table: [1],
          detail: [1],
          metric: [1],
          action: [1],
        },
      }),
    };
    workflowCompiler = {
      compile: jest.fn().mockReturnValue(null),
    };
    workflowDeployment = {
      deployGeneratedDefinition: jest.fn(),
      findProcessDefinitionId: jest.fn(),
      verifyProcessDefinition: jest.fn().mockResolvedValue(undefined),
    };
    repository = {
      findApplicationVersion: jest.fn().mockResolvedValue(appVersionRecord),
      findDraftDetails: jest.fn().mockResolvedValue({
        applicationId,
        appKey: 'laptop_request',
        appName: 'Laptop Request',
        appStatus: 'draft',
        versionId,
        version: 1,
        versionStatus: 'draft',
        lockVersion: 1,
        revisionId: '66666666-6666-4666-8666-666666666666',
        revisionNo: 1,
        snapshotChecksum: 'a'.repeat(64),
        definition: normalizedResult.definition,
        sourceMappings: [],
        openIssues: [],
        createdAt,
        schemaVersion: '1.0',
        pinnedCatalogVersion: null,
      }),
      findSourceRevision: jest.fn().mockResolvedValue(sourceRevisionRecord),
      saveNormalizedDraft: jest.fn().mockResolvedValue({
        revisionId: '66666666-6666-4666-8666-666666666666',
        revisionNo: 1,
        lockVersion: 2,
        snapshotChecksum: 'a'.repeat(64),
        createdAt,
      }),
      updateDraftRevision: jest.fn().mockResolvedValue({
        revisionId: '77777777-7777-4777-8777-777777777777',
        revisionNo: 2,
        lockVersion: 2,
        snapshotChecksum: 'b'.repeat(64),
        createdAt,
      }),
      publishDraft: jest.fn().mockResolvedValue({
        version: 1,
        lockVersion: 2,
        snapshotChecksum: 'a'.repeat(64),
        publishedAt: createdAt,
      }),
      markPublishReconciliationRequired: jest.fn().mockResolvedValue(true),
      reconcilePublish: jest.fn().mockResolvedValue({
        version: 1,
        lockVersion: 2,
        snapshotChecksum: 'a'.repeat(64),
        publishedAt: createdAt,
      }),
      withPublishLock: jest.fn(
        (
          _tenantId: string,
          _applicationId: string,
          operation: () => Promise<unknown>,
        ): Promise<unknown> => operation(),
      ),
    };
    normalizer = {
      normalize: jest.fn().mockReturnValue(normalizedResult),
    };
    service = new BuilderDraftService(
      repository as unknown as BuilderDraftRepository,
      normalizer,
      schemaValidator,
      semanticValidator,
      appV2Validator as unknown as AppV2Validator,
      catalog as unknown as CatalogService,
      publishContext,
      workflowCompiler,
      workflowDeployment as unknown as WorkflowDeploymentService,
    );
  });

  describe('getDraft', () => {
    it('returns draft details when draft exists', async () => {
      const res = await service.getDraft(tenantId, applicationId, 1);
      expect(res.applicationId).toBe(applicationId);
      expect(res.version).toBe(1);
      expect(repository.findDraftDetails).toHaveBeenCalledWith(
        tenantId,
        applicationId,
        1,
      );
    });

    it('throws NotFoundException when draft does not exist', async () => {
      repository.findDraftDetails.mockResolvedValueOnce(undefined);
      await expect(
        service.getDraft(tenantId, applicationId, 1),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('previewDraft', () => {
    it('returns a role-filtered read-only preview without persistence', async () => {
      const definition = {
        schemaVersion: '2.5' as const,
        tenantId,
        appId: applicationId,
        version: 1,
        name: 'Materials',
        features: [{ id: 'erp.materials', version: 1 }],
        roles: [
          {
            id: 'buyer',
            permissions: ['erp.materials.materials.read'],
          },
        ],
        pages: [
          {
            id: 'materials',
            label: 'Materials',
            path: 'materials',
            layout: 'single' as const,
            components: [
              {
                id: 'materials-table',
                type: 'table',
                featureId: 'erp.materials',
                resource: 'materials',
                zone: 'main' as const,
              },
            ],
          },
        ],
      };
      repository.findDraftDetails.mockResolvedValueOnce({
        applicationId,
        appKey: 'materials',
        appName: 'Materials',
        appStatus: 'draft',
        versionId,
        version: 1,
        versionStatus: 'draft',
        lockVersion: 1,
        revisionId: '66666666-6666-4666-8666-666666666666',
        revisionNo: 1,
        schemaVersion: '2.5',
        pinnedCatalogVersion: '2026-11-demo-1',
        definition,
        snapshotChecksum: 'a'.repeat(64),
        sourceMappings: [],
        openIssues: [],
        createdAt,
      });
      catalog.getFeatures.mockReturnValue({
        catalogVersion: '2026-11-demo-1',
        features: [
          {
            id: 'erp.materials',
            version: 1,
            domain: 'erp',
            resources: ['materials'],
            actions: [
              {
                resource: 'materials',
                action: 'read',
                permission: 'erp.materials.materials.read',
              },
            ],
            permissions: ['erp.materials.materials.read'],
            dependencies: [],
            components: ['table'],
            status: 'supported',
          },
        ],
      });

      const result = await service.previewDraft(tenantId, applicationId, 1, {
        roleId: 'buyer',
        viewport: 'desktop',
      });

      expect(result.appId).toBe(applicationId);
      expect(result.mode).toBe('preview');
      expect(result.roleId).toBe('buyer');
      expect(result.viewport).toBe('desktop');
      expect(result.snapshotChecksum).toBe('a'.repeat(64));
      expect(result.snapshot.schemaVersion).toBe('2.5');
      expect(result.snapshot.name).toBe('Materials');
      expect(result.snapshot.features).toEqual([
        { id: 'erp.materials', version: 1 },
      ]);
      expect(result.snapshot.pages).toHaveLength(1);
      const firstPage = result.snapshot.pages[0] as
        | {
            readonly id?: string;
            readonly components?: readonly { readonly id?: string }[];
          }
        | undefined;
      expect(firstPage?.id).toBe('materials');
      expect(firstPage?.components).toHaveLength(1);
      expect(firstPage?.components?.[0]?.id).toBe('materials-table');
      expect(result.sampleData.readOnly).toBe(true);
      expect(result.sampleData.label).toBe('Dữ liệu thử - chỉ xem');
      expect(result.sampleData.records).toEqual([]);
      expect(repository.updateDraftRevision).not.toHaveBeenCalled();
    });

    it('rejects a role that is not defined by the draft', async () => {
      repository.findDraftDetails.mockResolvedValueOnce({
        ...appVersionRecord,
        applicationId,
        definition: {
          schemaVersion: '2.5',
          tenantId,
          appId: applicationId,
          version: 1,
          name: 'Materials',
          features: [],
          roles: [],
          pages: [],
        },
        snapshotChecksum: 'a'.repeat(64),
        schemaVersion: '2.5',
        pinnedCatalogVersion: '2026-11-demo-1',
      });

      try {
        await service.previewDraft(tenantId, applicationId, 1, {
          roleId: 'buyer',
          viewport: 'mobile',
        });
        throw new Error('Expected preview to reject an unknown role.');
      } catch (error) {
        expect(error).toBeInstanceOf(BadRequestException);
        const response = (error as BadRequestException).getResponse() as {
          error: { code: string; message: string };
        };
        expect(response.error.code).toBe('PREVIEW_ROLE_NOT_FOUND');
        expect(response.error.message).toContain('buyer');
      }
    });
  });

  describe('validatePublishDraft', () => {
    const publishDefinition = {
      schemaVersion: '2.5',
      tenantId,
      appId: applicationId,
      version: 1,
      name: 'Materials',
      features: [{ id: 'erp.materials', version: 1 }],
      roles: [
        {
          id: 'buyer',
          permissions: ['erp.materials.materials.read'],
        },
      ],
      pages: [
        {
          id: 'materials',
          path: 'materials',
          layout: 'single' as const,
          components: [
            {
              id: 'materials-table',
              type: 'table',
              featureId: 'erp.materials',
              resource: 'materials',
              zone: 'main' as const,
            },
          ],
        },
      ],
    };

    beforeEach(() => {
      repository.findDraftDetails.mockResolvedValue({
        applicationId,
        appKey: 'materials',
        appName: 'Materials',
        appStatus: 'draft',
        versionId,
        version: 1,
        versionStatus: 'draft',
        lockVersion: 3,
        revisionId: '66666666-6666-4666-8666-666666666666',
        revisionNo: 2,
        snapshotChecksum: 'a'.repeat(64),
        definition: publishDefinition,
        sourceMappings: [],
        openIssues: [],
        createdAt,
        schemaVersion: '2.5',
        pinnedCatalogVersion: '2026-11-demo-1',
      });
      catalog.getFeatures.mockReturnValue({
        catalogVersion: '2026-11-demo-1',
        features: [],
      });
    });

    it('validates a matching draft snapshot with the published target', async () => {
      const result = await service.validatePublishDraft({
        tenantId,
        applicationId,
        version: 1,
        expectedChecksum: 'a'.repeat(64),
        lockVersion: 3,
      });

      expect(result).toEqual({
        appId: applicationId,
        version: 1,
        versionId,
        lockVersion: 3,
        snapshotChecksum: 'a'.repeat(64),
        definition: publishDefinition,
      });
      expect(appV2Validator.validate).toHaveBeenCalledWith(
        publishDefinition,
        expect.objectContaining({
          target: 'published',
          scope: { tenantId, appId: applicationId, version: 1 },
          pinnedCatalogVersion: '2026-11-demo-1',
        }),
      );
      expect(repository.updateDraftRevision).not.toHaveBeenCalled();
    });

    it('rejects a stale lock version before validation', async () => {
      await expect(
        service.validatePublishDraft({
          tenantId,
          applicationId,
          version: 1,
          expectedChecksum: 'a'.repeat(64),
          lockVersion: 2,
        }),
      ).rejects.toMatchObject({
        response: { error: { code: 'VERSION_CONFLICT' } },
      });
      expect(appV2Validator.validate).not.toHaveBeenCalled();
    });

    it('rejects a stale checksum before validation', async () => {
      await expect(
        service.validatePublishDraft({
          tenantId,
          applicationId,
          version: 1,
          expectedChecksum: 'b'.repeat(64),
          lockVersion: 3,
        }),
      ).rejects.toMatchObject({
        response: { error: { code: 'CHECKSUM_CONFLICT' } },
      });
      expect(appV2Validator.validate).not.toHaveBeenCalled();
    });

    it('returns semantic publish issues without changing the draft', async () => {
      appV2Validator.validate.mockReturnValueOnce({
        valid: false,
        issues: [
          {
            code: 'UNKNOWN_PERMISSION',
            path: '/roles/0/permissions/0',
            message: 'Permission is not available.',
          },
        ],
      });

      await expect(
        service.validatePublishDraft({
          tenantId,
          applicationId,
          version: 1,
          expectedChecksum: 'a'.repeat(64),
          lockVersion: 3,
        }),
      ).rejects.toMatchObject({
        response: { error: { code: 'PUBLISH_VALIDATION_FAILED' } },
      });
      expect(repository.updateDraftRevision).not.toHaveBeenCalled();
    });

    it('does not republish an already published version', async () => {
      repository.findDraftDetails.mockResolvedValueOnce({
        applicationId,
        appKey: 'materials',
        appName: 'Materials',
        appStatus: 'draft',
        versionId,
        version: 1,
        versionStatus: 'published',
        lockVersion: 3,
        revisionId: '66666666-6666-4666-8666-666666666666',
        revisionNo: 2,
        snapshotChecksum: 'a'.repeat(64),
        definition: publishDefinition,
        sourceMappings: [],
        openIssues: [],
        createdAt,
        schemaVersion: '2.5',
        pinnedCatalogVersion: '2026-11-demo-1',
      });

      await expect(
        service.validatePublishDraft({
          tenantId,
          applicationId,
          version: 1,
          expectedChecksum: 'a'.repeat(64),
          lockVersion: 3,
        }),
      ).rejects.toMatchObject({
        response: { error: { code: 'PUBLISHED_VERSION_IMMUTABLE' } },
      });
    });
  });

  describe('publishDraft', () => {
    const command = {
      tenantId,
      applicationId,
      version: 1,
      expectedChecksum: 'a'.repeat(64),
      lockVersion: 1,
    };

    it('publishes without workflow metadata when the draft has no workflow', async () => {
      await expect(
        service.publishDraft(command, createdByMembershipId),
      ).resolves.toEqual({
        version: 1,
        lockVersion: 2,
        snapshotChecksum: 'a'.repeat(64),
        publishedAt: createdAt,
      });

      expect(workflowCompiler.compile).toHaveBeenCalled();
      expect(
        workflowDeployment.deployGeneratedDefinition,
      ).not.toHaveBeenCalled();
      expect(repository.publishDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          applicationVersionId: versionId,
          workflowDeploymentId: null,
          workflowDefinitionId: null,
        }),
      );
    });

    it('deploys a compiled workflow before publishing the application version', async () => {
      const compiled = {
        workflowId: 'purchase-approval',
        processKey: `${tenantId}:${applicationId}:v1:purchase-approval`,
        deploymentName: 'DigiX purchase-approval v1',
        resourceName: 'purchase-approval.bpmn20.xml',
        bpmnXml: '<definitions />',
      };
      workflowCompiler.compile.mockReturnValueOnce(compiled);
      workflowDeployment.deployGeneratedDefinition.mockResolvedValueOnce({
        id: 'deployment-1',
        name: compiled.deploymentName,
        tenantId,
        deploymentTime: '2026-11-29T00:00:00.000Z',
      });
      workflowDeployment.findProcessDefinitionId.mockResolvedValueOnce(
        'definition-1',
      );

      await service.publishDraft(command, createdByMembershipId);

      expect(workflowDeployment.deployGeneratedDefinition).toHaveBeenCalledWith(
        {
          tenantId,
          deploymentKey: compiled.processKey,
          deploymentName: compiled.deploymentName,
          resourceName: compiled.resourceName,
          bpmnXml: compiled.bpmnXml,
        },
      );
      expect(workflowDeployment.findProcessDefinitionId).toHaveBeenCalledWith({
        tenantId,
        deploymentId: 'deployment-1',
        processKey: compiled.processKey,
      });
      expect(repository.publishDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          workflowDeploymentId: 'deployment-1',
          workflowDefinitionId: 'definition-1',
          publishedByMembershipId: createdByMembershipId,
        }),
      );
    });

    it('reconciles a published workflow after verifying the stored definition', async () => {
      repository.findApplicationVersion.mockResolvedValueOnce({
        ...appVersionRecord,
        versionStatus: 'reconciliation_required',
        workflowDeploymentId: 'deployment-1',
        workflowDefinitionId: 'definition-1',
      });
      repository.reconcilePublish = jest.fn().mockResolvedValue({
        version: 1,
        lockVersion: 4,
        snapshotChecksum: 'a'.repeat(64),
        publishedAt: createdAt,
      });

      await expect(
        service.reconcilePublish(
          { tenantId, applicationId, version: 1 },
          createdByMembershipId,
        ),
      ).resolves.toEqual({
        version: 1,
        lockVersion: 4,
        snapshotChecksum: 'a'.repeat(64),
        publishedAt: createdAt,
      });
      expect(workflowDeployment.verifyProcessDefinition).toHaveBeenCalledWith({
        tenantId,
        deploymentId: 'deployment-1',
        definitionId: 'definition-1',
      });
      expect(repository.reconcilePublish).toHaveBeenCalledWith({
        tenantId,
        applicationId,
        applicationVersionId: versionId,
        version: 1,
        publishedByMembershipId: createdByMembershipId,
        workflowDeploymentId: 'deployment-1',
        workflowDefinitionId: 'definition-1',
      });
    });

    it('recovers a missing definition id from the deployment before verifying', async () => {
      repository.findApplicationVersion.mockResolvedValueOnce({
        ...appVersionRecord,
        versionStatus: 'reconciliation_required',
        workflowDeploymentId: 'deployment-1',
        workflowDefinitionId: null,
      });
      workflowDeployment.findProcessDefinitionId.mockResolvedValueOnce(
        'definition-recovered',
      );
      repository.reconcilePublish = jest.fn().mockResolvedValue({
        version: 1,
        lockVersion: 4,
        snapshotChecksum: 'a'.repeat(64),
        publishedAt: createdAt,
      });

      await service.reconcilePublish(
        { tenantId, applicationId, version: 1 },
        createdByMembershipId,
      );

      expect(workflowDeployment.findProcessDefinitionId).toHaveBeenCalledWith({
        tenantId,
        deploymentId: 'deployment-1',
      });
      expect(workflowDeployment.verifyProcessDefinition).toHaveBeenCalledWith({
        tenantId,
        deploymentId: 'deployment-1',
        definitionId: 'definition-recovered',
      });
      expect(repository.reconcilePublish).toHaveBeenCalledWith(
        expect.objectContaining({
          workflowDefinitionId: 'definition-recovered',
        }),
      );
    });

    it('rejects reconciliation when the version is not marked for reconciliation', async () => {
      await expect(
        service.reconcilePublish(
          { tenantId, applicationId, version: 1 },
          createdByMembershipId,
        ),
      ).rejects.toMatchObject({
        response: { error: { code: 'RECONCILIATION_NOT_REQUIRED' } },
      });
      expect(workflowDeployment.verifyProcessDefinition).not.toHaveBeenCalled();
    });

    it('keeps reconciliation required when Flowable verification fails', async () => {
      repository.findApplicationVersion.mockResolvedValueOnce({
        ...appVersionRecord,
        versionStatus: 'reconciliation_required',
        workflowDeploymentId: 'deployment-1',
        workflowDefinitionId: 'definition-1',
      });
      workflowDeployment.verifyProcessDefinition.mockRejectedValueOnce(
        new WorkflowRequestError(
          'Flowable unavailable',
          'network',
          undefined,
          true,
        ),
      );

      await expect(
        service.reconcilePublish(
          { tenantId, applicationId, version: 1 },
          createdByMembershipId,
        ),
      ).rejects.toMatchObject({
        response: { error: { code: 'RECONCILIATION_VERIFY_FAILED' } },
      });
      expect(repository.reconcilePublish).not.toHaveBeenCalled();
    });

    it('returns a conflict when reconciliation state changed before update', async () => {
      repository.findApplicationVersion.mockResolvedValueOnce({
        ...appVersionRecord,
        versionStatus: 'reconciliation_required',
        workflowDeploymentId: 'deployment-1',
        workflowDefinitionId: 'definition-1',
      });
      repository.reconcilePublish.mockRejectedValueOnce(
        new BuilderReconciliationConflictError(),
      );

      await expect(
        service.reconcilePublish(
          { tenantId, applicationId, version: 1 },
          createdByMembershipId,
        ),
      ).rejects.toMatchObject({
        response: { error: { code: 'RECONCILIATION_STATE_CHANGED' } },
      });
    });

    it('marks reconciliation when workflow deployment succeeds but publish fails', async () => {
      workflowCompiler.compile.mockReturnValueOnce({
        workflowId: 'purchase-approval',
        processKey: `${tenantId}:${applicationId}:v1:purchase-approval`,
        deploymentName: 'DigiX purchase-approval v1',
        resourceName: 'purchase-approval.bpmn20.xml',
        bpmnXml: '<definitions />',
      });
      workflowDeployment.deployGeneratedDefinition.mockResolvedValueOnce({
        id: 'deployment-1',
        name: 'DigiX purchase-approval v1',
        tenantId,
        deploymentTime: '2026-11-29T00:00:00.000Z',
      });
      workflowDeployment.findProcessDefinitionId.mockResolvedValueOnce(
        'definition-1',
      );
      repository.publishDraft.mockRejectedValueOnce(
        new Error('PostgreSQL unavailable'),
      );

      await expect(
        service.publishDraft(command, createdByMembershipId),
      ).rejects.toMatchObject({
        response: { error: { code: 'PUBLISH_RECONCILIATION_REQUIRED' } },
      });
      expect(repository.markPublishReconciliationRequired).toHaveBeenCalledWith(
        expect.objectContaining({
          applicationVersionId: versionId,
          workflowDeploymentId: 'deployment-1',
          workflowDefinitionId: 'definition-1',
        }),
      );
    });

    it('rejects an unsupported workflow before changing the published state', async () => {
      workflowCompiler.compile.mockImplementationOnce(() => {
        throw new UnsupportedBuilderWorkflowError('Unsupported workflow');
      });

      await expect(
        service.publishDraft(command, createdByMembershipId),
      ).rejects.toMatchObject({
        response: { error: { code: 'WORKFLOW_NOT_SUPPORTED' } },
      });
      expect(
        workflowDeployment.deployGeneratedDefinition,
      ).not.toHaveBeenCalled();
      expect(repository.publishDraft).not.toHaveBeenCalled();
    });
  });

  describe('normalizeDraft', () => {
    it('normalizes a draft version of an active application', async () => {
      repository.findApplicationVersion.mockResolvedValueOnce({
        ...appVersionRecord,
        appStatus: 'active',
        version: 2,
      });

      await service.normalizeDraft({
        tenantId,
        tenantSlug,
        applicationId,
        version: 2,
        createdByMembershipId,
      });

      expect(repository.saveNormalizedDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          applicationVersionId: versionId,
          version: 2,
        }),
      );
    });

    it('normalizes draft and persists draft revision successfully', async () => {
      const res = await service.normalizeDraft({
        tenantId,
        tenantSlug,
        applicationId,
        version: 1,
        createdByMembershipId,
      });

      expect(repository.findApplicationVersion).toHaveBeenCalledWith(
        tenantId,
        applicationId,
        1,
      );
      expect(repository.findSourceRevision).toHaveBeenCalledWith(
        tenantId,
        applicationId,
        undefined,
      );
      expect(normalizer.normalize).toHaveBeenCalledWith({
        appId: appVersionRecord.appKey,
        tenantId: tenantSlug,
        version: 1,
        name: appVersionRecord.appName,
        sourceRevisionId: sourceRevisionRecord.id,
        sections: sourceRevisionRecord.sections,
        segments: sourceRevisionRecord.segments,
      });
      expect(repository.saveNormalizedDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId,
          applicationId,
          applicationVersionId: versionId,
          version: 1,
          sourceRevisionId,
          definition: normalizedResult.definition,
          sourceMappings: normalizedResult.sourceMappings,
          openIssues: normalizedResult.openIssues,
        }),
      );
      expect(res).toEqual({
        revisionId: '66666666-6666-4666-8666-666666666666',
        revisionNo: 1,
        lockVersion: 2,
        snapshotChecksum: 'a'.repeat(64),
        definition: normalizedResult.definition,
        sourceMappings: normalizedResult.sourceMappings,
        openIssues: normalizedResult.openIssues,
        createdAt,
      });
    });

    it('throws NotFoundException when application or version does not exist', async () => {
      repository.findApplicationVersion.mockResolvedValueOnce(undefined);

      await expect(
        service.normalizeDraft({
          tenantId,
          tenantSlug,
          applicationId,
          version: 1,
          createdByMembershipId,
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws BadRequestException when application is not in draft status', async () => {
      repository.findApplicationVersion.mockResolvedValueOnce({
        ...appVersionRecord,
        versionStatus: 'published',
      });

      await expect(
        service.normalizeDraft({
          tenantId,
          tenantSlug,
          applicationId,
          version: 1,
          createdByMembershipId,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws BadRequestException when no source revision exists', async () => {
      repository.findSourceRevision.mockResolvedValueOnce(undefined);

      await expect(
        service.normalizeDraft({
          tenantId,
          tenantSlug,
          applicationId,
          version: 1,
          createdByMembershipId,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('patchDraft', () => {
    it('updates a draft version of an active application', async () => {
      repository.findApplicationVersion.mockResolvedValueOnce({
        ...appVersionRecord,
        appStatus: 'active',
        version: 2,
      });

      await service.patchDraft({
        tenantId,
        applicationId,
        version: 2,
        lockVersion: 1,
        createdByMembershipId,
        definition: { ...normalizedResult.definition, version: 2 },
      });

      expect(repository.updateDraftRevision).toHaveBeenCalledWith(
        expect.objectContaining({
          applicationVersionId: versionId,
          version: 2,
        }),
      );
    });

    it('does not update a published version of an active application', async () => {
      repository.findApplicationVersion.mockResolvedValueOnce({
        ...appVersionRecord,
        appStatus: 'active',
        versionStatus: 'published',
      });

      await expect(
        service.patchDraft({
          tenantId,
          applicationId,
          version: 1,
          lockVersion: 1,
          createdByMembershipId,
          definition: normalizedResult.definition,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.updateDraftRevision).not.toHaveBeenCalled();
    });

    it('updates draft revision when lock matches', async () => {
      const res = await service.patchDraft({
        tenantId,
        applicationId,
        version: 1,
        lockVersion: 1,
        createdByMembershipId,
        definition: normalizedResult.definition,
      });

      expect(repository.updateDraftRevision).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId,
          applicationId,
          applicationVersionId: versionId,
          version: 1,
          lockVersion: 1,
          definition: normalizedResult.definition,
        }),
      );
      expect(res).toEqual({
        revisionId: '77777777-7777-4777-8777-777777777777',
        revisionNo: 2,
        lockVersion: 2,
        snapshotChecksum: 'b'.repeat(64),
        createdAt,
        validationIssues: [],
      });
    });

    it('throws ConflictException on version conflict', async () => {
      repository.updateDraftRevision.mockRejectedValueOnce(
        new BuilderVersionConflictError(),
      );

      await expect(
        service.patchDraft({
          tenantId,
          applicationId,
          version: 1,
          lockVersion: 1,
          createdByMembershipId,
          definition: normalizedResult.definition,
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('throws NotFoundException when app does not exist', async () => {
      repository.findApplicationVersion.mockResolvedValueOnce(undefined);

      await expect(
        service.patchDraft({
          tenantId,
          applicationId,
          version: 1,
          lockVersion: 1,
          createdByMembershipId,
          definition: normalizedResult.definition,
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('validates v2.5 drafts before persisting', async () => {
      repository.findApplicationVersion.mockResolvedValueOnce({
        ...appVersionRecord,
        schemaVersion: '2.5',
        pinnedCatalogVersion: '2026-11-demo-1',
      });
      const definition = {
        schemaVersion: '2.5',
        tenantId,
        appId: applicationId,
        version: 1,
        name: 'Laptop Request',
        features: [],
        roles: [],
        pages: [],
      };

      await service.patchDraft({
        tenantId,
        applicationId,
        version: 1,
        lockVersion: 1,
        createdByMembershipId,
        definition,
      });

      expect(appV2Validator.validate).toHaveBeenCalledWith(
        definition,
        expect.objectContaining({
          target: 'draft',
          workflowTriggers: [],
          systemPermissions: [],
        }),
      );
      expect(repository.updateDraftRevision).toHaveBeenCalled();
    });

    it('persists semantic v2.5 issues for Builder AI to repair', async () => {
      repository.findApplicationVersion.mockResolvedValueOnce({
        ...appVersionRecord,
        schemaVersion: '2.5',
        pinnedCatalogVersion: '2026-11-demo-1',
      });
      appV2Validator.validate.mockReturnValueOnce({
        valid: false,
        issues: [
          {
            code: 'UNKNOWN_PERMISSION',
            path: '/roles/0/permissions/0',
            message: 'Permission is not registered.',
          },
        ],
      });

      const result = await service.patchDraft({
        tenantId,
        applicationId,
        version: 1,
        lockVersion: 1,
        createdByMembershipId,
        definition: {
          schemaVersion: '2.5',
          tenantId,
          appId: applicationId,
          version: 1,
          name: 'Laptop Request',
          features: [],
          roles: [],
          pages: [],
        },
      });
      expect(result.validationIssues).toEqual([
        {
          code: 'UNKNOWN_PERMISSION',
          path: '/roles/0/permissions/0',
          message: 'Permission is not registered.',
        },
      ]);
      expect(repository.updateDraftRevision).toHaveBeenCalledWith(
        expect.objectContaining({
          openIssues: [
            {
              code: 'UNKNOWN_PERMISSION',
              targetId: '/roles/0/permissions/0',
              message: 'Permission is not registered.',
              blocking: true,
            },
          ],
        }),
      );
    });

    it('rejects v2.5 definitions outside the verified route scope', async () => {
      repository.findApplicationVersion.mockResolvedValueOnce({
        ...appVersionRecord,
        schemaVersion: '2.5',
        pinnedCatalogVersion: '2026-11-demo-1',
      });

      await expect(
        service.patchDraft({
          tenantId,
          applicationId,
          version: 1,
          lockVersion: 1,
          createdByMembershipId,
          definition: {
            schemaVersion: '2.5',
            tenantId: '99999999-9999-4999-8999-999999999999',
            appId: applicationId,
            version: 1,
            name: 'Laptop Request',
            features: [],
            roles: [],
            pages: [],
          },
        }),
      ).rejects.toMatchObject({
        response: { error: { code: 'DRAFT_VALIDATION_FAILED' } },
      });
      expect(repository.updateDraftRevision).not.toHaveBeenCalled();
    });

    it('rejects v2.5 drafts when the catalog pin is unavailable', async () => {
      repository.findApplicationVersion.mockResolvedValueOnce({
        ...appVersionRecord,
        schemaVersion: '2.5',
        pinnedCatalogVersion: 'old-catalog-version',
      });

      const result = await service
        .patchDraft({
          tenantId,
          applicationId,
          version: 1,
          lockVersion: 1,
          createdByMembershipId,
          definition: {
            schemaVersion: '2.5',
            tenantId,
            appId: applicationId,
            version: 1,
            name: 'Laptop Request',
            features: [],
            roles: [],
            pages: [],
          },
        })
        .then(
          () => undefined,
          (error: unknown) => error,
        );

      expect(result).toBeInstanceOf(UnprocessableEntityException);
      if (!(result instanceof UnprocessableEntityException)) return;

      const response = result.getResponse();
      expect(typeof response).toBe('object');
      if (typeof response !== 'object' || response === null) return;

      const errorResponse = response as {
        error: { code: string; issues: readonly { code: string }[] };
      };
      expect(errorResponse.error.code).toBe('DRAFT_VALIDATION_FAILED');
      const issues = errorResponse.error.issues;
      expect(
        issues.some((issue) => issue.code === 'CATALOG_VERSION_MISMATCH'),
      ).toBe(true);
      expect(repository.updateDraftRevision).not.toHaveBeenCalled();
    });
  });

  describe('validateDraft', () => {
    it('returns valid true when both schema and semantics pass', async () => {
      const res = await service.validateDraft(tenantId, applicationId, 1);
      expect(res).toEqual({
        valid: true,
        snapshotChecksum: 'a'.repeat(64),
        issues: [],
      });
      expect(schemaValidator.validate).toHaveBeenCalledWith(
        normalizedResult.definition,
      );
      expect(semanticValidator.validate).toHaveBeenCalledWith(
        normalizedResult.definition,
      );
    });

    it('returns valid false when schema fails without running semantic validator', async () => {
      schemaValidator.validate.mockReturnValueOnce({
        valid: false,
        issues: [
          {
            severity: 'error',
            code: 'SCHEMA_VALIDATION_ERROR',
            path: '/roles',
            message: 'must not be empty',
          },
        ],
      });

      const res = await service.validateDraft(tenantId, applicationId, 1);
      expect(res.valid).toBe(false);
      expect(res.issues).toHaveLength(1);
      expect(semanticValidator.validate).not.toHaveBeenCalled();
    });

    it('returns valid false when semantic validator reports issues', async () => {
      semanticValidator.validate.mockReturnValueOnce({
        valid: false,
        issues: [
          {
            severity: 'error',
            code: 'UNKNOWN_TASK_ROLE',
            path: '/steps/1/role',
            message: 'Task role does not exist',
            stepId: 'manager_review',
          },
        ],
      });

      const res = await service.validateDraft(tenantId, applicationId, 1);
      expect(res.valid).toBe(false);
      expect(res.issues[0]?.code).toBe('UNKNOWN_TASK_ROLE');
    });

    it('uses the v2.5 validator for v2.5 drafts', async () => {
      repository.findDraftDetails.mockResolvedValueOnce({
        ...repository.findDraftDetails.mock.results[0]?.value,
        schemaVersion: '2.5',
        definition: {
          schemaVersion: '2.5',
          tenantId,
          appId: applicationId,
          version: 1,
          name: 'Builder v2.5 app',
          features: [],
          roles: [],
          pages: [],
        },
        snapshotChecksum: 'b'.repeat(64),
      });
      appV2Validator.validate.mockReturnValueOnce({
        valid: false,
        issues: [
          {
            code: 'INVALID_BINDING',
            path: '/pages/0',
            message: 'Binding is invalid',
          },
        ],
      });

      const res = await service.validateDraft(tenantId, applicationId, 1);

      expect(res).toEqual({
        valid: false,
        snapshotChecksum: 'b'.repeat(64),
        issues: [
          {
            severity: 'error',
            code: 'INVALID_BINDING',
            path: '/pages/0',
            message: 'Binding is invalid',
          },
        ],
      });
      expect(appV2Validator.validate).toHaveBeenCalledWith(
        expect.objectContaining({ schemaVersion: '2.5' }),
        expect.objectContaining({ target: 'draft' }),
      );
      expect(schemaValidator.validate).not.toHaveBeenCalled();
      expect(semanticValidator.validate).not.toHaveBeenCalled();
    });

    it('validates an unsaved v2.5 definition when provided', async () => {
      const storedDefinition = {
        schemaVersion: '2.5',
        tenantId,
        appId: applicationId,
        version: 1,
        name: 'Stored draft',
        features: [],
        roles: [],
        pages: [],
      };
      const unsavedDefinition = {
        ...storedDefinition,
        name: 'Unsaved draft',
      };

      repository.findDraftDetails.mockResolvedValueOnce({
        ...repository.findDraftDetails.mock.results[0]?.value,
        schemaVersion: '2.5',
        definition: storedDefinition,
        snapshotChecksum: 'c'.repeat(64),
      });

      const res = await service.validateDraft(
        tenantId,
        applicationId,
        1,
        unsavedDefinition,
      );

      expect(res.snapshotChecksum).not.toBe('c'.repeat(64));
      expect(appV2Validator.validate).toHaveBeenCalledWith(
        unsavedDefinition,
        expect.objectContaining({ target: 'draft' }),
      );
    });
  });
});
