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

import type {
  AppDraftComponent,
  AppDraftDefinitionV25,
  AppDraftPage,
  AppDraftRole,
  AppDraftWorkflow,
  CatalogFeature,
  ValidateDraftIssue,
} from "./types";
import {
  formatActionLabel,
  formatResourceLabel,
  getFeatureLabel,
} from "./feature-labels";
import { getRoleLabel } from "../tenant/types";

/**
 * Bảng dịch tiếng Việt đầy đủ cho toàn bộ mã lỗi APP_V2_ISSUE_CODES
 * (đối chiếu apps/api/src/validator/app-v2.validator.ts).
 */
export const APP_V2_ISSUE_MESSAGES_VI: Record<string, string> = {
  SCHEMA_VALIDATION_ERROR: "Cấu trúc bản nháp chưa đúng định dạng yêu cầu.",
  PUBLISH_CONTEXT_INCOMPLETE: "Ngữ cảnh xuất bản của hệ thống chưa đầy đủ.",
  CATALOG_VERSION_MISMATCH: "Phiên bản danh mục chức năng đã thay đổi so với bản nháp.",
  SCOPE_MISMATCH: "Thông tin doanh nghiệp, mã ứng dụng hoặc phiên bản không khớp.",
  DUPLICATE_FEATURE: "Chức năng bị chọn trùng lặp.",
  UNSUPPORTED_FEATURE: "Chức năng này hiện không được danh mục hỗ trợ.",
  MISSING_DEPENDENCY: "Thiếu chức năng phụ thuộc bắt buộc.",
  FEATURE_IN_USE: "Không thể tắt chức năng đang có dữ liệu hoặc quy trình hoạt động.",
  DUPLICATE_ROLE: "Mã vai trò bị trùng lặp.",
  UNKNOWN_PERMISSION: "Quyền không có trong danh mục chức năng đang bật.",
  DUPLICATE_PAGE: "Mã trang bị trùng lặp.",
  DUPLICATE_PATH: "Đường dẫn trang bị trùng với một trang khác.",
  DUPLICATE_MENU_ORDER: "Thứ tự menu giữa các trang bị trùng lặp.",
  DUPLICATE_COMPONENT: "Mã thành phần trong trang bị trùng lặp.",
  DUPLICATE_ORDER: "Thứ tự hiển thị thành phần trong cùng vùng bị trùng lặp.",
  DUPLICATE_WORKFLOW: "Mã quy trình bị trùng lặp.",
  WORKFLOW_FEATURE_DISABLED: "Quy trình đang gắn với chức năng chưa được bật.",
  UNKNOWN_WORKFLOW_TRIGGER: "Sự kiện kích hoạt quy trình không hợp lệ cho chức năng này.",
  UNKNOWN_ROLE: "Vai trò được tham chiếu không tồn tại trong ứng dụng.",
  INVALID_ZONE: "Trang bố cục 1 cột không có vùng phụ.",
  UNSUPPORTED_COMPONENT_VERSION: "Phiên bản thành phần không được hỗ trợ.",
  COMPONENT_FEATURE_DISABLED: "Thành phần đang dùng chức năng chưa được bật.",
  UNSUPPORTED_COMPONENT: "Loại thành phần này không được chức năng hỗ trợ.",
  UNKNOWN_RESOURCE: "Tài nguyên không thuộc chức năng đã chọn.",
  MISSING_ACTION: "Thành phần thao tác (Biểu mẫu / Nút thao tác) bắt buộc chọn hành động.",
  READ_ONLY_COMPONENT_ACTION: "Thành phần chỉ đọc (Bảng / Chi tiết / Chỉ số) không được gắn hành động ghi.",
  INVALID_BINDING: "Hành động không hợp lệ cho chức năng và tài nguyên đã chọn.",
  NO_VISIBLE_ROLE: "Không có vai trò nào có thể xem thành phần này.",
  ROLE_LACKS_PERMISSION: "Vai trò được xem thành phần chưa được cấp quyền tương ứng.",
  EMPTY_FEATURES: "Cần chọn ít nhất một chức năng cho ứng dụng.",
  VALIDATION_FAILED: "Bản nháp có lỗi cấu hình cần sửa trước khi tiếp tục.",
};

