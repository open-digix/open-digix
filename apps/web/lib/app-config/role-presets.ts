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
 * Bảng quy tắc tự động điền quyền cho vai trò mẫu (Issue #136).
 * Quyền CHỈ được lấy từ `enabledFeatures[].actions[].permission` của catalog đang bật,
 * không tự ghép chuỗi. Hành động nào catalog không có sẽ tự động bỏ qua.
 *
 * | Vai trò    | Quy tắc theo (tài nguyên, hành động)                                                           |
 * |------------|------------------------------------------------------------------------------------------------|
 * | buyer      | materials: read; requests: create, read, submit; stock: read                                   |
 * | approver   | materials: read; requests: read, approve, reject                                               |
 * | warehouse  | materials: create, read, update_note; requests: read; receipts: receive, read; stock: read     |
 * | sales      | customers: create, read; contacts: create_contact, read; opportunities: create, read, advance; |
 * |            | materials: read                                                                                |
 * | manager    | mọi hành động read + approve, reject + opportunities: advance                                  |
 * | viewer     | mọi hành động read                                                                             |
 */

import {
  isSystemPermission,
  splitSystemPermissions,
} from "./system-permissions";
import type { AppDraftRole, CatalogFeature, FeatureAction } from "./types";
import { getRoleLabel } from "../tenant/types";

export interface RolePresetOption {
  id: string;
  label: string;
}

export const ROLE_PRESET_IDS = [
  "buyer",
  "approver",
  "warehouse",
  "sales",
  "payroll_maker",
  "payroll_approver",
  "employee",
  "hr_manager",
  "attendance_manager",
  "manager",
  "viewer",
] as const;

export const ROLE_PRESETS: readonly RolePresetOption[] = ROLE_PRESET_IDS.map(
  (id) => ({ id, label: getRoleLabel(id) }),
);

const PRESET_ROLE_ID_SET = new Set(ROLE_PRESETS.map((r) => r.id));

const EXPLICIT_PRESET_PAIRS: Record<string, ReadonlySet<string>> = {
  buyer: new Set([
    "materials:read",
    "requests:create",
    "requests:read",
    "requests:submit",
    "stock:read",
  ]),
  approver: new Set([
    "materials:read",
    "requests:read",
    "requests:approve",
    "requests:reject",
    "shifts:read",
    "assignments:read",
    "events:read",
    "periods:read",
  ]),
  warehouse: new Set([
    // Thủ kho quản lý danh mục vật tư: app ERP mới cần có người tạo được vật tư
    "materials:create",
    "materials:read",
    "materials:update_note",
    "requests:read",
    "receipts:receive",
    "receipts:read",
    "stock:read",
  ]),
  sales: new Set([
    "customers:create",
    "customers:read",
    "contacts:create_contact",
    "contacts:read",
    "opportunities:create",
    "opportunities:read",
    "opportunities:advance",
    "materials:read",
  ]),
  payroll_maker: new Set([
    "rules:read",
    "rules:create",
    "periods:read",
    "periods:create",
    "inputs:read",
    "inputs:import",
    "runs:read",
    "runs:compute",
    "runs:submit",
    "payslips:read",
  ]),
  payroll_approver: new Set([
    "rules:read",
    "rules:approve",
    "periods:read",
    "inputs:read",
    "runs:read",
    "runs:approve",
    "runs:reject",
    "payslips:read",
  ]),
  employee: new Set([
    "payslips:read",
    "shifts:read",
    "assignments:read",
    "assignments:read_self",
    "events:record_self",
    "events:read",
    "requests:create_self",
    "requests:read",
    "requests:submit",
  ]),
  hr_manager: new Set([
    "employees:create",
    "employees:read",
    "employees:update",
    "employees:delete",
    "employees:link_account",
  ]),
  attendance_manager: new Set([
    "shifts:create",
    "shifts:read",
    "assignments:create",
    "assignments:read",
    "assignments:read_team",
    "assignments:change",
    "calendar:manage",
    "events:read",
    "requests:read",
    "requests:approve",
    "requests:reject",
    "periods:create",
    "periods:read",
    "periods:review",
    "periods:reconcile",
    "periods:confirm",
  ]),
};

/**
 * Vai trò mẫu chỉ lấy quyền trong các chức năng thuộc nghiệp vụ của nó.
 * Nhiều module dùng chung tên tài nguyên (`requests`, `periods`), nên nếu chỉ
 * so cặp tài nguyên:hành động thì vd. Quản lý chấm công sẽ nhận nhầm quyền kỳ
 * lương (`hr.payroll.periods.*`). `manager`/`viewer` áp dụng mọi chức năng.
 */
const PRESET_FEATURE_PREFIXES: Record<string, readonly string[]> = {
  buyer: ["erp."],
  warehouse: ["erp."],
  sales: ["crm.", "erp.materials"],
  approver: ["erp.", "hr.attendance"],
  payroll_maker: ["hr.payroll"],
  payroll_approver: ["hr.payroll"],
  employee: ["hr.payroll", "hr.attendance"],
  hr_manager: ["hr.employees"],
  attendance_manager: ["hr.attendance"],
};

function presetCoversFeature(roleId: string, featureId: string): boolean {
  const prefixes = PRESET_FEATURE_PREFIXES[roleId];
  if (!prefixes) return true;
  return prefixes.some((prefix) =>
    prefix.endsWith(".") ? featureId.startsWith(prefix) : featureId === prefix,
  );
}

export function isPresetRoleId(roleId: string): boolean {
  return PRESET_ROLE_ID_SET.has(roleId);
}

function matchesPresetAction(roleId: string, act: FeatureAction): boolean {
  if (roleId === "viewer") {
    return act.action === "read";
  }
  if (roleId === "manager") {
    return (
      act.action === "read" ||
      act.action === "approve" ||
      act.action === "reject" ||
      (act.resource === "opportunities" && act.action === "advance")
    );
  }
  const allowedPairs = EXPLICIT_PRESET_PAIRS[roleId];
  if (!allowedPairs) return false;
  return allowedPairs.has(`${act.resource}:${act.action}`);
}

/**
 * Trả về danh sách quyền tự động cho vai trò mẫu, chỉ lấy từ `enabledFeatures[].actions[].permission`.
 */
export function presetPermissions(
  roleId: string,
  enabledFeatures: readonly CatalogFeature[],
): string[] {
  if (!isPresetRoleId(roleId)) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const feature of enabledFeatures) {
    if (!presetCoversFeature(roleId, feature.id)) continue;
    for (const act of feature.actions || []) {
      if (matchesPresetAction(roleId, act) && !seen.has(act.permission)) {
        seen.add(act.permission);
        result.push(act.permission);
      }
    }
  }
  return result;
}

