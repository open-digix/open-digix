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

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { CatalogFeaturesResponse } from '../catalog/catalog.types';
import type { AppAuthorizationService } from '../identity/app-authorization.service';
import { RuntimeRepository } from './runtime.repository';
import { RuntimeDashboardRepository } from './runtime-dashboard.repository';
import { RuntimeService } from './runtime.service';

describe('RuntimeService', () => {
  const tenantId = 'tenant-a';
  const membershipId = 'membership-a';
  const applicationId = '11111111-1111-4111-8111-111111111111';
  const catalog: CatalogFeaturesResponse = {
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
      {
        id: 'hr.attendance',
        version: 1,
        domain: 'hr',
        resources: ['periods'],
        actions: [
          {
            resource: 'periods',
            action: 'read',
            permission: 'hr.attendance.periods.read',
          },
        ],
        permissions: ['hr.attendance.periods.read'],
        dependencies: [],
        components: ['table'],
        status: 'supported',
      },
    ],
  };

  function validDefinition(appId: string, version: number, name: string) {
    return {
      schemaVersion: '2.5',
      appId,
      version,
      name,
      features: [{ id: 'erp.materials', version: 1 }],
      pages: [
        {
          id: 'materials',
          label: 'Materials',
          path: '/materials',
          layout: 'single',
          components: [
            {
              id: 'materials-table',
              type: 'table',
              featureId: 'erp.materials',
              resource: 'materials',
              zone: 'main',
            },
          ],
        },
      ],
    };
  }

  function createService() {
    const repository = {
      findPublished: jest.fn(),
      listAccessiblePublished: jest.fn(),
    } as unknown as jest.Mocked<RuntimeRepository>;
    const dashboard = {
      count: jest.fn(),
    } as unknown as jest.Mocked<RuntimeDashboardRepository>;
    const authorization = {
      requireAppAccess: jest.fn().mockResolvedValue({
        tenantId,
        applicationId,
        membershipId,
        applicationStatus: 'active',
        roleCodes: ['employee'],
        permissions: ['erp.materials.materials.read'],
      }),
    } as unknown as jest.Mocked<AppAuthorizationService>;
    const catalogService = {
      getFeatures: jest.fn().mockReturnValue(catalog),
    };

    return {
      service: new RuntimeService(
        repository,
        dashboard,
        authorization,
        catalogService as never,
      ),
      repository,
      dashboard,
      authorization,
      catalogService,
    };
  }

  it('returns one runnable published app per accessible application', async () => {
    const { service, repository } = createService();
    repository.listAccessiblePublished.mockResolvedValue([
      {
        applicationId: 'app-b',
        version: 1,
        schemaVersion: '2.5',
        pinnedCatalogVersion: '2026-11-demo-1',
        snapshotChecksum: 'b'.repeat(64),
        definition: validDefinition('app-b', 1, 'CRM app'),
      },
      {
        applicationId: 'app-a',
        version: 2,
        schemaVersion: '2.5',
        pinnedCatalogVersion: '2026-11-demo-1',
        snapshotChecksum: 'a'.repeat(64),
        definition: validDefinition('app-a', 2, 'ERP app'),
      },
    ]);

    await expect(
      service.listRuntimeApplications(tenantId, membershipId),
    ).resolves.toEqual([
      expect.objectContaining({ appId: 'app-b', name: 'CRM app', version: 1 }),
      expect.objectContaining({ appId: 'app-a', name: 'ERP app', version: 2 }),
    ]);
  });

  it('lists a published attendance app for a periods.read-only member, but not an unauthorized member', async () => {
    const { service, repository, authorization } = createService();
    const record = {
      applicationId,
      version: 1,
      schemaVersion: '2.5',
      pinnedCatalogVersion: '2026-11-demo-1',
      snapshotChecksum: 'a'.repeat(64),
      definition: {
        ...validDefinition(applicationId, 1, 'Attendance'),
        features: [{ id: 'hr.attendance', version: 1 }],
        pages: [],
      },
    };
    repository.listAccessiblePublished.mockResolvedValue([record]);
    authorization.requireAppAccess.mockResolvedValue({
      tenantId,
      applicationId,
      membershipId,
      applicationStatus: 'active',
      roleCodes: ['period_reader'],
      permissions: ['hr.attendance.periods.read'],
    });
    await expect(
      service.listRuntimeApplications(tenantId, membershipId),
    ).resolves.toEqual([expect.objectContaining({ appId: applicationId })]);
    authorization.requireAppAccess.mockResolvedValue({
      tenantId,
      applicationId,
      membershipId,
      applicationStatus: 'active',
      roleCodes: ['inbox_approver'],
      permissions: ['hr.attendance.requests.approve'],
    });
    await expect(
      service.listRuntimeApplications(tenantId, membershipId),
    ).resolves.toEqual([expect.objectContaining({ appId: applicationId })]);
    authorization.requireAppAccess.mockResolvedValue({
      tenantId,
      applicationId,
      membershipId,
      applicationStatus: 'active',
      roleCodes: ['no_access'],
      permissions: [],
    });
    await expect(
      service.listRuntimeApplications(tenantId, membershipId),
    ).resolves.toEqual([]);
  });

  it('serves published HPDI pages without dropping the entire application', async () => {
    const { service, repository, authorization } = createService();
    const definition = validDefinition(applicationId, 3, 'ERP app');
    const hpdiDefinition = {
      ...definition,
      pages: [
        {
          id: 'overview',
          label: 'Overview',
          path: 'tong-quan',
          layout: 'hpdi_overview',
          visibleToRoles: ['warehouse'],
          components: (['H', 'P', 'D', 'I'] as const).map((zone) => ({
            id: `overview-${zone}`,
            type: 'metric',
            featureId: 'erp.materials',
            resource: 'materials',
            zone,
            visibleToRoles: ['warehouse'],
          })),
        },
        ...definition.pages,
      ],
    };
    const record = {
      applicationId,
      version: 3,
      schemaVersion: '2.5',
      pinnedCatalogVersion: '2026-11-demo-1',
      snapshotChecksum: 'a'.repeat(64),
      definition: hpdiDefinition,
    };
    authorization.requireAppAccess.mockResolvedValue({
      tenantId,
      applicationId,
      membershipId,
      applicationStatus: 'active',
      roleCodes: ['warehouse'],
      permissions: ['erp.materials.materials.read'],
    });
    repository.findPublished.mockResolvedValue(record);
    repository.listAccessiblePublished.mockResolvedValue([record]);

    const runtime = await service.getPublishedRuntime(
      tenantId,
      membershipId,
      applicationId,
    );
    const overview = runtime.pages.find((page) => page.id === 'overview');
    expect(overview?.layout).toBe('hpdi_overview');
    expect(overview?.components.map((component) => component.zone)).toEqual(
      expect.arrayContaining(['H', 'P', 'D', 'I']),
    );
    expect(runtime.effectiveRoleCodes).toEqual(['warehouse']);
    expect(runtime.effectivePermissions).toEqual([
      'erp.materials.materials.read',
    ]);
    await expect(
      service.listRuntimeApplications(tenantId, membershipId),
    ).resolves.toEqual([expect.objectContaining({ appId: applicationId })]);
  });

  it('keeps app pages visible to the admin role while enforcing component permissions', async () => {
    const { service, repository, authorization } = createService();
    authorization.requireAppAccess.mockResolvedValue({
      tenantId,
      applicationId,
      membershipId,
      applicationStatus: 'active',
      roleCodes: ['admin'],
      permissions: ['erp.materials.materials.read'],
    });
    repository.findPublished.mockResolvedValue({
      applicationId,
      version: 1,
      schemaVersion: '2.5',
      pinnedCatalogVersion: '2026-11-demo-1',
      snapshotChecksum: 'a'.repeat(64),
      definition: {
        schemaVersion: '2.5',
        appId: applicationId,
        version: 1,
        name: 'Materials app',
        features: [{ id: 'erp.materials', version: 1 }],
        pages: [
          {
            id: 'materials',
            label: 'Materials',
            path: '/materials',
            layout: 'single',
            visibleToRoles: ['warehouse'],
            components: [
              {
                id: 'materials-table',
                type: 'table',
                featureId: 'erp.materials',
                resource: 'materials',
                zone: 'main',
                visibleToRoles: ['warehouse'],
              },
              {
                id: 'materials-create',
                type: 'form',
                featureId: 'erp.materials',
                resource: 'materials',
                action: 'create',
                zone: 'main',
                visibleToRoles: ['warehouse'],
              },
            ],
          },
        ],
      },
    });

    const result = await service.getPublishedRuntime(
      tenantId,
      membershipId,
      applicationId,
    );

    expect(result.pages).toHaveLength(1);
    expect(result.pages[0].components.map(({ id }) => id)).toEqual([
      'materials-table',
    ]);
  });

  it('fails closed for a malformed or stale published runtime snapshot', async () => {
    const { service, repository } = createService();
    repository.listAccessiblePublished.mockResolvedValue([
      {
        applicationId: 'app-a',
        version: 1,
        schemaVersion: '2.5',
        pinnedCatalogVersion: 'old-catalog',
        snapshotChecksum: 'a'.repeat(64),
        definition: {
          schemaVersion: '2.5',
          appId: 'app-a',
          version: 1,
          name: 'Stale app',
        },
      },
      {
        applicationId: 'app-b',
        version: 1,
        schemaVersion: '2.5',
        pinnedCatalogVersion: '2026-11-demo-1',
        snapshotChecksum: 'b'.repeat(64),
        definition: { schemaVersion: '2.5', appId: 'wrong-app', version: 1 },
      },
    ]);

    await expect(
      service.listRuntimeApplications(tenantId, membershipId),
    ).resolves.toEqual([]);
  });

  it('omits apps with malformed snapshots, no visible pages or revoked permissions', async () => {
    const { service, repository, authorization } = createService();
    repository.listAccessiblePublished.mockResolvedValue([
      {
        applicationId: 'malformed',
        version: 1,
        schemaVersion: '2.5',
        pinnedCatalogVersion: '2026-11-demo-1',
        snapshotChecksum: 'a'.repeat(64),
        definition: {
          schemaVersion: '2.5',
          appId: 'malformed',
          version: 1,
          name: 'Malformed',
        },
      },
      {
        applicationId: 'no-permission',
        version: 1,
        schemaVersion: '2.5',
        pinnedCatalogVersion: '2026-11-demo-1',
        snapshotChecksum: 'b'.repeat(64),
        definition: validDefinition('no-permission', 1, 'No permission'),
      },
      {
        applicationId: 'revoked',
        version: 1,
        schemaVersion: '2.5',
        pinnedCatalogVersion: '2026-11-demo-1',
        snapshotChecksum: 'c'.repeat(64),
        definition: validDefinition('revoked', 1, 'Revoked'),
      },
    ]);
    authorization.requireAppAccess.mockImplementation(
      (input: Parameters<AppAuthorizationService['requireAppAccess']>[0]) => {
        if (input.applicationId === 'revoked') {
          return Promise.reject(new NotFoundException());
        }
        return Promise.resolve({
          tenantId,
          applicationId: input.applicationId,
          membershipId,
          applicationStatus: 'active',
          roleCodes: ['employee'],
          permissions:
            input.applicationId === 'no-permission'
              ? []
              : ['erp.materials.materials.read'],
        });
      },
    );

    await expect(
      service.listRuntimeApplications(tenantId, membershipId),
    ).resolves.toEqual([]);
  });

  it('propagates repository failures instead of returning an incomplete list', async () => {
    const { service, repository } = createService();
    repository.listAccessiblePublished.mockRejectedValue(
      new Error('database unavailable'),
    );
    await expect(
      service.listRuntimeApplications(tenantId, membershipId),
    ).rejects.toThrow('database unavailable');
  });

  it('returns only published components allowed by role and permission', async () => {
    const { service, repository } = createService();
    repository.findPublished.mockResolvedValue({
      applicationId,
      version: 1,
      schemaVersion: '2.5',
      pinnedCatalogVersion: '2026-11-demo-1',
      snapshotChecksum: 'a'.repeat(64),
      definition: {
        schemaVersion: '2.5',
        appId: applicationId,
        version: 1,
        name: 'Materials app',
        features: [{ id: 'erp.materials', version: 1 }],
        pages: [
          {
            id: 'home',
            label: 'Home',
            path: '/home',
            layout: 'single',
            menuOrder: 2,
            components: [
              {
                id: 'materials-table',
                type: 'table',
                componentVersion: 1,
                featureId: 'erp.materials',
                resource: 'materials',
                zone: 'main',
              },
              {
                id: 'hidden',
                type: 'table',
                featureId: 'erp.materials',
                resource: 'materials',
                zone: 'main',
                hidden: true,
              },
            ],
          },
          {
            id: 'manager-only',
            label: 'Manager',
            path: '/manager',
            layout: 'single',
            visibleToRoles: ['manager'],
            components: [
              {
                id: 'manager-table',
                type: 'table',
                featureId: 'erp.materials',
                resource: 'materials',
                zone: 'main',
              },
            ],
          },
        ],
      },
    });

    const result = await service.getPublishedRuntime(
      tenantId,
      membershipId,
      applicationId,
    );

    expect(result.pages).toHaveLength(1);
    expect(result.pages[0].id).toBe('home');
    expect(result.pages[0].components.map((component) => component.id)).toEqual(
      ['materials-table'],
    );
    expect(result.features).toEqual([{ id: 'erp.materials', version: 1 }]);
  });

  it('does not expose an enabled feature without a visible component', async () => {
    const { service, repository, catalogService } = createService();
    const crmFeature = {
      id: 'crm.customers',
      version: 1,
      domain: 'crm',
      resources: ['customers'],
      actions: [
        {
          resource: 'customers',
          action: 'read',
          permission: 'crm.customers.customers.read',
        },
      ],
      permissions: ['crm.customers.customers.read'],
      dependencies: [],
      components: ['table'],
      status: 'supported' as const,
    };
    catalogService.getFeatures.mockReturnValue({
      ...catalog,
      features: [...catalog.features, crmFeature],
    });
    repository.findPublished.mockResolvedValue({
      applicationId,
      version: 1,
      schemaVersion: '2.5',
      pinnedCatalogVersion: '2026-11-demo-1',
      snapshotChecksum: 'e'.repeat(64),
      definition: {
        schemaVersion: '2.5',
        appId: applicationId,
        version: 1,
        name: 'Mixed app',
        features: [
          { id: 'erp.materials', version: 1 },
          { id: 'crm.customers', version: 1 },
        ],
        pages: [
          {
            id: 'materials',
            label: 'Materials',
            path: '/materials',
            layout: 'single',
            components: [
              {
                id: 'materials-table',
                type: 'table',
                featureId: 'erp.materials',
                resource: 'materials',
                zone: 'main',
              },
            ],
          },
        ],
      },
    });

    const result = await service.getPublishedRuntime(
      tenantId,
      membershipId,
      applicationId,
    );

    expect(result.features).toEqual([{ id: 'erp.materials', version: 1 }]);
  });

  it('fails closed when no published version exists', async () => {
    const { service, repository } = createService();
    repository.findPublished.mockResolvedValue(undefined);

    await expect(
      service.getPublishedRuntime(tenantId, membershipId, applicationId),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('fails closed when the published catalog snapshot is unavailable', async () => {
    const { service, repository } = createService();
    repository.findPublished.mockResolvedValue({
      applicationId,
      version: 1,
      schemaVersion: '2.5',
      pinnedCatalogVersion: 'old-catalog-version',
      snapshotChecksum: 'c'.repeat(64),
      definition: {
        schemaVersion: '2.5',
        appId: applicationId,
        version: 1,
        name: 'Materials app',
        features: [],
        pages: [],
      },
    });

    await expect(
      service.getPublishedRuntime(tenantId, membershipId, applicationId),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('fails closed when a published v2.5 snapshot has no catalog pin', async () => {
    const { service, repository } = createService();
    repository.findPublished.mockResolvedValue({
      applicationId,
      version: 1,
      schemaVersion: '2.5',
      pinnedCatalogVersion: null,
      snapshotChecksum: 'c'.repeat(64),
      definition: {
        schemaVersion: '2.5',
        appId: applicationId,
        version: 1,
        name: 'Materials app',
        features: [],
        pages: [],
      },
    });

    await expect(
      service.getPublishedRuntime(tenantId, membershipId, applicationId),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('fails closed when a published page has malformed components', async () => {
    const { service, repository } = createService();
    repository.findPublished.mockResolvedValue({
      applicationId,
      version: 1,
      schemaVersion: '2.5',
      pinnedCatalogVersion: '2026-11-demo-1',
      snapshotChecksum: 'c'.repeat(64),
      definition: {
        schemaVersion: '2.5',
        appId: applicationId,
        version: 1,
        name: 'Materials app',
        features: [],
        pages: [
          {
            id: 'home',
            label: 'Home',
            path: '/home',
            layout: 'single',
            components: null,
          },
        ],
      },
    });

    await expect(
      service.getPublishedRuntime(tenantId, membershipId, applicationId),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('fails closed when a published role filter has malformed data', async () => {
    const { service, repository } = createService();
    repository.findPublished.mockResolvedValue({
      applicationId,
      version: 1,
      schemaVersion: '2.5',
      pinnedCatalogVersion: '2026-11-demo-1',
      snapshotChecksum: 'c'.repeat(64),
      definition: {
        schemaVersion: '2.5',
        appId: applicationId,
        version: 1,
        name: 'Materials app',
        features: [],
        pages: [
          {
            id: 'home',
            label: 'Home',
            path: '/home',
            layout: 'single',
            visibleToRoles: 'employee',
            components: [],
          },
        ],
      },
    });

    await expect(
      service.getPublishedRuntime(tenantId, membershipId, applicationId),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('fails closed when a published feature is not in the catalog', async () => {
    const { service, repository } = createService();
    repository.findPublished.mockResolvedValue({
      applicationId,
      version: 1,
      schemaVersion: '2.5',
      pinnedCatalogVersion: '2026-11-demo-1',
      snapshotChecksum: 'd'.repeat(64),
      definition: {
        schemaVersion: '2.5',
        appId: applicationId,
        version: 1,
        name: 'Materials app',
        features: [{ id: 'erp.unknown', version: 1 }],
        pages: [],
      },
    });

    await expect(
      service.getPublishedRuntime(tenantId, membershipId, applicationId),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('fails closed when the published snapshot belongs to another app', async () => {
    const { service, repository } = createService();
    repository.findPublished.mockResolvedValue({
      applicationId,
      version: 1,
      schemaVersion: '2.5',
      pinnedCatalogVersion: null,
      snapshotChecksum: 'b'.repeat(64),
      definition: {
        schemaVersion: '2.5',
        appId: '22222222-2222-4222-8222-222222222222',
        version: 1,
        name: 'Invalid snapshot',
        features: [],
        pages: [],
      },
    });

    await expect(
      service.getPublishedRuntime(tenantId, membershipId, applicationId),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('passes an explicit published version to the repository', async () => {
    const { service, repository } = createService();
    repository.findPublished.mockResolvedValue({
      applicationId,
      version: 2,
      schemaVersion: '2.5',
      pinnedCatalogVersion: '2026-11-demo-1',
      snapshotChecksum: 'e'.repeat(64),
      definition: {
        schemaVersion: '2.5',
        appId: applicationId,
        version: 2,
        name: 'Materials app v2',
        features: [],
        pages: [],
      },
    });

    const result = await service.getPublishedRuntime(
      tenantId,
      membershipId,
      applicationId,
      2,
    );

    expect(result.version).toBe(2);
    expect(repository.findPublished.mock.calls).toContainEqual([
      tenantId,
      applicationId,
      2,
    ]);
  });

  it('returns only metric components that have a scoped adapter', async () => {
    const { service, repository, dashboard } = createService();
    repository.findPublished.mockResolvedValue({
      applicationId,
      version: 1,
      schemaVersion: '2.5',
      pinnedCatalogVersion: '2026-11-demo-1',
      snapshotChecksum: 'f'.repeat(64),
      definition: {
        schemaVersion: '2.5',
        appId: applicationId,
        version: 1,
        name: 'Materials app',
        features: [{ id: 'erp.materials', version: 1 }],
        pages: [
          {
            id: 'dashboard',
            label: 'Dashboard',
            path: '/dashboard',
            layout: 'single',
            components: [
              {
                id: 'materials-count',
                type: 'metric',
                featureId: 'erp.materials',
                resource: 'materials',
                zone: 'main',
              },
              {
                id: 'unknown-count',
                type: 'metric',
                featureId: 'erp.materials',
                resource: 'unknown',
                zone: 'main',
              },
            ],
          },
        ],
      },
    });
    dashboard.count.mockResolvedValue(3);

    await expect(
      service.getDashboardSummary(tenantId, membershipId, applicationId),
    ).resolves.toEqual({
      appId: applicationId,
      version: 1,
      metrics: [
        {
          id: 'materials-count',
          featureId: 'erp.materials',
          resource: 'materials',
          value: 3,
        },
      ],
    });
    expect(dashboard.count.mock.calls).toContainEqual([
      { tenantId, applicationId, membershipId },
      'erp.materials',
      'materials',
    ]);
  });
  it('returns the same not-found response for a missing app and an app without access', async () => {
    const { service, authorization } = createService();
    for (const error of [new NotFoundException(), new ForbiddenException()]) {
      authorization.requireAppAccess.mockRejectedValueOnce(error);
      await expect(
        service.getPublishedRuntime(tenantId, membershipId, applicationId),
      ).rejects.toMatchObject({ status: 404 });
    }
  });
});
