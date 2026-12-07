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
  BuilderApplicationNotFoundError,
  BuilderApplicationRepository,
  BuilderBaseVersionNotFoundError,
  BuilderBaseVersionNotPublishedError,
  BuilderDraftVersionExistsError,
} from './builder-application.repository';
import { BuilderApplicationService } from './builder-application.service';
import { builderJsonChecksum } from './builder-checksum';

describe('BuilderApplicationService', () => {
  const command = {
    tenantId: '11111111-1111-4111-8111-111111111111',
    createdByMembershipId: '22222222-2222-4222-8222-222222222222',
    appKey: 'blank_request',
    name: 'Blank request',
    goal: 'Build a workflow manually',
    departmentRefs: ['operations'],
  };
  const created = {
    appId: '33333333-3333-4333-8333-333333333333',
    appKey: command.appKey,
    name: command.name,
    status: 'draft' as const,
    versionId: '44444444-4444-4444-8444-444444444444',
    version: 1,
    versionStatus: 'draft' as const,
    lockVersion: 1,
  };

  let createDraft: jest.MockedFunction<
    BuilderApplicationRepository['createDraft']
  >;
  let createDraftVersion: jest.MockedFunction<
    BuilderApplicationRepository['createDraftVersion']
  >;
  let service: BuilderApplicationService;

  beforeEach(() => {
    createDraft = jest.fn().mockResolvedValue(created);
    createDraftVersion = jest.fn();
    const repository = { createDraft, createDraftVersion };
    service = new BuilderApplicationService(
      repository as unknown as BuilderApplicationRepository,
      {
        getFeatures: () => ({ catalogVersion: '2026-11-demo-1', features: [] }),
        getPreset: () => undefined,
      } as never,
    );
  });

  it('creates a blank schema-v1 draft with a stable checksum', async () => {
    await expect(service.createBlankDraft(command)).resolves.toEqual(created);
    expect(createDraft).toHaveBeenCalledWith({
      tenantId: command.tenantId,
      createdByMembershipId: command.createdByMembershipId,
      appKey: command.appKey,
      name: command.name,
      goal: command.goal,
      departmentRefs: command.departmentRefs,
      schemaVersion: '1.0',
      initialDefinition: {},
      definitionChecksum: builderJsonChecksum({}),
    });
  });

  it('defaults optional department references to an empty list', async () => {
    await service.createBlankDraft({
      tenantId: command.tenantId,
      createdByMembershipId: command.createdByMembershipId,
      appKey: command.appKey,
      name: command.name,
    });

    expect(createDraft).toHaveBeenCalledWith(
      expect.objectContaining({ departmentRefs: [] }),
    );
  });

  it('creates a v2.5 draft with empty editable sections and catalog pin', async () => {
    await service.createBlankDraft({
      ...command,
      schemaVersion: '2.5',
      startingPoint: 'blank',
      presetVersion: 1,
    });

    expect(createDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        schemaVersion: '2.5',
        pinnedCatalogVersion: '2026-11-demo-1',
        initialDefinition: {
          schemaVersion: '2.5',
          tenantId: command.tenantId,
          appId: '__assigned_after_insert__',
          version: 1,
          name: command.name,
          startingPoint: 'blank',
          features: [],
          roles: [],
          pages: [],
        },
      }),
    );
  });

  it('seeds only the selected preset features, not permissions', async () => {
    const catalog = {
      getFeatures: () => ({ catalogVersion: '2026-11-demo-1', features: [] }),
      getPreset: () => ({
        id: 'crm' as const,
        version: 1 as const,
        suggestedFeatures: ['crm.customers', 'crm.opportunities'],
      }),
    };
    service = new BuilderApplicationService(
      { createDraft } as unknown as BuilderApplicationRepository,
      catalog as never,
    );

    await service.createBlankDraft({
      ...command,
      schemaVersion: '2.5',
      startingPoint: 'crm',
      presetVersion: 1,
    });

    const input = createDraft.mock.calls[0]?.[0];
    expect(input).toBeDefined();
    if (!input) return;

    const definition = input.initialDefinition as {
      startingPoint: string;
      features: readonly { id: string; version: number }[];
    };
    expect(definition.startingPoint).toBe('crm');
    expect(definition.features).toEqual([
      { id: 'crm.customers', version: 1 },
      { id: 'crm.opportunities', version: 1 },
    ]);
  });

  it('seeds the catalog HR features for the HR starter', async () => {
    const catalog = {
      getFeatures: () => ({ catalogVersion: '2026-11-demo-1', features: [] }),
      getPreset: () => ({
        id: 'hr' as const,
        version: 1 as const,
        suggestedFeatures: ['hr.employees', 'hr.attendance'],
      }),
    };
    service = new BuilderApplicationService(
      { createDraft } as unknown as BuilderApplicationRepository,
      catalog as never,
    );

    await service.createBlankDraft({
      ...command,
      schemaVersion: '2.5',
      startingPoint: 'hr',
      presetVersion: 1,
    });

    const input = createDraft.mock.calls[0]?.[0];
    expect(input).toBeDefined();
    if (!input) return;

    const definition = input.initialDefinition as {
      startingPoint: string;
      features: readonly { id: string; version: number }[];
    };
    expect(definition.startingPoint).toBe('hr');
    expect(definition.features).toEqual([
      { id: 'hr.employees', version: 1 },
      { id: 'hr.attendance', version: 1 },
    ]);
  });

  it('maps missing application and base version errors to the public contract', async () => {
    createDraftVersion.mockRejectedValueOnce(
      new BuilderApplicationNotFoundError(),
    );
    await expect(
      service.createDraftVersion({
        tenantId: command.tenantId,
        applicationId: '33333333-3333-4333-8333-333333333333',
        baseVersion: 1,
        createdByMembershipId: command.createdByMembershipId,
      }),
    ).rejects.toMatchObject({
      status: 404,
      response: { error: { code: 'APPLICATION_NOT_FOUND' } },
    });

    createDraftVersion.mockRejectedValueOnce(
      new BuilderBaseVersionNotFoundError(),
    );
    await expect(
      service.createDraftVersion({
        tenantId: command.tenantId,
        applicationId: '33333333-3333-4333-8333-333333333333',
        baseVersion: 1,
        createdByMembershipId: command.createdByMembershipId,
      }),
    ).rejects.toMatchObject({
      status: 404,
      response: { error: { code: 'BASE_VERSION_NOT_FOUND' } },
    });
  });

  it('maps unpublished and duplicate versions to the public contract', async () => {
    createDraftVersion.mockRejectedValueOnce(
      new BuilderBaseVersionNotPublishedError(),
    );
    await expect(
      service.createDraftVersion({
        tenantId: command.tenantId,
        applicationId: '33333333-3333-4333-8333-333333333333',
        baseVersion: 1,
        createdByMembershipId: command.createdByMembershipId,
      }),
    ).rejects.toMatchObject({
      status: 422,
      response: { error: { code: 'BASE_VERSION_NOT_PUBLISHED' } },
    });

    createDraftVersion.mockRejectedValueOnce(
      new BuilderDraftVersionExistsError(),
    );
    await expect(
      service.createDraftVersion({
        tenantId: command.tenantId,
        applicationId: '33333333-3333-4333-8333-333333333333',
        baseVersion: 1,
        createdByMembershipId: command.createdByMembershipId,
      }),
    ).rejects.toMatchObject({
      status: 409,
      response: { error: { code: 'VERSION_ALREADY_EXISTS' } },
    });
  });
});