/**
 * So sánh 2 tập quyền không phụ thuộc thứ tự.
 */
export function samePermissionSet(
  left: readonly string[],
  right: readonly string[],
): boolean {
  const a = new Set(left);
  const b = new Set(right);
  if (a.size !== b.size) return false;
  for (const perm of a) {
    if (!b.has(perm)) return false;
  }
  return true;
}

/**
 * Xác định một vai trò có đang ở chế độ "Tự động theo vai trò mẫu" hay không
 * (chỉ tính ở client, không thêm trường vào definition).
 */
export function isRoleAutoPreset(
  role: AppDraftRole,
  enabledFeatures: readonly CatalogFeature[],
  manuallyUnlockedRoleIds?: ReadonlySet<string>,
): boolean {
  if (!isPresetRoleId(role.id)) return false;
  if (manuallyUnlockedRoleIds?.has(role.id)) return false;
  const expected = presetPermissions(role.id, enabledFeatures);
  // Quyền hệ thống (ai.ask, share.manage...) chọn riêng, không làm vai trò mất chế độ tự động
  const featurePerms = (role.permissions || []).filter(
    (p) => !isSystemPermission(p),
  );
  return samePermissionSet(featurePerms, expected);
}

/**
 * Khi bật / tắt chức năng, tự động cập nhật quyền cho các vai trò đang ở chế độ tự động.
 * Các vai trò tùy chỉnh hoặc nháp cũ có quyền khác mẫu giữ nguyên (trừ khi truyền permissionsToRemove).
 */
export function syncAutoPresetRolesForFeatures(params: {
  roles: readonly AppDraftRole[];
  prevEnabledFeatures: readonly CatalogFeature[];
  nextEnabledFeatures: readonly CatalogFeature[];
  manuallyUnlockedRoleIds?: ReadonlySet<string>;
  disabledFeatureCleanup?: {
    featureId: string;
    permissionsToRemove: readonly string[];
  };
}): AppDraftRole[] {
  const {
    roles,
    prevEnabledFeatures,
    nextEnabledFeatures,
    manuallyUnlockedRoleIds,
    disabledFeatureCleanup,
  } = params;
  const removeSet = disabledFeatureCleanup
    ? new Set(disabledFeatureCleanup.permissionsToRemove)
    : null;

  return roles.map((role) => {
    if (isRoleAutoPreset(role, prevEnabledFeatures, manuallyUnlockedRoleIds)) {
      const { system } = splitSystemPermissions(role.permissions || []);
      return {
        ...role,
        permissions: [
          ...presetPermissions(role.id, nextEnabledFeatures),
          ...system,
        ],
      };
    }
    if (disabledFeatureCleanup && removeSet) {
      return {
        ...role,
        permissions: role.permissions.filter(
          (p) =>
            !removeSet.has(p) &&
            !p.startsWith(`${disabledFeatureCleanup.featureId}.`),
        ),
      };
    }
    return role;
  });
}
