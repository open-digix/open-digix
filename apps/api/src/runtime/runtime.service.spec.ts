import { NotFoundException } from '@nestjs/common';
import type { CatalogFeaturesResponse } from '../catalog/catalog.types';
import type { AppAuthorizationService } from '../identity/app-authorization.service';
import { RuntimeRepository } from './runtime.repository';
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
        authorization,
        catalogService as never,
      ),
      repository,
      authorization,
    };
  }

  it('returns only published components allowed by role and permission', async () => {
    const { service, repository } = createService();
    repository.findPublished.mockResolvedValue({
      applicationId,
      version: 1,
      schemaVersion: '2.5',
      name: 'Materials app',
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
      name: 'Materials app',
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

  it('fails closed when a published feature is not in the catalog', async () => {
    const { service, repository } = createService();
    repository.findPublished.mockResolvedValue({
      applicationId,
      version: 1,
      schemaVersion: '2.5',
      name: 'Materials app',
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
      name: 'Invalid snapshot',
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
});
