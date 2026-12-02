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

import "server-only";
import { randomUUID } from "node:crypto";
import type {
  AppDraftComponent,
  AppDraftDefinitionV25,
  AppDraftPage,
  AppSummary,
  AppVersionStatus,
  CreateAppRequest,
  CreateAppResponse,
  CreateDraftVersionResponse,
  DraftResponseV25,
  ManagedAppRoleResponse,
  PatchDraftRequest,
  PreviewDraftRequest,
  PreviewDraftResponse,
  PublishDraftRequest,
  PublishDraftResponse,
  ValidateDraftIssue,
  ValidateDraftResponse,
} from "./types";
import { APP_KEY_REGEX } from "./types";
import { MOCK_CATALOG_FEATURES } from "./catalog-mock";
import { getMissingDependencies } from "./dependencies";
import { sanitizeDraftDefinitionV25 } from "./issue-messages";
import type { PublishedAppV25 } from "../app-runtime/types";
import { getRuntimeSync } from "../app-runtime/fixtures";

export interface StoredDraft {
  definition: AppDraftDefinitionV25;
  lockVersion: number;
  snapshotChecksum: string;
  updatedAt: string;
  status: AppVersionStatus;
}

export interface TenantAppData {
  apps: AppSummary[];
  /** Keyed by `${appId}:${version}` (or `appId` legacy fallback) */
  drafts: Map<string, StoredDraft>;
  /** Latest version number per appId */
  latestVersions: Map<string, number>;
  /** Immutable published snapshots keyed by `${appId}:${version}` */
  publishedVersions: Map<string, PublishedAppV25>;
  /** Latest published version number per appId */
  latestPublishedVersions: Map<string, number>;
  /** App-level assigned roles keyed by `${appId}:${membershipId}` -> Set<roleCode> */
  appRoles: Map<string, Set<string>>;
}

function versionKey(appId: string, version: number): string {
  return `${appId}:v${version}`;
}

function resolveStoredDraft(
  data: TenantAppData,
  appId: string,
  version?: number,
): StoredDraft | undefined {
  if (version !== undefined) {
    const exact = data.drafts.get(versionKey(appId, version));
    if (exact) return exact;
    const legacy = data.drafts.get(appId);
    if (legacy && legacy.definition.version === version) return legacy;
    return undefined;
  }
  const latest = data.latestVersions.get(appId);
  if (latest !== undefined) {
    const found = data.drafts.get(versionKey(appId, latest));
    if (found) return found;
  }
  return data.drafts.get(appId);
}

declare global {
  var __DIGIX_MOCK_APPS__: Map<string, TenantAppData> | undefined;
}

const mockStore: Map<string, TenantAppData> =
  globalThis.__DIGIX_MOCK_APPS__ ?? new Map<string, TenantAppData>();

globalThis.__DIGIX_MOCK_APPS__ = mockStore;

