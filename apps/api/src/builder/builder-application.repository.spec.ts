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

import type { Pool } from 'pg';
import { ApplicationAclBootstrapService } from '../identity/application-acl-bootstrap.service';
import { BuilderApplicationRepository } from './builder-application.repository';
import { builderJsonChecksum } from './builder-checksum';

describe('BuilderApplicationRepository', () => {
  const input = {
    tenantId: '11111111-1111-4111-8111-111111111111',
    createdByMembershipId: '22222222-2222-4222-8222-222222222222',
    appKey: 'purchase_request',
    name: 'Purchase request',
    goal: 'Control purchase approvals',
    departmentRefs: ['finance', 'operations'],
    templateKey: 'purchase_v1',
    schemaVersion: '1.0',
    initialDefinition: {},
    definitionChecksum: 'a'.repeat(64),
  };
  const applicationRow = {
    id: '33333333-3333-4333-8333-333333333333',
    app_key: input.appKey,
    name: input.name,
    status: 'draft',
  };
  const versionRow = {
    id: '44444444-4444-4444-8444-444444444444',
    version: 1,
    status: 'draft',
    lock_version: 1,
  };

  let query: jest.Mock;
  let release: jest.Mock;
  let aclBootstrap: { initialize: jest.Mock };
  let repository: BuilderApplicationRepository;

  beforeEach(() => {
    query = jest.fn();
    release = jest.fn();
    aclBootstrap = { initialize: jest.fn().mockResolvedValue(undefined) };
    const pool = {
      connect: jest.fn().mockResolvedValue({ query, release }),
      query,
    };
    repository = new BuilderApplicationRepository(
      pool as unknown as Pool,
      aclBootstrap as unknown as ApplicationAclBootstrapService,
    );
  });

  it('creates an application and its first draft version atomically', async () => {
    query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [applicationRow] })
      .mockResolvedValueOnce({ rows: [versionRow] })
      .mockResolvedValueOnce({ rows: [] });

    await expect(repository.createDraft(input)).resolves.toEqual({
      appId: applicationRow.id,
      appKey: input.appKey,
      name: input.name,
      status: 'draft',
      versionId: versionRow.id,
      version: 1,
      versionStatus: 'draft',
      lockVersion: 1,
    });

    expect(query).toHaveBeenNthCalledWith(1, 'BEGIN');
    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('INSERT INTO applications'),
      [
        input.tenantId,
        input.appKey,
        input.name,
        input.goal,
        JSON.stringify(input.departmentRefs),
        input.templateKey,
      ],
    );
    expect(aclBootstrap.initialize).toHaveBeenCalledWith(expect.anything(), {
      tenantId: input.tenantId,
      applicationId: applicationRow.id,
      creatorMembershipId: input.createdByMembershipId,
    });
    expect(query).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('INSERT INTO application_versions'),
      [
        input.tenantId,
        applicationRow.id,
        input.schemaVersion,
        JSON.stringify({}),
        builderJsonChecksum({}),
        null,
        input.createdByMembershipId,
      ],
    );
    expect(query).toHaveBeenNthCalledWith(4, 'COMMIT');
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('lists applications through the membership app permission query', async () => {
    const updatedAt = '2026-01-01T00:00:00.000Z';
    query.mockResolvedValueOnce({
      rows: [
        {
          app_id: applicationRow.id,
          app_key: input.appKey,
          name: input.name,
          app_status: 'draft',
          updated_at: updatedAt,
          schema_version: '1.0',
          version: 1,
          version_status: 'draft',
          lock_version: 1,
          definition_checksum: 'b'.repeat(64),
          pinned_catalog_version: null,
        },
      ],
    });

    await expect(
      repository.listAccessibleApplications(
        input.tenantId,
        input.createdByMembershipId,
      ),
    ).resolves.toEqual([
      {
        appId: applicationRow.id,
        appKey: input.appKey,
        name: input.name,
        appStatus: 'draft',
        updatedAt,
        schemaVersion: '1.0',
        version: 1,
        versionStatus: 'draft',
        lockVersion: 1,
        snapshotChecksum: 'b'.repeat(64),
        pinnedCatalogVersion: null,
      },
    ]);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('app.draft.read'),
      [input.tenantId, input.createdByMembershipId],
    );
  });

  it('retires an active or draft application', async () => {
    query.mockResolvedValueOnce({
      rows: [{ id: applicationRow.id }],
    });

    await expect(
      repository.retireApplication(input.tenantId, applicationRow.id),
    ).resolves.toEqual({
      appId: applicationRow.id,
      status: 'retired',
    });
  });

  it('creates the next v2.5 draft from a published version atomically', async () => {
    query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          {
            application_id: applicationRow.id,
            version_id: versionRow.id,
            version: 1,
            version_status: 'published',
            schema_version: '2.5',
            definition: {
              schemaVersion: '2.5',
              appId: applicationRow.id,
              tenantId: input.tenantId,
              version: 1,
              name: input.name,
              features: [],
              roles: [],
              pages: [],
            },
            definition_checksum: 'a'.repeat(64),
            pinned_catalog_version: '2026-11-demo-1',
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: '55555555-5555-4555-8555-555555555555',
            version: 2,
            status: 'draft',
            schema_version: '2.5',
            lock_version: 1,
            definition_checksum: 'b'.repeat(64),
            pinned_catalog_version: '2026-11-demo-1',
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] });

    await expect(
      repository.createDraftVersion({
        tenantId: input.tenantId,
        applicationId: applicationRow.id,
        baseVersion: 1,
        createdByMembershipId: input.createdByMembershipId,
      }),
    ).resolves.toEqual({
      appId: applicationRow.id,
      versionId: '55555555-5555-4555-8555-555555555555',
      version: 2,
      status: 'draft',
      schemaVersion: '2.5',
      lockVersion: 1,
      snapshotChecksum: 'b'.repeat(64),
      pinnedCatalogVersion: '2026-11-demo-1',
      baseVersion: 1,
    });

    expect(query).toHaveBeenNthCalledWith(1, 'BEGIN');
    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('FOR UPDATE'),
      [input.tenantId, applicationRow.id, 1],
    );
    expect(query).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('INSERT INTO application_versions'),
      expect.arrayContaining([input.tenantId, applicationRow.id, 2]),
    );
    expect(query).toHaveBeenNthCalledWith(4, 'COMMIT');
  });

  it('does not create a draft from an unpublished base version', async () => {
    query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          {
            application_id: applicationRow.id,
            version_id: versionRow.id,
            version: 1,
            version_status: 'draft',
            schema_version: '2.5',
            definition: {},
            definition_checksum: 'a'.repeat(64),
            pinned_catalog_version: null,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] });

    await expect(
      repository.createDraftVersion({
        tenantId: input.tenantId,
        applicationId: applicationRow.id,
        baseVersion: 1,
        createdByMembershipId: input.createdByMembershipId,
      }),
    ).rejects.toThrow('base application version is not published');
    expect(query).toHaveBeenLastCalledWith('ROLLBACK');
  });

  it('distinguishes a missing application from a missing base version', async () => {
    query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    await expect(
      repository.createDraftVersion({
        tenantId: input.tenantId,
        applicationId: applicationRow.id,
        baseVersion: 1,
        createdByMembershipId: input.createdByMembershipId,
      }),
    ).rejects.toThrow('application was not found');

    query.mockReset();
    query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });

    await expect(
      repository.createDraftVersion({
        tenantId: input.tenantId,
        applicationId: applicationRow.id,
        baseVersion: 1,
        createdByMembershipId: input.createdByMembershipId,
      }),
    ).rejects.toThrow('base application version was not found');
    expect(query).toHaveBeenLastCalledWith('ROLLBACK');
  });

  it('clones a published v1 version without changing its schema', async () => {
    query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          {
            application_id: applicationRow.id,
            version_id: versionRow.id,
            version: 1,
            version_status: 'published',
            schema_version: '1.0',
            definition: {
              schemaVersion: '1.0',
              appId: 'purchase-request',
              tenantId: input.tenantId,
              version: 1,
              name: input.name,
              roles: ['employee'],
              fields: [],
              steps: [],
              transitions: [],
            },
            definition_checksum: 'a'.repeat(64),
            pinned_catalog_version: null,
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: '55555555-5555-4555-8555-555555555555',
            version: 2,
            status: 'draft',
            schema_version: '1.0',
            lock_version: 1,
            definition_checksum: 'b'.repeat(64),
            pinned_catalog_version: null,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] });

    await expect(
      repository.createDraftVersion({
        tenantId: input.tenantId,
        applicationId: applicationRow.id,
        baseVersion: 1,
        createdByMembershipId: input.createdByMembershipId,
      }),
    ).resolves.toEqual(
      expect.objectContaining({
        version: 2,
        schemaVersion: '1.0',
        baseVersion: 1,
      }),
    );
  });

  it('stores absent optional application metadata as null', async () => {
    query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [applicationRow] })
      .mockResolvedValueOnce({ rows: [versionRow] })
      .mockResolvedValueOnce({ rows: [] });

    await repository.createDraft({
      ...input,
      goal: undefined,
      templateKey: undefined,
    });

    expect(query).toHaveBeenNthCalledWith(2, expect.any(String), [
      input.tenantId,
      input.appKey,
      input.name,
      null,
      JSON.stringify(input.departmentRefs),
      null,
    ]);
  });

  it('rolls back and releases the client when creation fails', async () => {
    query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [applicationRow] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    await expect(repository.createDraft(input)).rejects.toThrow(
      'Database did not return the created application version',
    );
    expect(query).toHaveBeenLastCalledWith('ROLLBACK');
    expect(release).toHaveBeenCalledTimes(1);
  });
});
