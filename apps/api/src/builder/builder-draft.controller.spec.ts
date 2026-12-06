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

import type { TenantContext } from '../identity/identity.types';
import { BadRequestException } from '@nestjs/common';
import type { IdempotencyService } from '../idempotency/idempotency.service';
import { REQUIRED_APP_PERMISSION } from '../identity/app-permission.decorator';
import { REQUIRED_ROLES } from '../identity/roles.decorator';
import { TENANT_CONTEXT_REQUIRED } from '../identity/tenant-context.decorator';
import { BuilderDraftController } from './builder-draft.controller';
import type { BuilderDraftService } from './builder-draft.service';

describe('BuilderDraftController', () => {
  const context: TenantContext = {
    user: {
      id: '11111111-1111-4111-8111-111111111111',
      subject: 'keycloak-subject',
      email: 'designer@example.test',
      displayName: 'Designer',
      status: 'active',
    },
    membership: {
      id: '22222222-2222-4222-8222-222222222222',
      status: 'active',
      tenant: {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        slug: 'tenant_alpha',
        name: 'Tenant Alpha',
        status: 'active',
      },
      roles: ['designer'],
    },
  };

  const appId = '33333333-3333-4333-8333-333333333333';
  const createdAt = new Date('2026-11-16T12:00:00.000Z');

  const draftDetailsResult = {
    applicationId: appId,
    appKey: 'laptop_request',
    appName: 'Laptop Request',
    appStatus: 'draft',
    versionId: '44444444-4444-4444-8444-444444444444',
    version: 1,
    versionStatus: 'draft',
    lockVersion: 1,
    revisionId: '55555555-5555-4555-8555-555555555555',
    revisionNo: 1,
    snapshotChecksum: 'a'.repeat(64),
    definition: {
      schemaVersion: '1.0' as const,
      appId: 'laptop_request',
      tenantId: 'tenant_alpha',
      version: 1,
      name: 'Laptop Request',
      roles: ['employee'],
      fields: [],
      steps: [],
      transitions: [],
    },
    sourceMappings: [],
    openIssues: [],
    createdAt,
    schemaVersion: '1.0',
    pinnedCatalogVersion: null,
  };

  const normalizedResult = {
    revisionId: '55555555-5555-4555-8555-555555555555',
    revisionNo: 1,
    lockVersion: 2,
    snapshotChecksum: 'b'.repeat(64),
    definition: draftDetailsResult.definition,
    sourceMappings: [],
    openIssues: [],
    createdAt,
  };

  const patchedResult = {
    revisionId: '66666666-6666-4666-8666-666666666666',
    revisionNo: 2,
    lockVersion: 2,
    snapshotChecksum: 'c'.repeat(64),
    createdAt,
  };

  const v25Definition = {
    schemaVersion: '2.5' as const,
    tenantId: context.membership.tenant.id,
    appId,
    version: 1,
    name: 'Laptop Request',
    features: [],
    roles: [],
    pages: [],
  };

  let getDraft: jest.Mock;
  let normalizeDraft: jest.Mock;
  let patchDraft: jest.Mock;
  let validateDraft: jest.Mock;
  let previewDraft: jest.Mock;
  let idempotency: {
    claim: jest.Mock;
    complete: jest.Mock;
    fail: jest.Mock;
  };
  let controller: BuilderDraftController;

  beforeEach(() => {
    getDraft = jest.fn().mockResolvedValue(draftDetailsResult);
    normalizeDraft = jest.fn().mockResolvedValue(normalizedResult);
    patchDraft = jest.fn().mockResolvedValue(patchedResult);
    validateDraft = jest.fn().mockResolvedValue({
      valid: true,
      snapshotChecksum: 'a'.repeat(64),
      issues: [],
    });
    previewDraft = jest.fn().mockResolvedValue({
      appId,
      version: 1,
      mode: 'preview',
      roleId: 'designer',
      viewport: 'desktop',
      snapshotChecksum: 'a'.repeat(64),
      snapshot: {
        schemaVersion: '2.5',
        name: 'Laptop Request',
        features: [],
        pages: [],
      },
      sampleData: {
        label: 'Dữ liệu thử - chỉ xem',
        readOnly: true,
        records: [],
      },
    });
    idempotency = {
      claim: jest.fn(),
      complete: jest.fn().mockResolvedValue(undefined),
      fail: jest.fn().mockResolvedValue(undefined),
    };

    controller = new BuilderDraftController(
      {
        getDraft,
        normalizeDraft,
        patchDraft,
        validateDraft,
        previewDraft,
      } as unknown as BuilderDraftService,
      idempotency as unknown as IdempotencyService,
    );
  });

  describe('GET :appId/drafts/:version', () => {
    it('returns draft details using verified tenant context', async () => {
      const response = await controller.get(appId, '1', context);

      expect(getDraft).toHaveBeenCalledWith(
        context.membership.tenant.id,
        appId,
        1,
      );
      expect(response).toEqual({
        appId,
        version: 1,
        status: 'draft',
        lockVersion: 1,
        revisionId: draftDetailsResult.revisionId,
        revisionNo: 1,
        snapshotChecksum: draftDetailsResult.snapshotChecksum,
        definition: draftDetailsResult.definition,
        sourceMappings: [],
        openIssues: [],
        createdAt: createdAt.toISOString(),
        schemaVersion: '1.0',
        pinnedCatalogVersion: null,
      });
    });

    it('uses app permission and tenant context without tenant role guard', () => {
      const handler = Object.getOwnPropertyDescriptor(
        BuilderDraftController.prototype,
        'get',
      )?.value as object;

      expect(Reflect.getMetadata(REQUIRED_ROLES, handler)).toBeUndefined();
      expect(Reflect.getMetadata(TENANT_CONTEXT_REQUIRED, handler)).toBe(true);
      expect(Reflect.getMetadata(REQUIRED_APP_PERMISSION, handler)).toEqual({
        permission: 'app.draft.read',
        appIdParam: 'appId',
      });
    });
  });

  describe('POST :appId/drafts/:version/normalize', () => {
    it('normalizes draft using verified tenant context', async () => {
      const response = await controller.normalize(appId, '1', {}, context);

      expect(normalizeDraft).toHaveBeenCalledWith({
        tenantId: context.membership.tenant.id,
        tenantSlug: context.membership.tenant.slug,
        applicationId: appId,
        version: 1,
        createdByMembershipId: context.membership.id,
        sourceRevisionId: undefined,
      });

      expect(response).toEqual({
        revisionId: normalizedResult.revisionId,
        revisionNo: 1,
        lockVersion: 2,
        snapshotChecksum: normalizedResult.snapshotChecksum,
        definition: normalizedResult.definition,
        sourceMappings: [],
        openIssues: [],
        createdAt: createdAt.toISOString(),
      });
    });

    it('requires Idempotency-Key when normalizing a v2.5 draft', async () => {
      getDraft.mockResolvedValueOnce({
        ...draftDetailsResult,
        schemaVersion: '2.5',
        pinnedCatalogVersion: '2026-11-demo-1',
      });

      await expect(
        controller.normalize(appId, '1', {}, context),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(normalizeDraft).not.toHaveBeenCalled();
      expect(idempotency.claim).not.toHaveBeenCalled();
    });

    it('claims and completes idempotency when normalizing a v2.5 draft', async () => {
      getDraft.mockResolvedValueOnce({
        ...draftDetailsResult,
        schemaVersion: '2.5',
        pinnedCatalogVersion: '2026-11-demo-1',
      });
      idempotency.claim.mockResolvedValueOnce({
        kind: 'claimed',
        requestHash: 'normalize-hash',
      });

      const response = await controller.normalize(
        appId,
        '1',
        {},
        context,
        'draft-normalize-1',
      );
      const payload = { sourceRevisionId: null };
      const scope = {
        tenantId: context.membership.tenant.id,
        applicationId: appId,
        actorMembershipId: context.membership.id,
        action: 'app.draft.normalize',
        idempotencyKey: 'draft-normalize-1',
      };

      expect(idempotency.claim).toHaveBeenCalledWith(scope, payload);
      expect(idempotency.complete).toHaveBeenCalledWith(
        scope,
        payload,
        200,
        response,
      );
      expect(response.createdAt).toBe(createdAt.toISOString());
    });

    it('uses app permission and tenant context without tenant role guard', () => {
      const handler = Object.getOwnPropertyDescriptor(
        BuilderDraftController.prototype,
        'normalize',
      )?.value as object;

      expect(Reflect.getMetadata(REQUIRED_ROLES, handler)).toBeUndefined();
      expect(Reflect.getMetadata(TENANT_CONTEXT_REQUIRED, handler)).toBe(true);
      expect(Reflect.getMetadata(REQUIRED_APP_PERMISSION, handler)).toEqual({
        permission: 'app.draft.write',
        appIdParam: 'appId',
      });
    });
  });

  describe('PATCH :appId/drafts/:version', () => {
    it('patches draft using verified tenant context and lockVersion', async () => {
      const response = await controller.patch(
        appId,
        '1',
        {
          lockVersion: 1,
          definition: draftDetailsResult.definition,
        },
        context,
      );

      expect(patchDraft).toHaveBeenCalledWith({
        tenantId: context.membership.tenant.id,
        applicationId: appId,
        version: 1,
        lockVersion: 1,
        definition: draftDetailsResult.definition,
        designMetadata: undefined,
        createdByMembershipId: context.membership.id,
      });

      expect(response).toEqual({
        revisionId: patchedResult.revisionId,
        revisionNo: 2,
        lockVersion: 2,
        snapshotChecksum: patchedResult.snapshotChecksum,
        createdAt: createdAt.toISOString(),
        issues: [],
      });
    });

    it('requires Idempotency-Key when updating a v2.5 draft', async () => {
      getDraft.mockResolvedValueOnce({
        ...draftDetailsResult,
        schemaVersion: '2.5',
        pinnedCatalogVersion: '2026-11-demo-1',
      });

      await expect(
        controller.patch(
          appId,
          '1',
          { lockVersion: 1, definition: v25Definition },
          context,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(patchDraft).not.toHaveBeenCalled();
      expect(idempotency.claim).not.toHaveBeenCalled();
    });

    it('claims and completes idempotency for a v2.5 draft update', async () => {
      getDraft.mockResolvedValueOnce({
        ...draftDetailsResult,
        schemaVersion: '2.5',
        pinnedCatalogVersion: '2026-11-demo-1',
      });
      idempotency.claim.mockResolvedValueOnce({
        kind: 'claimed',
        requestHash: 'request-hash',
      });

      const response = await controller.patch(
        appId,
        '1',
        { lockVersion: 1, definition: v25Definition },
        context,
        'draft-save-1',
      );
      const payload = {
        lockVersion: 1,
        definition: v25Definition,
        designMetadata: null,
      };
      const scope = {
        tenantId: context.membership.tenant.id,
        applicationId: appId,
        actorMembershipId: context.membership.id,
        action: 'app.draft.write',
        idempotencyKey: 'draft-save-1',
      };

      expect(idempotency.claim).toHaveBeenCalledWith(scope, payload);
      expect(idempotency.complete).toHaveBeenCalledWith(
        scope,
        payload,
        200,
        response,
      );
      expect(response.createdAt).toBe(createdAt.toISOString());
    });

    it('replays a completed idempotent v2.5 draft update without writing again', async () => {
      getDraft.mockResolvedValueOnce({
        ...draftDetailsResult,
        schemaVersion: '2.5',
        pinnedCatalogVersion: '2026-11-demo-1',
      });
      const replay = {
        revisionId: patchedResult.revisionId,
        revisionNo: patchedResult.revisionNo,
        lockVersion: patchedResult.lockVersion,
        snapshotChecksum: patchedResult.snapshotChecksum,
        createdAt: createdAt.toISOString(),
      };
      idempotency.claim.mockResolvedValueOnce({
        kind: 'replay',
        status: 'completed',
        responseStatus: 200,
        responseBody: replay,
      });

      await expect(
        controller.patch(
          appId,
          '1',
          { lockVersion: 1, definition: v25Definition },
          context,
          'draft-save-1',
        ),
      ).resolves.toEqual(replay);

      expect(patchDraft).not.toHaveBeenCalled();
      expect(idempotency.complete).not.toHaveBeenCalled();
    });

    it('uses app permission and tenant context without tenant role guard', () => {
      const handler = Object.getOwnPropertyDescriptor(
        BuilderDraftController.prototype,
        'patch',
      )?.value as object;

      expect(Reflect.getMetadata(REQUIRED_ROLES, handler)).toBeUndefined();
      expect(Reflect.getMetadata(TENANT_CONTEXT_REQUIRED, handler)).toBe(true);
      expect(Reflect.getMetadata(REQUIRED_APP_PERMISSION, handler)).toEqual({
        permission: 'app.draft.write',
        appIdParam: 'appId',
      });
    });
  });

  describe('POST :appId/drafts/:version/validate', () => {
    it('validates draft using verified tenant context', async () => {
      const response = await controller.validate(appId, '1', {}, context);

      expect(validateDraft).toHaveBeenCalledWith(
        context.membership.tenant.id,
        appId,
        1,
        undefined,
      );
      expect(response).toEqual({
        valid: true,
        snapshotChecksum: 'a'.repeat(64),
        issues: [],
      });
    });

    it('passes an unsaved definition to the validator when provided', async () => {
      const definition = {
        schemaVersion: '2.5',
        tenantId: context.membership.tenant.id,
        appId,
        version: 1,
        name: 'Unsaved draft',
        features: [],
        roles: [],
        pages: [],
      };

      await controller.validate(appId, '1', { definition }, context);

      expect(validateDraft).toHaveBeenCalledWith(
        context.membership.tenant.id,
        appId,
        1,
        definition,
      );
    });

    it('uses app permission and tenant context without tenant role guard', () => {
      const handler = Object.getOwnPropertyDescriptor(
        BuilderDraftController.prototype,
        'validate',
      )?.value as object;

      expect(Reflect.getMetadata(REQUIRED_ROLES, handler)).toBeUndefined();
      expect(Reflect.getMetadata(TENANT_CONTEXT_REQUIRED, handler)).toBe(true);
      expect(Reflect.getMetadata(REQUIRED_APP_PERMISSION, handler)).toEqual({
        permission: 'app.draft.validate',
        appIdParam: 'appId',
      });
    });
  });

  describe('POST :appId/drafts/:version/preview', () => {
    it('previews a draft with the verified tenant context', async () => {
      const response = await controller.preview(
        appId,
        '1',
        { roleId: 'designer', viewport: 'desktop' },
        context,
      );

      expect(previewDraft).toHaveBeenCalledWith(
        context.membership.tenant.id,
        appId,
        1,
        { roleId: 'designer', viewport: 'desktop' },
      );
      expect(response.mode).toBe('preview');
      expect(response.sampleData.readOnly).toBe(true);
    });

    it('uses draft validation permission and tenant context', () => {
      const handler = Object.getOwnPropertyDescriptor(
        BuilderDraftController.prototype,
        'preview',
      )?.value as object;

      expect(Reflect.getMetadata(REQUIRED_ROLES, handler)).toBeUndefined();
      expect(Reflect.getMetadata(TENANT_CONTEXT_REQUIRED, handler)).toBe(true);
      expect(Reflect.getMetadata(REQUIRED_APP_PERMISSION, handler)).toEqual({
        permission: 'app.draft.validate',
        appIdParam: 'appId',
      });
    });
  });
});