function initTenantStore(tenantId: string): TenantAppData {
  let data = mockStore.get(tenantId);
  if (!data) {
    data = {
      apps: [
        {
          appId: "11111111-1111-4111-8111-111111111111",
          appKey: "erp_materials",
          name: "Vật tư và mua hàng",
          schemaVersion: "2.5",
          startingPoint: "erp",
          version: 1,
          status: "published",
          versionStatus: "published",
          updatedAt: new Date(Date.now() - 1800000).toISOString(),
          featureCount: 3,
          features: [
            { id: "erp.materials", version: 1 },
            { id: "erp.purchase_requests", version: 1 },
            { id: "erp.inventory", version: 1 },
          ],
        },
        {
          appId: "22222222-2222-4222-8222-222222222222",
          appKey: "crm_customers",
          name: "Khách hàng của đội kinh doanh",
          schemaVersion: "2.5",
          startingPoint: "crm",
          version: 1,
          status: "published",
          versionStatus: "published",
          updatedAt: new Date(Date.now() - 3600000).toISOString(),
          featureCount: 2,
          features: [
            { id: "crm.customers", version: 1 },
            { id: "crm.opportunities", version: 1 },
          ],
        },
        {
          appId: "a1000000-0000-4000-8000-000000000001",
          appKey: "erp_materials_sample",
          name: "ERP Quản lý vật tư mẫu",
          schemaVersion: "2.5",
          startingPoint: "erp",
          version: 1,
          status: "draft",
          versionStatus: "draft",
          updatedAt: new Date(Date.now() - 3600000).toISOString(),
          featureCount: 3,
          features: [
            { id: "erp.materials", version: 1 },
            { id: "erp.purchase_requests", version: 1 },
            { id: "erp.inventory", version: 1 },
          ],
        },
        {
          appId: "a1000000-0000-4000-8000-000000000002",
          appKey: "crm_sales_sample",
          name: "CRM Bán hàng mẫu",
          schemaVersion: "2.5",
          startingPoint: "crm",
          version: 1,
          status: "draft",
          versionStatus: "draft",
          updatedAt: new Date(Date.now() - 7200000).toISOString(),
          featureCount: 2,
          features: [
            { id: "crm.customers", version: 1 },
            { id: "crm.opportunities", version: 1 },
          ],
        },
      ],
      drafts: new Map(),
      latestVersions: new Map(),
      publishedVersions: new Map(),
      latestPublishedVersions: new Map(),
      appRoles: new Map(),
    };

    // Seed published ERP & CRM apps so they can also be inspected in Builder and compared in diff
    const erpSeed = getRuntimeSync("erp-a");
    if (erpSeed) {
      const erpId = "11111111-1111-4111-8111-111111111111";
      const erpDef: AppDraftDefinitionV25 = {
        ...structuredClone(erpSeed),
        tenantId,
        appId: erpId,
        version: 1,
      } as AppDraftDefinitionV25;
      data.drafts.set(versionKey(erpId, 1), {
        definition: erpDef,
        lockVersion: 1,
        snapshotChecksum: "mock-chk-erp-v1",
        updatedAt: new Date(Date.now() - 1800000).toISOString(),
        status: "published",
      });
      data.latestVersions.set(erpId, 1);
      data.publishedVersions.set(versionKey(erpId, 1), structuredClone(erpDef) as PublishedAppV25);
      data.latestPublishedVersions.set(erpId, 1);
    }

    const crmSeed = getRuntimeSync("crm-a");
    if (crmSeed) {
      const crmId = "22222222-2222-4222-8222-222222222222";
      const crmDef: AppDraftDefinitionV25 = {
        ...structuredClone(crmSeed),
        tenantId,
        appId: crmId,
        version: 1,
      } as AppDraftDefinitionV25;
      data.drafts.set(versionKey(crmId, 1), {
        definition: crmDef,
        lockVersion: 1,
        snapshotChecksum: "mock-chk-crm-v1",
        updatedAt: new Date(Date.now() - 3600000).toISOString(),
        status: "published",
      });
      data.latestVersions.set(crmId, 1);
      data.publishedVersions.set(versionKey(crmId, 1), structuredClone(crmDef) as PublishedAppV25);
      data.latestPublishedVersions.set(crmId, 1);
    }

    // Seed corresponding drafts
    const sample1Id = "a1000000-0000-4000-8000-000000000001";
    data.drafts.set(versionKey(sample1Id, 1), {
      definition: {
        schemaVersion: "2.5",
        startingPoint: "erp",
        tenantId,
        appId: sample1Id,
        version: 1,
        name: "ERP Quản lý vật tư mẫu",
        features: [
          { id: "erp.materials", version: 1 },
          { id: "erp.purchase_requests", version: 1 },
          { id: "erp.inventory", version: 1 },
        ],
        roles: [],
        pages: [],
      },
      lockVersion: 1,
      snapshotChecksum: "mock-chk-001",
      updatedAt: new Date(Date.now() - 3600000).toISOString(),
      status: "draft",
    });
    data.latestVersions.set(sample1Id, 1);

    const sample2Id = "a1000000-0000-4000-8000-000000000002";
    data.drafts.set(versionKey(sample2Id, 1), {
      definition: {
        schemaVersion: "2.5",
        startingPoint: "crm",
        tenantId,
        appId: sample2Id,
        version: 1,
        name: "CRM Bán hàng mẫu",
        features: [
          { id: "crm.customers", version: 1 },
          { id: "crm.opportunities", version: 1 },
        ],
        roles: [],
        pages: [],
      },
      lockVersion: 1,
      snapshotChecksum: "mock-chk-002",
      updatedAt: new Date(Date.now() - 7200000).toISOString(),
      status: "draft",
    });
    data.latestVersions.set(sample2Id, 1);

    mockStore.set(tenantId, data);
  } else {
    // Ensure new fields exist after hot-reload
    if (!data.latestVersions) data.latestVersions = new Map();
    if (!data.publishedVersions) data.publishedVersions = new Map();
    if (!data.latestPublishedVersions) data.latestPublishedVersions = new Map();
    if (!data.appRoles) data.appRoles = new Map();
  }
  return data;
}

export function listMockApps(tenantId: string): AppSummary[] {
  const data = initTenantStore(tenantId);
  return [...data.apps];
}