export function formatIssueMessageVi(issue: ValidateDraftIssue): string {
  return (
    APP_V2_ISSUE_MESSAGES_VI[issue.code] ||
    "Cấu hình tại vị trí này chưa hợp lệ. Vui lòng kiểm tra lại."
  );
}

export type BuilderTabId =
  | "features"
  | "pages"
  | "roles"
  | "preview"
  | "publish"
  | "sharing"
  | "members"
  | "ai";

export interface ParsedIssueTarget {
  tab: BuilderTabId;
  pageIndex?: number;
  componentIndex?: number;
  roleIndex?: number;
  permissionIndex?: number;
  featureIndex?: number;
  field?: string;
  /** Lời nhắc hiển thị ngay tại chỗ cần sửa (từ checklist hoặc lỗi kiểm tra). */
  message?: string;
}

/**
 * Phân tích JSON Pointer path từ backend (ví dụ `/pages/1/components/0/action`, `/roles/0/permissions/2`)
 * để điều hướng chính xác tới thẻ, trang, thành phần, vai trò và ô nhập lỗi.
 */
export function parseIssuePath(path: string): ParsedIssueTarget {
  const clean = (path || "").trim();
  if (!clean || clean === "/") {
    return { tab: "features" };
  }

  // /pages/:pageIdx/components/:compIdx/:field?
  const compMatch = clean.match(/^\/pages\/(\d+)\/components\/(\d+)(?:\/([^/]+))?/);
  if (compMatch) {
    return {
      tab: "pages",
      pageIndex: parseInt(compMatch[1], 10),
      componentIndex: parseInt(compMatch[2], 10),
      field: compMatch[3] || undefined,
    };
  }

  // /pages/:pageIdx/:field?
  const pageMatch = clean.match(/^\/pages\/(\d+)(?:\/([^/]+))?/);
  if (pageMatch) {
    return {
      tab: "pages",
      pageIndex: parseInt(pageMatch[1], 10),
      field: pageMatch[2] || undefined,
    };
  }

  if (clean.startsWith("/pages")) {
    return { tab: "pages" };
  }

  // /roles/:roleIdx/permissions/:permIdx
  const rolePermMatch = clean.match(/^\/roles\/(\d+)\/permissions\/(\d+)/);
  if (rolePermMatch) {
    return {
      tab: "roles",
      roleIndex: parseInt(rolePermMatch[1], 10),
      permissionIndex: parseInt(rolePermMatch[2], 10),
      field: "permissions",
    };
  }

  // /roles/:roleIdx/:field?
  const roleMatch = clean.match(/^\/roles\/(\d+)(?:\/([^/]+))?/);
  if (roleMatch) {
    return {
      tab: "roles",
      roleIndex: parseInt(roleMatch[1], 10),
      field: roleMatch[2] || undefined,
    };
  }

  if (clean.startsWith("/roles")) {
    return { tab: "roles" };
  }

  // /features/:featIdx
  const featMatch = clean.match(/^\/features\/(\d+)/);
  if (featMatch) {
    return {
      tab: "features",
      featureIndex: parseInt(featMatch[1], 10),
      field: "features",
    };
  }

  return { tab: "features" };
}

export function formatPermissionLabelVi(
  permission: string,
  catalogFeatures?: CatalogFeature[],
): string {
  const trimmed = (permission || "").trim();
  if (!trimmed) return "Quyền không xác định";

  if (catalogFeatures) {
    for (const feat of catalogFeatures) {
      const act = feat.actions.find((a) => a.permission === trimmed);
      if (act) {
        return `${formatResourceLabel(act.resource, feat.id)}: ${formatActionLabel(act.action)}`;
      }
    }
  }

  const parts = trimmed.split(".");
  if (parts.length >= 4) {
    const resource = parts[parts.length - 2];
    const action = parts[parts.length - 1];
    const featureId = parts.slice(0, -2).join(".");
    return `${formatResourceLabel(resource, featureId)}: ${formatActionLabel(action)}`;
  }
  if (trimmed === "share.manage") return "Chia sẻ ứng dụng";
  if (trimmed === "ai.sources.manage") return "Quản lý nguồn tri thức AI";
  if (trimmed === "ai.ask") return "Dùng trợ lý AI";
  if (trimmed === "ai.runtime_data.read") return "Cho AI đọc dữ liệu nghiệp vụ";
  return trimmed;
}

