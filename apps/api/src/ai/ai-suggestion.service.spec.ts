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
import type { BuilderDraftService } from '../builder/builder-draft.service';
import type { CatalogService } from '../catalog/catalog.service';
import type { AppAuthorizationService } from '../identity/app-authorization.service';
import type { AppV2Validator } from '../validator/app-v2.validator';
import type { AiConfig } from './ai.config';
import type { AiIndexRepository, SearchChunk } from './ai-index.repository';
import { AiSuggestionService } from './ai-suggestion.service';
import type { OwnSourceAccess } from './own-source-access';

describe('workflow suggestions', () => {
  const requirePermission = jest.fn();
  const getDraft = jest.fn();
  const publishedVersion = jest.fn();
  const search = jest.fn();
  const canRead = jest.fn();
  const title = jest.fn();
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
  const chunk: SearchChunk = {
    id: 'chunk',
    source_id: 'source',
    kind: 'published_config',
    stored_file_id: null,
    version: 1,
    auth_revision: 1,
    content: 'Follow the approved workflow',
    score: 0.8,
  };
  let service: AiSuggestionService;

  beforeEach(() => {
    jest.clearAllMocks();
    requirePermission.mockResolvedValue({});
    getDraft.mockResolvedValue(draft);
    publishedVersion.mockResolvedValue('version-id');
    search.mockResolvedValue([chunk]);
    canRead.mockResolvedValue(true);
    title.mockResolvedValue('Published configuration');
    embed.mockResolvedValue([[1, 0]]);
    generate.mockResolvedValue(
      JSON.stringify({
        suggestion: definition,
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
      { publishedVersion, search } as unknown as AiIndexRepository,
      { canRead, title } as unknown as OwnSourceAccess,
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
      { enabled: true } as AiConfig,
      { requireEnabled, requireAllowed } as never,
    );
  });
  const suggest = () => service.suggest('tenant', 'app', 'member', 2);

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

  it('uses the draft name in the retrieval query', async () => {
    getDraft.mockResolvedValue({
      ...draft,
      definition: { ...definition, name: 'Quy trình nghỉ phép' },
    });
    await suggest();
    expect(embed).toHaveBeenCalledWith([
      expect.stringContaining('Quy trình nghỉ phép'),
    ]);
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
          sourceKind: 'published_config',
          sourceId: 'source',
          sourceVersion: 1,
          chunkRef: 'chunk',
          appId: 'app',
          title: 'Published configuration',
        },
      ],
    });
    expect(getDraft).toHaveBeenCalledTimes(2);
    expect(validate).toHaveBeenCalledTimes(1);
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

  it('rejects invalid schema and another app draft', async () => {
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
        suggestion: { ...definition, appId: 'other-app' },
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

  it.each([
    { tenantId: 'another-tenant' },
    { name: 'Renamed app' },
    { schemaVersion: '2.4' },
    { version: 3 },
  ])(
    'rejects a model that changes an immutable draft field: %p',
    async (change) => {
      generate.mockResolvedValueOnce(
        JSON.stringify({
          suggestion: { ...definition, ...change },
          citationIndexes: [1],
        }),
      );
      expect(await suggest()).toEqual({
        status: 'unavailable',
        reason: 'temporarily_unavailable',
        retryable: true,
        citations: [],
      });
      expect(validate).not.toHaveBeenCalled();
    },
  );

  it('drops proposal if a source is revoked while the model runs', async () => {
    canRead.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect(await suggest()).toEqual({ status: 'no_evidence', citations: [] });
    expect(title).not.toHaveBeenCalled();
  });
});