export function createMockApp(
  tenantId: string,
  req: CreateAppRequest,
): CreateAppResponse {
  const data = initTenantStore(tenantId);

  // Check duplicate appKey
  const exists = data.apps.some((a) => a.appKey === req.appKey);
  if (exists) {
    const error = new Error(`Mã ứng dụng "${req.appKey}" đã được sử dụng.`);
    (error as unknown as { code: string; status: number }).code = "APP_KEY_CONFLICT";
    (error as unknown as { status: number }).status = 409;
    throw error;
  }

  const appId = randomUUID();
  const now = new Date().toISOString();

  const definition: AppDraftDefinitionV25 = {
    schemaVersion: "2.5",
    startingPoint: req.startingPoint,
    tenantId,
    appId,
    version: 1,
    name: req.name,
    features: [],
    roles: [],
    pages: [],
  };

  const storedDraft: StoredDraft = {
    definition,
    lockVersion: 1,
    snapshotChecksum: `mock-chk-${Date.now()}`,
    updatedAt: now,
    status: "draft",
  };

  data.drafts.set(versionKey(appId, 1), storedDraft);
  data.latestVersions.set(appId, 1);

  const summary: AppSummary = {
    appId,
    appKey: req.appKey,
    name: req.name,
    schemaVersion: "2.5",
    startingPoint: req.startingPoint,
    version: 1,
    status: "draft",
    versionStatus: "draft",
    updatedAt: now,
    featureCount: 0,
    features: [],
  };

  data.apps.unshift(summary);

  return {
    appId,
    version: 1,
    lockVersion: 1,
    definition,
    draft: definition,
  };
}

export function createMockDraftVersion(
  tenantId: string,
  appId: string,
  baseVersion: number,
): CreateDraftVersionResponse {
  const data = initTenantStore(tenantId);
  const basePublished =
    data.publishedVersions.get(versionKey(appId, baseVersion)) ||
    data.drafts.get(versionKey(appId, baseVersion))?.definition;

  if (!basePublished) {
    const error = new Error("Không tìm thấy phiên bản gốc để tạo bản nháp mới.");
    (error as unknown as { status: number; code: string }).status = 404;
    (error as unknown as { code: string }).code = "VERSION_NOT_FOUND";
    throw error;
  }

  // Check if an active draft already exists for this app
  for (const [key, stored] of data.drafts.entries()) {
    if (key.startsWith(`${appId}:v`) && stored.status === "draft") {
      const error = new Error(
        `Ứng dụng đã có bản nháp phiên bản ${stored.definition.version} đang mở.`,
      );
      const errObj = error as unknown as {
        status: number;
        code: string;
        existingVersion: number;
      };
      errObj.status = 409;
      errObj.code = "DRAFT_ALREADY_EXISTS";
      errObj.existingVersion = stored.definition.version;
      throw error;
    }
  }

  const latestVer = data.latestVersions.get(appId) ?? baseVersion;
  const nextVersion = Math.max(latestVer, baseVersion) + 1;
  const now = new Date().toISOString();
  const nextDef: AppDraftDefinitionV25 = {
    ...structuredClone(basePublished),
    schemaVersion: "2.5",
    tenantId,
    appId,
    version: nextVersion,
  } as AppDraftDefinitionV25;
  const checksum = `mock-chk-${appId.slice(0, 8)}-v${nextVersion}-${Date.now()}`;

  data.drafts.set(versionKey(appId, nextVersion), {
    definition: nextDef,
    lockVersion: 1,
    snapshotChecksum: checksum,
    updatedAt: now,
    status: "draft",
  });
  data.latestVersions.set(appId, nextVersion);

  const summary = data.apps.find((a) => a.appId === appId);
  if (summary) {
    summary.version = nextVersion;
    summary.status = "draft";
    summary.versionStatus = "draft";
    summary.updatedAt = now;
  }

  return {
    appId,
    version: nextVersion,
    status: "draft",
    schemaVersion: "2.5",
    lockVersion: 1,
    snapshotChecksum: checksum,
    baseVersion,
  };
}

export function getMockDraft(
  tenantId: string,
  appId: string,
  version?: number,
): DraftResponseV25 {
  const data = initTenantStore(tenantId);
  const stored = resolveStoredDraft(data, appId, version);

  if (!stored) {
    const error = new Error("Không tìm thấy bản nháp ứng dụng.");
    (error as unknown as { status: number }).status = 404;
    throw error;
  }

  return {
    appId,
    version: stored.definition.version,
    status: stored.status,
    definition: structuredClone(stored.definition),
    lockVersion: stored.lockVersion,
    snapshotChecksum: stored.snapshotChecksum,
    updatedAt: stored.updatedAt,
  };
}

