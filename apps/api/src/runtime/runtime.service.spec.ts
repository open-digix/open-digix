import { NotFoundException } from '@nestjs/common';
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
    ],
  };

  function createService() {
    const repository = {
      findPublished: jest.fn(),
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
});