const FIELD_LABELS_VI: Record<string, string> = {
  label: "Tên hiển thị",
  path: "Đường dẫn",
  layout: "Bố cục",
  menuOrder: "Thứ tự menu",
  visibleToRoles: "Giới hạn vai trò",
  featureId: "Chức năng",
  type: "Loại thành phần",
  resource: "Tài nguyên",
  action: "Hành động",
  zone: "Vùng hiển thị",
  order: "Thứ tự",
  permissions: "Quyền hạn",
  id: "Mã định danh",
};

export function formatIssueLocationVi(
  path: string,
  draft: AppDraftDefinitionV25,
): string {
  const target = parseIssuePath(path);

  if (target.tab === "pages") {
    if (target.pageIndex !== undefined) {
      const page = draft.pages[target.pageIndex];
      const pageName = page?.label ? `Trang "${page.label}"` : `Trang #${target.pageIndex + 1}`;
      if (target.componentIndex !== undefined) {
        const comp = page?.components[target.componentIndex];
        const compName = comp?.label
          ? `Thành phần "${comp.label}"`
          : `Thành phần #${target.componentIndex + 1}`;
        const fieldName = target.field ? FIELD_LABELS_VI[target.field] : undefined;
        return fieldName
          ? `${pageName} → ${compName} → ${fieldName}`
          : `${pageName} → ${compName}`;
      }
      const fieldName = target.field ? FIELD_LABELS_VI[target.field] : undefined;
      return fieldName ? `${pageName} → ${fieldName}` : pageName;
    }
    return "Trang & menu";
  }

  if (target.tab === "roles") {
    if (target.roleIndex !== undefined) {
      const role = draft.roles[target.roleIndex];
      const roleName = role?.id
        ? `Vai trò ${getRoleLabel(role.id)}`
        : `Vai trò #${target.roleIndex + 1}`;
      const fieldName = target.field ? FIELD_LABELS_VI[target.field] : undefined;
      return fieldName ? `${roleName} → ${fieldName}` : roleName;
    }
    return "Vai trò & quyền";
  }

  if (target.featureIndex !== undefined) {
    const feat = draft.features[target.featureIndex];
    if (feat?.id) {
      return `Chức năng "${getFeatureLabel(feat.id)}"`;
    }
    return `Chức năng #${target.featureIndex + 1}`;
  }

  return "Chức năng ứng dụng";
}

export interface GroupedIssueDisplay {
  key: string;
  location: string;
  message: string;
  firstIssue: ValidateDraftIssue;
  count: number;
}

/**
 * Gom nhóm các lỗi cùng vai trò và cùng mã (ví dụ nhiều quyền mồ côi của cùng một vai trò)
 * thành 1 dòng tiếng Việt dễ hiểu, không lộ mã kỹ thuật.
 */
export function groupIssuesForDisplay(
  issues: ValidateDraftIssue[],
  draft: AppDraftDefinitionV25,
  catalogFeatures?: CatalogFeature[],
): GroupedIssueDisplay[] {
  const result: GroupedIssueDisplay[] = [];
  const roleGroupMap = new Map<
    string,
    {
      index: number;
      roleName: string;
      code: string;
      permLabels: string[];
      firstIssue: ValidateDraftIssue;
    }
  >();

  issues.forEach((issue, idx) => {
    const parsed = parseIssuePath(issue.path);
    if (
      parsed.tab === "roles" &&
      parsed.roleIndex !== undefined &&
      parsed.permissionIndex !== undefined &&
      issue.code === "UNKNOWN_PERMISSION"
    ) {
      const role = draft.roles[parsed.roleIndex];
      const roleName = role?.id
        ? `Vai trò ${getRoleLabel(role.id)}`
        : `Vai trò #${parsed.roleIndex + 1}`;
      const rawPerm = role?.permissions?.[parsed.permissionIndex] || "";
      const permLabel = formatPermissionLabelVi(rawPerm, catalogFeatures);
      const groupKey = `role:${parsed.roleIndex}:${issue.code}`;
      const existing = roleGroupMap.get(groupKey);
      if (existing) {
        if (!existing.permLabels.includes(permLabel)) {
          existing.permLabels.push(permLabel);
        }
      } else {
        roleGroupMap.set(groupKey, {
          index: result.length,
          roleName,
          code: issue.code,
          permLabels: [permLabel],
          firstIssue: issue,
        });
        result.push({
          key: groupKey,
          location: roleName,
          message: "",
          firstIssue: issue,
          count: 1,
        });
      }
      return;
    }

    result.push({
      key: `${issue.code}-${issue.path}-${idx}`,
      location: formatIssueLocationVi(issue.path, draft),
      message: formatIssueMessageVi(issue),
      firstIssue: issue,
      count: 1,
    });
  });

  roleGroupMap.forEach((group) => {
    const quoted = group.permLabels.map((l) => `"${l}"`).join(", ");
    result[group.index] = {
      key: `role:${group.index}:${group.code}`,
      location: group.roleName,
      message: `Quyền ${quoted} thuộc chức năng chưa bật.`,
      firstIssue: group.firstIssue,
      count: group.permLabels.length,
    };
  });

  return result;
}

