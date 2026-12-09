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
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CatalogService } from '../catalog/catalog.service';
import type { CatalogFeature } from '../catalog/catalog.types';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import type { AppAuthorizationResult } from '../identity/app-authorization.types';
import {
  RuntimeRepository,
  type PublishedRuntimeRecord,
} from './runtime.repository';
import { RuntimeDashboardRepository } from './runtime-dashboard.repository';
import type {
  PublishedRuntimeSnapshot,
  RuntimeDashboardSummary,
  RuntimeMetric,
  RuntimeComponent,
  RuntimeFeature,
  RuntimePage,
  RuntimeApplicationSummary,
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

function isStringArray(value: unknown): value is readonly string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

function isRuntimeComponent(value: unknown): value is RuntimeComponent {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.type !== 'string' ||
    typeof value.featureId !== 'string' ||
    typeof value.resource !== 'string' ||
    typeof value.zone !== 'string' ||
    !['main', 'side', 'H', 'P', 'D', 'I'].includes(value.zone)
  ) {
    return false;
  }

  return (
    (value.action === undefined || typeof value.action === 'string') &&
    (value.componentVersion === undefined ||
      isPositiveInteger(value.componentVersion)) &&
    (value.label === undefined || typeof value.label === 'string') &&
    (value.order === undefined || isNonNegativeInteger(value.order)) &&
    (value.visibleToRoles === undefined ||
      isStringArray(value.visibleToRoles)) &&
    (value.hidden === undefined || typeof value.hidden === 'boolean')
  );
}

function isRuntimePage(value: unknown): value is RuntimePage {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.label !== 'string' ||
    typeof value.path !== 'string' ||
    typeof value.layout !== 'string' ||
    !['single', 'two_columns', 'hpdi_overview'].includes(value.layout) ||
    !Array.isArray(value.components) ||
    !value.components.every(isRuntimeComponent)
  ) {
    return false;
  }

  return (
    (value.menuOrder === undefined || isNonNegativeInteger(value.menuOrder)) &&
    (value.visibleToRoles === undefined ||
      isStringArray(value.visibleToRoles)) &&
    (value.hidden === undefined || typeof value.hidden === 'boolean')
  );
}

function visibleToRoles(
  value: readonly string[] | undefined,
  roleCodes: readonly string[],
): boolean {
  // The application admin role may inspect the app's configured pages even
  // when it was added after those pages' visibleToRoles lists were authored.
  // Data/actions remain protected by the per-component permission check below.
  return (
    !value ||
    roleCodes.includes('admin') ||
    value.some((role) => roleCodes.includes(role))
  );
}

@Injectable()
export class RuntimeService {
  constructor(
    private readonly repository: RuntimeRepository,
    private readonly dashboard: RuntimeDashboardRepository,
    private readonly authorization: AppAuthorizationService,
    private readonly catalog: CatalogService,
  ) {}

  async listRuntimeApplications(
    tenantId: string,
    membershipId: string,
  ): Promise<readonly RuntimeApplicationSummary[]> {
    const records = await this.repository.listAccessiblePublished(
      tenantId,
      membershipId,
    );
    const items: RuntimeApplicationSummary[] = [];

    for (const record of records) {
      try {
        const access = await this.authorization.requireAppAccess({
          tenantId,
          applicationId: record.applicationId,
          membershipId,
        });
        // Use the same snapshot and permission checks as the runtime route.
        const runtime = this.buildPublishedRuntime(record, access);
        const domainEntry: readonly [string, readonly string[]][] = [
          [
            'hr.attendance',
            ['hr.attendance.periods.read', 'hr.attendance.requests.approve'],
          ],
          [
            'hr.payroll',
            [
              'hr.payroll.periods.read',
              'hr.payroll.rules.read',
              'hr.payroll.runs.read',
              'hr.payroll.payslips.read',
            ],
          ],
        ];
        const publishedFeatures = (record.definition as RuntimeDefinition)
          .features;
        const hasDomainEntry = domainEntry.some(
          ([featureId, permissions]) =>
            Array.isArray(publishedFeatures) &&
            publishedFeatures.some(
              (feature: unknown) =>
                isRecord(feature) && feature.id === featureId,
            ) &&
            permissions.some((permission) =>
              access.permissions.includes(permission),
            ),
        );
        if (runtime.pages.length === 0 && !hasDomainEntry) {
          continue;
        }
        items.push({
          appId: runtime.appId,
          version: runtime.version,
          schemaVersion: runtime.schemaVersion,
          name: runtime.name,
          pinnedCatalogVersion: runtime.pinnedCatalogVersion,
          snapshotChecksum: runtime.snapshotChecksum,
        });
      } catch (error) {
        // A role or published snapshot may disappear between listing and
        // authorization. Keep other accessible applications visible.
        if (
          error instanceof NotFoundException ||
          error instanceof ForbiddenException
        ) {
          continue;
        }
        throw error;
      }
    }

    return items.sort(
      (left, right) =>
        left.name.localeCompare(right.name) ||
        left.appId.localeCompare(right.appId),
    );
  }

  async getPublishedRuntime(
    tenantId: string,
    membershipId: string,
    applicationId: string,
    version?: number,
  ): Promise<PublishedRuntimeSnapshot> {
    let access: AppAuthorizationResult;
    try {
      access = await this.authorization.requireAppAccess({
        tenantId,
        applicationId,
        membershipId,
      });
    } catch (error) {
      if (
        error instanceof ForbiddenException ||
        error instanceof NotFoundException
      ) {
        throw runtimeNotFound();
      }
      throw error;
    }
    const record = await this.repository.findPublished(
      tenantId,
      applicationId,
      version,
    );

    if (!record) {
      throw runtimeNotFound();
    }

    return this.buildPublishedRuntime(record, access);
  }

  private buildPublishedRuntime(
    record: PublishedRuntimeRecord,
    access: AppAuthorizationResult,
  ): PublishedRuntimeSnapshot {
    const definition = record.definition as RuntimeDefinition;
    if (
      !isRecord(definition) ||
      definition.schemaVersion !== record.schemaVersion ||
      definition.schemaVersion !== '2.5' ||
      definition.appId !== record.applicationId ||
      definition.version !== record.version ||
      typeof definition.name !== 'string' ||
      definition.name.trim().length === 0 ||
      !Array.isArray(definition.features) ||
      !Array.isArray(definition.pages)
    ) {
      throw runtimeNotFound();
    }

    const catalogResponse = this.catalog.getFeatures();
    if (
      typeof record.pinnedCatalogVersion !== 'string' ||
      record.pinnedCatalogVersion.length === 0 ||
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
        isPositiveInteger(feature.version),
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

    const runtimePages = definition.pages.filter((page): page is RuntimePage =>
      isRuntimePage(page),
    );
    if (runtimePages.length !== definition.pages.length) {
      throw runtimeNotFound();
    }

    const pages = runtimePages
      .filter(
        (page) =>
          !page.hidden && visibleToRoles(page.visibleToRoles, access.roleCodes),
      )
      .map((page) => ({
        ...page,
        components: page.components.filter((component) => {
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
      name: definition.name,
      pinnedCatalogVersion: record.pinnedCatalogVersion,
      snapshotChecksum: record.snapshotChecksum,
      effectiveRoleCodes: [...access.roleCodes],
      effectivePermissions: [...access.permissions],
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
