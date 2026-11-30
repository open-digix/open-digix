import { Injectable, NotFoundException } from '@nestjs/common';
import { CatalogService } from '../catalog/catalog.service';
import type { CatalogFeature } from '../catalog/catalog.types';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import { RuntimeRepository } from './runtime.repository';
import { RuntimeDashboardRepository } from './runtime-dashboard.repository';
import type {
  PublishedRuntimeSnapshot,
  RuntimeDashboardSummary,
  RuntimeMetric,
  RuntimeComponent,
  RuntimeFeature,
  RuntimePage,
} from './runtime.types';

interface RuntimeDefinition {
  schemaVersion?: unknown;
  appId?: unknown;
  version?: unknown;
  name?: unknown;
  features?: unknown;
  pages?: unknown;
}

function runtimeNotFound(): NotFoundException {
  return new NotFoundException({
    error: {
      code: 'PUBLISHED_RUNTIME_NOT_FOUND',
      message: 'The published application version was not found.',
    },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function visibleToRoles(
  value: readonly string[] | undefined,
  roleCodes: readonly string[],
): boolean {
  return !value || value.some((role) => roleCodes.includes(role));
}

@Injectable()
export class RuntimeService {
  constructor(
    private readonly repository: RuntimeRepository,
    private readonly dashboard: RuntimeDashboardRepository,
    private readonly authorization: AppAuthorizationService,
    private readonly catalog: CatalogService,
  ) {}

  async getPublishedRuntime(
    tenantId: string,
    membershipId: string,
    applicationId: string,
    version?: number,
  ): Promise<PublishedRuntimeSnapshot> {
    const access = await this.authorization.requireAppAccess({
      tenantId,
      applicationId,
      membershipId,
    });
    const record = await this.repository.findPublished(
      tenantId,
      applicationId,
      version,
    );

    if (!record) {
      throw runtimeNotFound();
    }

    const definition = record.definition as RuntimeDefinition;
    if (
      !isRecord(definition) ||
      definition.schemaVersion !== record.schemaVersion ||
      definition.schemaVersion !== '2.5' ||
      definition.appId !== applicationId ||
      definition.version !== record.version ||
      typeof definition.name !== 'string' ||
      !Array.isArray(definition.features) ||
      !Array.isArray(definition.pages)
    ) {
      throw runtimeNotFound();
    }

    const catalogResponse = this.catalog.getFeatures();
    if (
      record.pinnedCatalogVersion &&
      record.pinnedCatalogVersion !== catalogResponse.catalogVersion
    ) {
      throw runtimeNotFound();
    }

    const catalogFeatures = catalogResponse.features;
    const catalogById = new Map(
      catalogFeatures.map((feature) => [feature.id, feature]),
    );
    const selectedFeatures = definition.features.filter(
      (feature): feature is RuntimeFeature =>
        isRecord(feature) &&
        typeof feature.id === 'string' &&
        typeof feature.version === 'number',
    );
    if (selectedFeatures.length !== definition.features.length) {
      throw runtimeNotFound();
    }

    const enabledFeatures = selectedFeatures.filter((feature) => {
      const catalogFeature = catalogById.get(feature.id);
      return (
        catalogFeature?.status === 'supported' &&
        catalogFeature.version === feature.version
      );
    });
    if (enabledFeatures.length !== selectedFeatures.length) {
      throw runtimeNotFound();
    }
    const enabledById = new Map(
      enabledFeatures.map((feature) => [
        feature.id,
        catalogById.get(feature.id) as CatalogFeature,
      ]),
    );

    const pages = definition.pages
      .filter((page): page is RuntimePage => isRecord(page))
      .filter(
        (page) =>
          !page.hidden && visibleToRoles(page.visibleToRoles, access.roleCodes),
      )
      .map((page) => ({
        ...page,
        components: page.components
          .filter((component): component is RuntimeComponent =>
            isRecord(component),
          )
          .filter((component) => {
            if (
              component.hidden ||
              typeof component.featureId !== 'string' ||
              typeof component.resource !== 'string' ||
              !visibleToRoles(component.visibleToRoles, access.roleCodes)
            ) {
              return false;
            }

            const feature = enabledById.get(component.featureId);
            if (!feature) {
              return false;
            }

            const action = component.action ?? 'read';
            const binding = feature.actions.find(
              (candidate) =>
                candidate.resource === component.resource &&
                candidate.action === action,
            );
            return Boolean(
              binding && access.permissions.includes(binding.permission),
            );
          }),
      }))
      .filter((page) => page.components.length > 0)
      .sort((left, right) => (left.menuOrder ?? 0) - (right.menuOrder ?? 0));

    const visibleFeatureIds = new Set(
      pages.flatMap((page) =>
        page.components.map((component) => component.featureId),
      ),
    );

    return {
      appId: record.applicationId,
      version: record.version,
      schemaVersion: record.schemaVersion,
      name: record.name,
      pinnedCatalogVersion: record.pinnedCatalogVersion,
      snapshotChecksum: record.snapshotChecksum,
      features: enabledFeatures.filter((feature) =>
        visibleFeatureIds.has(feature.id),
      ),
      pages,
    };
  }

  async getDashboardSummary(
    tenantId: string,
    membershipId: string,
    applicationId: string,
  ): Promise<RuntimeDashboardSummary> {
    const runtime = await this.getPublishedRuntime(
      tenantId,
      membershipId,
      applicationId,
    );
    const scope = { tenantId, applicationId, membershipId };
    const metricComponents = runtime.pages.flatMap((page) =>
      page.components.filter((component) => component.type === 'metric'),
    );
    const metrics: RuntimeMetric[] = [];
    for (const component of metricComponents) {
      const value = await this.dashboard.count(
        scope,
        component.featureId,
        component.resource,
      );
      if (value === undefined) continue;
      metrics.push({
        id: component.id,
        featureId: component.featureId,
        resource: component.resource,
        value,
      });
    }

    return { appId: runtime.appId, version: runtime.version, metrics };
  }
}
