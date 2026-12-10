/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

export type AppShareStatus = "active" | "revoked";
export type AppShareAllowedAction = "read" | "write";

export interface AppShareRecordScope {
  type: "ids";
  ids: string[];
}

export interface AppShare {
  id: string;
  tenantId: string;
  sourceApplicationId: string;
  targetApplicationId: string;
  resourceType: "materials" | string;
  allowedActions: AppShareAllowedAction[];
  writeActions: string[];
  recordScope: AppShareRecordScope;
  targetRoles: string[];
  status: AppShareStatus;
  revision: number;
  createdByMembershipId: string;
  approvedByMembershipId: string;
  createdAt: string;
  updatedAt: string;
  revokedAt: string | null;
}

export interface CreateAppShareInput {
  sourceAppId: string;
  targetAppId: string;
  resourceType?: "materials";
  allowedActions: AppShareAllowedAction[];
  writeActions?: string[];
  recordIds: string[];
  targetRoles: string[];
}

export interface UpdateAppShareInput {
  resourceType?: "materials";
  allowedActions: AppShareAllowedAction[];
  writeActions?: string[];
  recordIds: string[];
  targetRoles: string[];
  expectedRevision: number;
}

export interface SharedMaterialSummary {
  id: string;
  sku: string;
  name: string;
  unit: string;
  note: string | null;
  version: number;
}

export interface SharedMaterialRecord {
  id: string;
  sku: string;
  name: string;
  unit: string;
  note: string | null;
  version: number;
  updatedAt?: string;
}

export interface UpdateSharedNoteInput {
  note: string;
  expectedVersion: number;
  idempotencyKey?: string;
}

export interface IncomingAppShare {
  shareId: string;
  sourceApplicationId: string;
  sourceApplicationName: string;
  resourceType: "materials" | string;
  allowedActions: AppShareAllowedAction[];
  writeActions: string[];
  recordScope: AppShareRecordScope;
  revision: number;
  recordSummaries: SharedMaterialSummary[];
}

export interface ListIncomingSharesResult {
  items: IncomingAppShare[];
}

export interface TargetAppRoleInfo {
  id: string;
  name?: string;
  permissions: string[];
}

export interface TargetAppSharingPrerequisites {
  appId: string;
  hasMaterialsFeature: boolean;
  roles: TargetAppRoleInfo[];
}

export const EXCLUDED_TARGET_SHARE_ROLES = new Set(["designer", "publisher"]);

export const APP_SHARE_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const APP_SHARE_ROLE_REGEX = /^[a-z][a-z0-9_-]{1,63}$/;