export function validateDraftDefinitionV25(
  definition: AppDraftDefinitionV25,
  options?: { requireNonEmptyFeatures?: boolean; requirePublishReady?: boolean },
): ValidateDraftIssue[] {
  const issues: ValidateDraftIssue[] = [];
  const catalogMap = new Map(MOCK_CATALOG_FEATURES.map((f) => [f.id, f]));
  const features = definition.features || [];
  const selectedMap = new Map(features.map((f) => [f.id, f]));

  if ((options?.requireNonEmptyFeatures || options?.requirePublishReady) && features.length === 0) {
    issues.push({
      code: "EMPTY_FEATURES",
      path: "/features",
      message: "Chưa thể xuất bản: cần chọn ít nhất một chức năng.",
    });
  }

  if (options?.requirePublishReady) {
    if (!definition.roles || definition.roles.length === 0) {
      issues.push({
        code: "SCHEMA_VALIDATION_ERROR",
        path: "/roles",
        message: "Chưa thể xuất bản: cần khai báo ít nhất một vai trò.",
      });
    }
    if (!definition.pages || definition.pages.length === 0) {
      issues.push({
        code: "SCHEMA_VALIDATION_ERROR",
        path: "/pages",
        message: "Chưa thể xuất bản: cần tạo ít nhất một trang.",
      });
    } else {
      definition.pages.forEach((p, idx) => {
        if (!p.components || p.components.length === 0) {
          issues.push({
            code: "SCHEMA_VALIDATION_ERROR",
            path: `/pages/${idx}/components`,
            message: `Trang "${p.label || p.id}" cần có ít nhất một thành phần.`,
          });
        }
      });
    }
  }

  // Duplicate & unsupported features + dependencies
  const seenFeat = new Set<string>();
  features.forEach((entry, idx) => {
    const path = `/features/${idx}`;
    if (seenFeat.has(entry.id)) {
      issues.push({
        code: "DUPLICATE_FEATURE",
        path,
        message: `Chức năng bị trùng: ${entry.id}.`,
      });
    }
    seenFeat.add(entry.id);

    const catFeat = catalogMap.get(entry.id);
    if (!catFeat || catFeat.version !== entry.version || catFeat.status !== "supported") {
      issues.push({
        code: "UNSUPPORTED_FEATURE",
        path,
        message: `Chức năng ${entry.id} không được hỗ trợ.`,
      });
      return;
    }

    for (const dep of catFeat.dependencies) {
      if (!selectedMap.has(dep)) {
        issues.push({
          code: "MISSING_DEPENDENCY",
          path,
          message: `Thiếu chức năng phụ thuộc "${dep}" cho "${entry.id}".`,
        });
      }
    }
  });

  // Roles & permissions
  const roles = definition.roles || [];
  const roleMap = new Map(roles.map((r) => [r.id, r]));
  const seenRoles = new Set<string>();
  const availablePermissions = new Set<string>([
    ...MOCK_CATALOG_FEATURES.filter((f) => selectedMap.has(f.id)).flatMap((f) =>
      f.actions.map((a) => a.permission),
    ),
    "share.manage",
    "ai.sources.manage",
  ]);

  roles.forEach((role, i) => {
    if (!APP_KEY_REGEX.test(role.id)) {
      issues.push({
        code: "SCHEMA_VALIDATION_ERROR",
        path: `/roles/${i}/id`,
        message: `Mã vai trò "${role.id}" không hợp lệ.`,
      });
    }
    if (seenRoles.has(role.id)) {
      issues.push({
        code: "DUPLICATE_ROLE",
        path: `/roles/${i}`,
        message: `Vai trò "${role.id}" bị trùng.`,
      });
    }
    seenRoles.add(role.id);

    (role.permissions || []).forEach((perm, j) => {
      if (!availablePermissions.has(perm)) {
        issues.push({
          code: "UNKNOWN_PERMISSION",
          path: `/roles/${i}/permissions/${j}`,
          message: `Quyền "${perm}" không tồn tại trong chức năng đang bật.`,
        });
      }
    });
  });

  // Pages & components
  const pages = definition.pages || [];
  const seenPageIds = new Set<string>();
  const seenPaths = new Set<string>();
  const seenMenuOrders = new Set<string>();

  pages.forEach((page, i) => {
    const pagePath = `/pages/${i}`;
    if (!page.label || !page.label.trim()) {
      issues.push({
        code: "SCHEMA_VALIDATION_ERROR",
        path: `${pagePath}/label`,
        message: "Tên trang không được để trống.",
      });
    }
    if (!APP_KEY_REGEX.test(page.id)) {
      issues.push({
        code: "SCHEMA_VALIDATION_ERROR",
        path: `${pagePath}/id`,
        message: `Mã trang "${page.id}" không hợp lệ.`,
      });
    }
    if (!APP_KEY_REGEX.test(page.path)) {
      issues.push({
        code: "SCHEMA_VALIDATION_ERROR",
        path: `${pagePath}/path`,
        message: `Đường dẫn "${page.path}" không hợp lệ.`,
      });
    }
    if (seenPageIds.has(page.id)) {
      issues.push({
        code: "DUPLICATE_PAGE",
        path: pagePath,
        message: `Mã trang "${page.id}" bị trùng.`,
      });
    }
    seenPageIds.add(page.id);

    if (seenPaths.has(page.path)) {
      issues.push({
        code: "DUPLICATE_PATH",
        path: `${pagePath}/path`,
        message: `Đường dẫn "${page.path}" bị trùng.`,
      });
    }
    seenPaths.add(page.path);

    const orderKey = String(page.menuOrder ?? i);
    if (seenMenuOrders.has(orderKey)) {
      issues.push({
        code: "DUPLICATE_MENU_ORDER",
        path: `${pagePath}/menuOrder`,
        message: `Thứ tự menu ${orderKey} bị trùng.`,
      });
    }
    seenMenuOrders.add(orderKey);

    page.visibleToRoles?.forEach((rId, rIdx) => {
      if (!roleMap.has(rId)) {
        issues.push({
          code: "UNKNOWN_ROLE",
          path: `${pagePath}/visibleToRoles/${rIdx}`,
          message: `Vai trò "${rId}" không tồn tại.`,
        });
      }
    });

    const seenCompIds = new Set<string>();
    const seenZoneOrders = new Set<string>();
    (page.components || []).forEach((comp, j) => {
      const compPath = `${pagePath}/components/${j}`;
      if (!APP_KEY_REGEX.test(comp.id)) {
        issues.push({
          code: "SCHEMA_VALIDATION_ERROR",
          path: `${compPath}/id`,
          message: `Mã thành phần "${comp.id}" không hợp lệ.`,
        });
      }
      if (seenCompIds.has(comp.id)) {
        issues.push({
          code: "DUPLICATE_COMPONENT",
          path: compPath,
          message: `Mã thành phần "${comp.id}" bị trùng.`,
        });
      }
      seenCompIds.add(comp.id);

      const zoneOrderKey = `${comp.zone}:${comp.order ?? j}`;
      if (seenZoneOrders.has(zoneOrderKey)) {
        issues.push({
          code: "DUPLICATE_ORDER",
          path: `${compPath}/order`,
          message: `Thứ tự hiển thị thành phần bị trùng.`,
        });
      }
      seenZoneOrders.add(zoneOrderKey);

      comp.visibleToRoles?.forEach((rId, rIdx) => {
        if (!roleMap.has(rId)) {
          issues.push({
            code: "UNKNOWN_ROLE",
            path: `${compPath}/visibleToRoles/${rIdx}`,
            message: `Vai trò "${rId}" không tồn tại.`,
          });
        }
      });

      if (page.layout === "single" && comp.zone === "side") {
        issues.push({
          code: "INVALID_ZONE",
          path: `${compPath}/zone`,
          message: "Trang 1 cột không có vùng phụ.",
        });
      }

      const feat = selectedMap.has(comp.featureId) ? catalogMap.get(comp.featureId) : undefined;
      if (!feat || feat.status !== "supported") {
        issues.push({
          code: "COMPONENT_FEATURE_DISABLED",
          path: `${compPath}/featureId`,
          message: `Chức năng "${comp.featureId}" chưa được bật.`,
        });
        return;
      }

      if (!feat.components.includes(comp.type)) {
        issues.push({
          code: "UNSUPPORTED_COMPONENT",
          path: `${compPath}/type`,
          message: `Chức năng "${comp.featureId}" không hỗ trợ loại thành phần "${comp.type}".`,
        });
      }

      if (!feat.resources.includes(comp.resource)) {
        issues.push({
          code: "UNKNOWN_RESOURCE",
          path: `${compPath}/resource`,
          message: `Tài nguyên "${comp.resource}" không thuộc chức năng "${comp.featureId}".`,
        });
        return;
      }

      if ((comp.type === "form" || comp.type === "action") && !comp.action) {
        issues.push({
          code: "MISSING_ACTION",
          path: `${compPath}/action`,
          message: "Thành phần thao tác bắt buộc chọn hành động.",
        });
        return;
      }

      const effectiveAction = comp.action ?? "read";
      if (
        (comp.type === "table" || comp.type === "detail" || comp.type === "metric") &&
        effectiveAction !== "read"
      ) {
        issues.push({
          code: "READ_ONLY_COMPONENT_ACTION",
          path: `${compPath}/action`,
          message: "Thành phần chỉ đọc không được gắn hành động ghi.",
        });
        return;
      }

      const binding = feat.actions.find(
        (a) => a.resource === comp.resource && a.action === effectiveAction,
      );
      if (!binding) {
        issues.push({
          code: "INVALID_BINDING",
          path: `${compPath}/action`,
          message: `Hành động "${effectiveAction}" không hợp lệ cho tài nguyên "${comp.resource}".`,
        });
        return;
      }

      if (roleMap.size === 0) return;
      const pageRoles = page.visibleToRoles ?? [...roleMap.keys()];
      const visibleRoles = comp.visibleToRoles
        ? pageRoles.filter((r) => comp.visibleToRoles!.includes(r))
        : pageRoles;

      if (visibleRoles.length === 0) {
        issues.push({
          code: "NO_VISIBLE_ROLE",
          path: `${compPath}/visibleToRoles`,
          message: "Không có vai trò nào có thể xem thành phần này.",
        });
      } else if (comp.visibleToRoles || page.visibleToRoles) {
        visibleRoles.forEach((rId) => {
          if (roleMap.has(rId) && !roleMap.get(rId)!.permissions.includes(binding.permission)) {
            issues.push({
              code: "ROLE_LACKS_PERMISSION",
              path: `${compPath}/visibleToRoles`,
              message: `Vai trò "${rId}" thiếu quyền "${binding.permission}".`,
            });
          }
        });
      } else if (
        !visibleRoles.some((rId) => roleMap.get(rId)?.permissions.includes(binding.permission))
      ) {
        issues.push({
          code: "ROLE_LACKS_PERMISSION",
          path: `${compPath}/action`,
          message: `Chưa có vai trò nào được cấp quyền "${binding.permission}".`,
        });
      }
    });
  });

  return issues;
}

