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

/**
 * Feature ID pattern: ^[a-z][a-z0-9_-]{1,63}\.[a-z][a-z0-9_-]{1,63}$
 * Defined as string to remain flexible when catalog introduces new features.
 */
export type FeatureId = string;

export const KNOWN_FEATURE_IDS = [
  "erp.materials",
  "erp.purchase_requests",
  "erp.inventory",
  "crm.customers",
  "crm.opportunities",
  "hr.payroll",
  "hr.employees",
] as const;

export type StartingPoint = "erp" | "crm" | "hr" | "blank";

export type FeatureDomain = "erp" | "crm" | "hr" | string;

export interface FeatureAction {
  resource: string;
  action: string;
  permission: string;
}

export interface CatalogFeature {
  id: FeatureId;
  version: number;
  domain: FeatureDomain;
  dependencies: FeatureId[];
  resources: string[];
  actions: FeatureAction[];
  permissions: string[];
  components: Array<"form" | "table" | "detail" | "metric" | "action" | "my_tasks" | "process_guard" | "context_assistant">;
  status: string; // e.g., "supported", "beta", "deprecated"
  label?: string; // Optional in catalog contract
  description?: string; // Optional in catalog contract
}

export interface CatalogPreset {
  id: StartingPoint;
  version: number;
  suggestedFeatures: FeatureId[];
  label?: string;
  description?: string;
}

export interface CatalogResponse {
  catalogVersion: string;
  features: CatalogFeature[];
}

export interface PresetsResponse {
  catalogVersion: string;
  presets: CatalogPreset[];
}

export interface AppDraftFeature {
  id: FeatureId;
  version: number;
}

export interface AppDraftRole {
  id: string;
  permissions: string[];
}

export interface AppDraftComponent {
  id: string;
  type: "form" | "table" | "detail" | "metric" | "action" | "my_tasks" | "process_guard" | "context_assistant";
  componentVersion?: number;
  featureId: FeatureId;
  resource: string;
  action?: string; // Optional per schema draft/published
  zone: "main" | "side" | "H" | "P" | "D" | "I";
  label?: string; // Optional per schema draft/published
  order?: number;
  visibleToRoles?: string[];
  visibilityMode?: "all" | "custom";
  hidden?: boolean;
}

export interface AppDraftPage {
  id: string;
  label: string;
  icon?: string;
  path: string;
  layout: "single" | "two_columns" | "hpdi_overview";
  menuOrder?: number;
  visibleToRoles?: string[];
  visibilityMode?: "all" | "custom";
  hidden?: boolean;
  components: AppDraftComponent[];
}

export interface AppDraftWorkflow {
  id: string;
  featureId: FeatureId;
  trigger: string;
}

export interface AppDraftDefinitionV25 {
  schemaVersion: "2.5";
  startingPoint?: StartingPoint;
  tenantId: string;
  appId: string;
  version: number;
  name: string;
  features: AppDraftFeature[];
  roles: AppDraftRole[];
  pages: AppDraftPage[];
  workflows?: AppDraftWorkflow[];
}

export interface AppDraftStored {
  definition: AppDraftDefinitionV25;
  lockVersion: number;
  revision: number;
  updatedAt: string;
}

export type AppVersionStatus =
  | "draft"
  | "published"
  | "failed"
  | "reconciliation_required"
  | "publishing";

export interface AppSummary {
  appId: string;
  appKey: string;
  name: string;
  schemaVersion: "1.0" | "2.5";
  startingPoint?: StartingPoint;
  version: number;
  status: AppVersionStatus | string;
  versionStatus?: AppVersionStatus | string;
  lockVersion?: number;
  snapshotChecksum?: string;
  updatedAt?: string;
  featureCount?: number;
  features?: AppDraftFeature[];
}

/** GET /v1/runtime/apps: app đã xuất bản mới nhất mà người dùng chạy được (B11, #142) */
export interface RuntimeAppSummary {
  appId: string;
  version: number;
  schemaVersion: string;
  name: string;
  pinnedCatalogVersion?: string | null;
  snapshotChecksum?: string;
  /** Chỉ có ở chế độ mẫu (backend không trả) – dùng nhận diện slug mẫu */
  appKey?: string;
  startingPoint?: StartingPoint;
}
export interface CreateAppRequest {
  schemaVersion?: "2.5";
  name: string;
  appKey: string;
  startingPoint?: StartingPoint;
  presetVersion?: number;
}

export interface CreateAppResponse {
  appId: string;
  version: number;
  lockVersion: number;
  definition: AppDraftDefinitionV25;
  draft: AppDraftDefinitionV25;
}

export interface PatchDraftRequest {
  lockVersion: number;
  definition?: AppDraftDefinitionV25;
  idempotencyKey?: string;
  name?: string;
  startingPoint?: StartingPoint;
  features?: AppDraftFeature[];
  roles?: AppDraftRole[];
  pages?: AppDraftPage[];
  workflows?: AppDraftWorkflow[];
}

export interface PatchDraftResponse {
  revision: number;
  lockVersion: number;
  checksum: string;
  definition: AppDraftDefinitionV25;
}

export interface DraftResponseV25 {
  appId: string;
  version?: number;
  status?: AppVersionStatus | string;
  definition: AppDraftDefinitionV25;
  lockVersion: number;
  snapshotChecksum?: string;
  updatedAt?: string;
  issues?: ValidateDraftIssue[];
}

export interface CreateDraftVersionResponse {
  appId: string;
  version: number;
  status: "draft";
  schemaVersion?: string;
  lockVersion: number;
  snapshotChecksum?: string;
  pinnedCatalogVersion?: string;
  baseVersion: number;
}

export interface ValidateDraftIssue {
  code: string;
  path: string;
  message: string;
}

export interface ValidateDraftResponse {
  valid: boolean;
  snapshotChecksum: string;
  issues: ValidateDraftIssue[];
}

export type PreviewViewport = "desktop" | "mobile";

export interface PreviewDraftRequest {
  roleId: string;
  viewport: PreviewViewport;
}

export interface PreviewDraftResponse {
  appId: string;
  version: number;
  mode: "preview";
  roleId: string;
  viewport: PreviewViewport;
  snapshotChecksum: string;
  snapshot: {
    schemaVersion: "2.5";
    name: string;
    features: AppDraftFeature[];
    pages: AppDraftPage[];
  };
  sampleData: {
    label: string;
    readOnly: boolean;
    records: unknown[];
  };
}

export interface PublishDraftRequest {
  expectedChecksum: string;
  lockVersion: number;
  idempotencyKey?: string;
}

export interface PublishDraftResponse {
  appId: string;
  version: number;
  publishedAt: string;
  checksum: string;
  lockVersion: number;
  status?: AppVersionStatus | string;
}

export interface ManagedAppRoleResponse {
  appId: string;
  membershipId: string;
  roleCode: string;
  status: "assigned" | "revoked";
}

export const APP_KEY_REGEX = /^[a-z][a-z0-9_-]{1,63}$/;