/**
 * Làm sạch định nghĩa bản nháp v2.5 trước khi gửi lên backend
 * để tuân thủ tuyệt đối `additionalProperties: false` trong `app-v2.schema.ts`.
 */
export function sanitizeDraftDefinitionV25(
  draft: AppDraftDefinitionV25,
): AppDraftDefinitionV25 {
  const features = (draft.features || []).map((f) => ({
    id: f.id,
    version: Number.isInteger(f.version) && f.version >= 1 ? f.version : 1,
  }));

  const roles: AppDraftRole[] = (draft.roles || []).map((r) => ({
    id: r.id.trim().toLowerCase(),
    permissions: Array.from(new Set((r.permissions || []).filter(Boolean))),
  }));

  const pages: AppDraftPage[] = (draft.pages || []).map((p, pageIdx) => {
    const cleanPage: AppDraftPage = {
      id: p.id.trim().toLowerCase(),
      label: p.label.trim(),
      path: p.path.trim().toLowerCase(),
      layout: p.layout === "two_columns" || p.layout === "hpdi_overview" ? p.layout : "single",
      menuOrder: Number.isInteger(p.menuOrder) && (p.menuOrder as number) >= 0 ? p.menuOrder : pageIdx,
      hidden: Boolean(p.hidden),
      components: (p.components || []).map((c, compIdx) => {
        const cleanComp: AppDraftComponent = {
          id: c.id.trim().toLowerCase(),
          type: c.type,
          componentVersion:
            Number.isInteger(c.componentVersion) && (c.componentVersion as number) >= 1
              ? c.componentVersion
              : 1,
          featureId: c.featureId,
          resource: c.resource,
          zone: ["side", "H", "P", "D", "I"].includes(c.zone) ? c.zone : "main",
          order: Number.isInteger(c.order) && (c.order as number) >= 0 ? c.order : compIdx,
          hidden: Boolean(c.hidden),
        };
        if (c.action && c.action.trim()) {
          cleanComp.action = c.action.trim();
        }
        if (c.label && c.label.trim()) {
          cleanComp.label = c.label.trim();
        }
        const visibleRoles = Array.from(new Set((c.visibleToRoles || []).filter(Boolean)));
        if (visibleRoles.length > 0) {
          cleanComp.visibleToRoles = visibleRoles;
        }
        if (c.visibilityMode === "all" || c.visibilityMode === "custom") {
          cleanComp.visibilityMode = c.visibilityMode;
        }
        return cleanComp;
      }),
    };
    const visiblePageRoles = Array.from(new Set((p.visibleToRoles || []).filter(Boolean)));
    if (visiblePageRoles.length > 0) {
      cleanPage.visibleToRoles = visiblePageRoles;
    }
    if (p.visibilityMode === "all" || p.visibilityMode === "custom") {
      cleanPage.visibilityMode = p.visibilityMode;
    }
    return cleanPage;
  });

  const result: AppDraftDefinitionV25 = {
    schemaVersion: "2.5",
    ...(draft.startingPoint ? { startingPoint: draft.startingPoint } : {}),
    tenantId: draft.tenantId,
    appId: draft.appId,
    version: Number.isInteger(draft.version) && draft.version >= 1 ? draft.version : 1,
    name: draft.name.trim(),
    features,
    roles,
    pages,
  };

  if (Array.isArray(draft.workflows) && draft.workflows.length > 0) {
    result.workflows = draft.workflows.map((w): AppDraftWorkflow => ({
      id: w.id,
      featureId: w.featureId,
      trigger: w.trigger,
    }));
  }

  return result;
}