export function patchMockDraft(
  tenantId: string,
  appId: string,
  patch: PatchDraftRequest,
  version?: number,
): DraftResponseV25 {
  const data = initTenantStore(tenantId);
  const stored = resolveStoredDraft(data, appId, version);

  if (!stored) {
    const error = new Error("Không tìm thấy bản nháp ứng dụng.");
    (error as unknown as { status: number }).status = 404;
    throw error;
  }

  if (stored.status !== "draft") {
    const error = new Error(
      "Phiên bản này đã xuất bản và không thể chỉnh sửa trực tiếp. Hãy tạo bản nháp mới để sửa.",
    );
    (error as unknown as { status: number; code: string }).status = 400;
    (error as unknown as { code: string }).code = "CANNOT_EDIT_NON_DRAFT";
    throw error;
  }

  if (patch.lockVersion !== stored.lockVersion) {
    const error = new Error(
      "Bản nháp đã được chỉnh sửa bởi phiên khác. Vui lòng tải lại trang.",
    );
    (error as unknown as { status: number; code: string }).status = 409;
    (error as unknown as { code: string }).code = "VERSION_CONFLICT";
    throw error;
  }

  const candidate: AppDraftDefinitionV25 = patch.definition
    ? sanitizeDraftDefinitionV25(patch.definition)
    : {
        ...stored.definition,
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.startingPoint !== undefined ? { startingPoint: patch.startingPoint } : {}),
        ...(patch.features !== undefined ? { features: patch.features } : {}),
        ...(patch.roles !== undefined ? { roles: patch.roles } : {}),
        ...(patch.pages !== undefined ? { pages: patch.pages } : {}),
        ...(patch.workflows !== undefined ? { workflows: patch.workflows } : {}),
      };

  // Khi gửi definition đầy đủ (chuẩn v2.5), kiểm tra nháp như backend PATCH và trả 422 nếu sai
  if (patch.definition) {
    const issues = validateDraftDefinitionV25(candidate);
    if (issues.length > 0) {
      const error = new Error("Bản nháp chưa hợp lệ, vui lòng sửa các lỗi được chỉ ra.");
      const errObj = error as unknown as {
        status: number;
        code: string;
        issues: ValidateDraftIssue[];
      };
      errObj.status = 422;
      errObj.code = "DRAFT_VALIDATION_FAILED";
      errObj.issues = issues;
      throw error;
    }
  }

  const now = new Date().toISOString();
  stored.definition = candidate;
  stored.lockVersion += 1;
  stored.updatedAt = now;
  stored.snapshotChecksum = `mock-chk-${Date.now()}`;

  // Update summary in app list
  const appSummary = data.apps.find((a) => a.appId === appId);
  if (appSummary) {
    appSummary.name = candidate.name;
    appSummary.startingPoint = candidate.startingPoint;
    appSummary.features = candidate.features;
    appSummary.featureCount = candidate.features.length;
    appSummary.updatedAt = now;
  }

  return {
    appId,
    version: stored.definition.version,
    status: stored.status,
    definition: structuredClone(stored.definition),
    lockVersion: stored.lockVersion,
    snapshotChecksum: stored.snapshotChecksum,
    updatedAt: stored.updatedAt,
  };
}

