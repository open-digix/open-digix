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

import { ForbiddenException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import type { BuilderAiSourceService } from '../builder/builder-ai-source.service';
import type { BuilderDraftService } from '../builder/builder-draft.service';
import type { CatalogService } from '../catalog/catalog.service';
import type { AppAuthorizationService } from '../identity/app-authorization.service';
import type { AppV2Validator } from '../validator/app-v2.validator';
import type { AiConfig } from './ai.config';
import { AiSuggestionService } from './ai-suggestion.service';

describe('workflow suggestions', () => {
  const requirePermission = jest.fn();
  const getDraft = jest.fn();
  const readEvidence = jest.fn();
  const embed = jest.fn();
  const generate = jest.fn();
  const validate = jest.fn();
  const record = jest.fn();
  const requireEnabled = jest.fn();
  const requireAllowed = jest.fn();
  const definition = {
    appId: 'app',
    version: 2,
    schemaVersion: '2.5',
    tenantId: 'tenant',
    name: 'Synthetic app',
  };
  const draft = {
    definition,
    versionStatus: 'draft',
    schemaVersion: '2.5',
    snapshotChecksum: 'a'.repeat(64),
    lockVersion: 7,
  };
  let service: AiSuggestionService;

  beforeEach(() => {
    jest.clearAllMocks();
    requirePermission.mockResolvedValue({});
    getDraft.mockResolvedValue(draft);
    readEvidence.mockResolvedValue([]);
    embed.mockResolvedValue([[1, 0]]);
    generate.mockResolvedValue(
      JSON.stringify({
        patch: [],
        citationIndexes: [1],
      }),
    );
    validate.mockReturnValue({ valid: true, issues: [] });
    record.mockResolvedValue({});
    requireEnabled.mockResolvedValue({});
    requireAllowed.mockResolvedValue(undefined);
    service = new AiSuggestionService(
      { requirePermission } as unknown as AppAuthorizationService,
      { getDraft } as unknown as BuilderDraftService,
      { model: { id: 'test', dimensions: 2 }, embed, generate },
      { validate } as unknown as AppV2Validator,
      {
        getFeatures: () => ({ catalogVersion: 'test', features: [] }),
      } as unknown as CatalogService,
      {
        getContext: () => ({
          workflowTriggers: [],
          systemPermissions: [],
          componentVersions: {},
        }),
      },
      { record } as unknown as AuditService,
      {
        enabled: true,
        suggestionMaxTokens: 4096,
        suggestionTimeoutMs: 120000,
      } as AiConfig,
      { requireEnabled, requireAllowed } as never,
      { readEvidence } as unknown as BuilderAiSourceService,
    );
  });
  const suggest = () => service.suggest('tenant', 'app', 'member', 2);

  it('uses an unsaved draft snapshot for preview without writing it', async () => {
    const unsavedDefinition = {
      ...definition,
      name: 'Unsaved app name',
    };

    await expect(
      service.suggest('tenant', 'app', 'member', 2, {
        definition: unsavedDefinition,
        baseLockVersion: draft.lockVersion,
        baseSnapshotChecksum: draft.snapshotChecksum,
      }),
    ).resolves.toMatchObject({ status: 'suggested' });

    expect(generate).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringContaining('Unsaved app name'),
      expect.stringContaining('Unsaved app name'),
      expect.any(AbortSignal),
      { maxTokens: 4096, timeoutMs: 120000 },
    );
    expect(getDraft).toHaveBeenCalledTimes(2);
  });

  it('returns a safe permission repair when the model contract is malformed', async () => {
    const invalidDefinition = {
      ...definition,
      roles: [{ id: 'buyer', permissions: [] }],
      pages: [
        {
          id: 'page',
          components: [{ id: 'component', visibleToRoles: ['buyer'] }],
        },
      ],
    };
    getDraft.mockResolvedValue({ ...draft, definition: invalidDefinition });
    generate.mockResolvedValueOnce('not-json');
    validate
      .mockReturnValueOnce({
        valid: false,
        issues: [
          {
            code: 'ROLE_LACKS_PERMISSION',
            path: '/pages/0/components/0/visibleToRoles',
            message: 'Role buyer lacks erp.materials.materials.read.',
          },
        ],
      })
      .mockReturnValue({ valid: true, issues: [] });

    await expect(suggest()).resolves.toMatchObject({
      status: 'suggested',
      patch: [
        {
          op: 'add',
          path: '/roles/0/permissions/-',
          value: 'erp.materials.materials.read',
        },
      ],
    });
  });

  it('requires draft write permission without requiring runtime ai.ask', async () => {
    requirePermission.mockRejectedValueOnce(new ForbiddenException());
    await expect(suggest()).rejects.toThrow(ForbiddenException);
    expect(
      requirePermission.mock.calls.map((call: unknown[]) => call[1]),
    ).toEqual(['app.draft.write']);
    expect(getDraft).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
  });

  it('allows a draft editor without runtime ai.ask', async () => {
    await expect(suggest()).resolves.toMatchObject({ status: 'suggested' });
    expect(requirePermission).toHaveBeenCalledWith(
      { tenantId: 'tenant', applicationId: 'app', membershipId: 'member' },
      'app.draft.write',
    );
    expect(
      requirePermission.mock.calls.map((call: unknown[]) => call[1]),
    ).not.toContain('ai.ask');
  });

  it('includes the current draft name in the model context', async () => {
    getDraft.mockResolvedValue({
      ...draft,
      definition: { ...definition, name: 'Quy trình nghỉ phép' },
    });
    await suggest();
    expect(generate).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringContaining('Quy trình nghỉ phép'),
      expect.stringContaining('Quy trình nghỉ phép'),
      expect.any(AbortSignal),
      { maxTokens: 4096, timeoutMs: 120000 },
    );
  });

  it('validates a complete proposal without writing the draft', async () => {
    expect(await suggest()).toEqual({
      status: 'suggested',
      suggestion: definition,
      snapshotChecksum: draft.snapshotChecksum,
      lockVersion: 7,
      patch: [],
      citations: [
        {
          sourceType: 'own',
          sourceKind: 'builder_draft',
          sourceId: 'builder-draft:app:2',
          sourceVersion: 2,
          chunkRef: 'builder-draft:2',
          appId: 'app',
          title: 'Bản nháp hiện tại',
        },
      ],
    });
    expect(getDraft).toHaveBeenCalledTimes(2);
    expect(validate).toHaveBeenCalledTimes(2);
    expect(validate).toHaveBeenCalledWith(
      definition,
      expect.objectContaining({
        target: 'draft',
        scope: { tenantId: 'tenant', appId: 'app', version: 2 },
      }),
    );
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ai.suggest_workflow',
      }),
    );
  });

  it('applies a validated JSON patch to the current draft', async () => {
    generate.mockResolvedValueOnce(
      JSON.stringify({
        patch: [{ op: 'add', path: '/description', value: 'Được AI gợi ý' }],
        citationIndexes: [1],
      }),
    );

    await expect(suggest()).resolves.toMatchObject({
      status: 'suggested',
      suggestion: { ...definition, description: 'Được AI gợi ý' },
      patch: [{ op: 'add', path: '/description', value: 'Được AI gợi ý' }],
    });
  });

  it('rejects invalid schema and another app draft', async () => {
    validate.mockReturnValueOnce({ valid: true, issues: [] });
    validate.mockReturnValueOnce({
      valid: false,
      issues: [{ code: 'INVALID' }],
    });
    expect(await suggest()).toEqual({
      status: 'unavailable',
      reason: 'temporarily_unavailable',
      retryable: true,
      citations: [],
    });
    generate.mockResolvedValueOnce(
      JSON.stringify({
        patch: [{ op: 'replace', path: '/appId', value: 'other-app' }],
        citationIndexes: [1],
      }),
    );
    expect(await suggest()).toEqual({
      status: 'unavailable',
      reason: 'temporarily_unavailable',
      retryable: true,
      citations: [],
    });
  });

  it('does not send draft or catalog when config egress is denied', async () => {
    requireAllowed.mockRejectedValueOnce(new ForbiddenException());
    await expect(suggest()).rejects.toThrow(ForbiddenException);
    expect(generate).not.toHaveBeenCalled();
    expect(requireAllowed).toHaveBeenCalledWith('tenant', ['published_config']);
  });

  it('adds optional Builder documents only after file egress is allowed', async () => {
    readEvidence.mockResolvedValueOnce([
      {
        sourceId: 'builder-file-source',
        sourceVersion: 1,
        chunkRef: 'builder-file-source:1',
        title: 'Quy trinh phe duyet.txt',
        content: 'Quy trinh phe duyet yeu cau mua hang',
      },
    ]);
    generate.mockResolvedValueOnce(
      JSON.stringify({
        patch: [],
        citationIndexes: [3],
      }),
    );

    await expect(suggest()).resolves.toMatchObject({
      status: 'suggested',
      citations: [
        expect.objectContaining({
          sourceKind: 'builder_file',
          sourceId: 'builder-file-source',
        }),
      ],
    });
    expect(requireAllowed).toHaveBeenNthCalledWith(1, 'tenant', [
      'published_config',
    ]);
    expect(requireAllowed).toHaveBeenNthCalledWith(2, 'tenant', ['file']);
    expect(generate).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringContaining('Quy trinh phe duyet.txt'),
      expect.any(String),
      expect.any(AbortSignal),
      { maxTokens: 4096, timeoutMs: 120000 },
    );
  });

  it.each([
    { tenantId: 'another-tenant' },
    { name: 'Renamed app' },
    { schemaVersion: '2.4' },
    { version: 3 },
  ])(
    'rejects a model that changes an immutable draft field: %p',
    async (change: Record<string, unknown>) => {
      generate.mockResolvedValueOnce(
        JSON.stringify({
          patch: [
            {
              op: 'replace',
              path: `/${Object.keys(change)[0]}`,
              value: Object.values(change)[0],
            },
          ],
          citationIndexes: [1],
        }),
      );
      expect(await suggest()).toEqual({
        status: 'unavailable',
        reason: 'temporarily_unavailable',
        retryable: true,
        citations: [],
      });
      expect(validate).toHaveBeenCalledTimes(1);
    },
  );

  it('drops proposal if draft permission is revoked while the model runs', async () => {
    requirePermission
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new ForbiddenException());
    expect(await suggest()).toEqual({ status: 'no_evidence', citations: [] });
  });
});