export function validateMockDraft(
  tenantId: string,
  appId: string,
  version?: number,
): ValidateDraftResponse {
  const data = initTenantStore(tenantId);
  const stored = resolveStoredDraft(data, appId, version);

  if (!stored) {
    const error = new Error("Không tìm thấy bản nháp ứng dụng.");
    (error as unknown as { status: number }).status = 404;
    throw error;
  }

  const issues = validateDraftDefinitionV25(stored.definition, {
    requireNonEmptyFeatures: true,
  });

  // Giữ tương thích kiểm tra phụ thuộc bổ sung nếu danh sách trống
  const selectedIds = (stored.definition.features || []).map((f) => f.id);
  const missing = getMissingDependencies(selectedIds, MOCK_CATALOG_FEATURES);
  if (missing.length > 0 && !issues.some((i) => i.code === "MISSING_DEPENDENCY")) {
    for (const depId of missing) {
      issues.push({
        code: "MISSING_DEPENDENCY",
        path: "/features/0",
        message: `Thiếu chức năng phụ thuộc "${depId}".`,
      });
    }
  }

  return {
    valid: issues.length === 0,
    snapshotChecksum: stored.snapshotChecksum,
    issues,
  };
}

function isVisibleToRole(visibleToRoles: string[] | undefined, roleId: string): boolean {
  if (!visibleToRoles || visibleToRoles.length === 0) return true;
  return visibleToRoles.includes(roleId);
}

function hasComponentPermission(
  comp: AppDraftComponent,
  permissions: Set<string>,
): boolean {
  const feat = MOCK_CATALOG_FEATURES.find((f) => f.id === comp.featureId);
  if (!feat) return false;
  const effectiveAction = comp.action ?? "read";
  const binding = feat.actions.find(
    (a) => a.resource === comp.resource && a.action === effectiveAction,
  );
  if (!binding) return false;
  return permissions.has(binding.permission);
}

export function previewMockDraft(
  tenantId: string,
  appId: string,
  input: PreviewDraftRequest,
  version?: number,
): PreviewDraftResponse {
  const data = initTenantStore(tenantId);
  const stored = resolveStoredDraft(data, appId, version);

  if (!stored) {
    const error = new Error("Không tìm thấy bản nháp ứng dụng.");
    (error as unknown as { status: number }).status = 404;
    throw error;
  }

  const issues = validateDraftDefinitionV25(stored.definition);
  if (issues.length > 0) {
    const error = new Error("Bản nháp cần hợp lệ trước khi xem trước.");
    const errObj = error as unknown as {
      status: number;
      code: string;
      issues: ValidateDraftIssue[];
    };
    errObj.status = 422;
    errObj.code = "DRAFT_VALIDATION_FAILED";
    errObj.issues = issues;
    throw error;
  }

  const role = stored.definition.roles.find((r) => r.id === input.roleId);
  if (!role) {
    const error = new Error(`Vai trò "${input.roleId}" chưa được khai báo trong bản nháp.`);
    (error as unknown as { status: number; code: string }).status = 400;
    (error as unknown as { code: string }).code = "PREVIEW_ROLE_NOT_FOUND";
    throw error;
  }

  const permissions = new Set(role.permissions);
  const filteredPages: AppDraftPage[] = [...stored.definition.pages]
    .sort((a, b) => (a.menuOrder ?? 0) - (b.menuOrder ?? 0))
    .filter((p) => !p.hidden && isVisibleToRole(p.visibleToRoles, input.roleId))
    .map((p) => ({
      ...p,
      components: [...p.components]
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .filter(
          (c) =>
            !c.hidden &&
            isVisibleToRole(c.visibleToRoles, input.roleId) &&
            hasComponentPermission(c, permissions),
        ),
    }))
    .filter((p) => p.components.length > 0);

  return {
    appId,
    version: stored.definition.version,
    mode: "preview",
    roleId: input.roleId,
    viewport: input.viewport,
    snapshotChecksum: stored.snapshotChecksum,
    snapshot: {
      schemaVersion: "2.5",
      name: stored.definition.name,
      features: stored.definition.features,
      pages: filteredPages,
    },
    sampleData: {
      label: "Dữ liệu thử - chỉ xem",
      readOnly: true,
      records: [],
    },
  };
}

export function publishMockDraft(
  tenantId: string,
  appId: string,
  input: PublishDraftRequest,
  version?: number,
): PublishDraftResponse {
  const data = initTenantStore(tenantId);
  const stored = resolveStoredDraft(data, appId, version);
  if (!stored) {
    const error = new Error("Không tìm thấy bản nháp ứng dụng.");
    (error as unknown as { status: number }).status = 404;
    throw error;
  }
  if (input.lockVersion !== stored.lockVersion) {
    const error = new Error("Bản nháp đã bị thay đổi. Vui lòng tải lại.");
    (error as unknown as { status: number; code: string }).status = 409;
    (error as unknown as { code: string }).code = "VERSION_CONFLICT";
    throw error;
  }
  if (input.expectedChecksum && input.expectedChecksum !== stored.snapshotChecksum) {
    const error = new Error("Nội dung bản nháp đã thay đổi so với lần tải trước. Vui lòng tải lại.");
    (error as unknown as { status: number; code: string }).status = 409;
    (error as unknown as { code: string }).code = "CHECKSUM_MISMATCH";
    throw error;
  }
  const issues = validateDraftDefinitionV25(stored.definition, {
    requireNonEmptyFeatures: true,
    requirePublishReady: true,
  });
  if (issues.length > 0) {
    const error = new Error("Bản nháp có lỗi, chưa thể xuất bản.");
    const errObj = error as unknown as {
      status: number;
      code: string;
      issues: ValidateDraftIssue[];
    };
    errObj.status = 422;
    errObj.code = "DRAFT_VALIDATION_FAILED";
    errObj.issues = issues;
    throw error;
  }
  const now = new Date().toISOString();
  const ver = stored.definition.version;
  stored.status = "published";
  stored.lockVersion += 1;
  stored.updatedAt = now;

  // Store immutable snapshot for runtime & diffing
  const snapshot = structuredClone(stored.definition) as PublishedAppV25;
  data.publishedVersions.set(versionKey(appId, ver), snapshot);
  data.latestPublishedVersions.set(appId, ver);

  const summary = data.apps.find((a) => a.appId === appId);
  if (summary) {
    summary.status = "published";
    summary.versionStatus = "published";
    summary.version = ver;
    summary.updatedAt = now;
  }
  return {
    appId,
    version: ver,
    publishedAt: now,
    checksum: stored.snapshotChecksum,
    lockVersion: stored.lockVersion,
    status: "published",
  };
}

export function getMockPublishedVersion(
  tenantId: string,
  appId: string,
  version?: number,
): PublishedAppV25 | null {
  const data = initTenantStore(tenantId);
  const targetVer = version ?? data.latestPublishedVersions.get(appId);
  if (targetVer === undefined) return null;
  const snapshot = data.publishedVersions.get(versionKey(appId, targetVer));
  if (!snapshot) return null;
  return structuredClone(snapshot);
}

export function getMockRuntime(
  tenantId: string,
  appId: string,
): PublishedAppV25 | null {
  const data = initTenantStore(tenantId);
  const latestPublished = data.latestPublishedVersions.get(appId);
  if (latestPublished === undefined) return null;
  const snapshot = data.publishedVersions.get(versionKey(appId, latestPublished));
  if (!snapshot) return null;
  return structuredClone(snapshot);
}

export function assignMockAppRole(
  tenantId: string,
  appId: string,
  membershipId: string,
  roleCode: string,
): ManagedAppRoleResponse {
  const data = initTenantStore(tenantId);
  const key = `${appId}:${membershipId}`;
  let roleSet = data.appRoles.get(key);
  if (!roleSet) {
    roleSet = new Set<string>();
    data.appRoles.set(key, roleSet);
  }
  roleSet.add(roleCode);
  return {
    appId,
    membershipId,
    roleCode,
    status: "assigned",
  };
}

export function hasMockAppRole(
  tenantId: string,
  appId: string,
  membershipId: string,
  roleCode: string,
): boolean {
  const data = initTenantStore(tenantId);
  const roleSet = data.appRoles.get(`${appId}:${membershipId}`);
  return Boolean(roleSet?.has(roleCode));
}
