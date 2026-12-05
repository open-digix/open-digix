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
  CatalogFeature,
  ValidateDraftIssue,
} from "./types";
import type { ComponentConfig, PageConfig, PublishedAppV25 } from "../app-runtime/types";
import {
  formatActionLabel,
  formatResourceLabel,
  getFeatureLabel,
} from "./feature-labels";
import {
  formatPermissionLabelVi,
  type BuilderTabId,
} from "./issue-messages";
import { getRoleLabel } from "../tenant/types";

export type DiffChangeKind = "added" | "removed" | "modified";

export interface DiffEntry {
  kind: DiffChangeKind;
  label: string;
  detail?: string;
}

export interface DiffGroup {
  id: "features" | "pages" | "components" | "roles";
  title: string;
  entries: DiffEntry[];
}

export interface DraftDiffSummary {
  isFirstPublish: boolean;
  baseVersion?: number;
  totalChanges: number;
  groups: DiffGroup[];
}

export interface PublishChecklistItem {
  id: string;
  label: string;
  passed: boolean;
  reason?: string;
  jumpTab?: BuilderTabId;
  /** JSON Pointer tới đúng chỗ cần sửa, để Builder cuộn tới và viền đỏ (vd. `/pages/1/components`). */
  jumpPath?: string;
}

export interface PublishChecklistSummary {
  ready: boolean;
  items: PublishChecklistItem[];
  blockingReasons: string[];
}

const COMPONENT_TYPE_LABELS: Record<string, string> = {
  table: "Bảng dữ liệu",
  form: "Biểu mẫu",
  detail: "Chi tiết",
  metric: "Chỉ số",
  action: "Nút thao tác",
};

function formatComponentType(type: string): string {
  return COMPONENT_TYPE_LABELS[type] ?? type;
}

function formatComponentBinding(comp: AppDraftComponent | ComponentConfig): string {
  const feat = getFeatureLabel(comp.featureId);
  const res = formatResourceLabel(comp.resource);
  const act = comp.action ? formatActionLabel(comp.action) : "xem";
  return `${formatComponentType(comp.type)} · ${feat} / ${res} (${act})`;
}

function formatLayout(layout: string): string {
  return layout === "two_columns" ? "2 cột" : "1 cột";
}

function formatZone(zone: string): string {
  return zone === "side" ? "Cột phụ" : "Vùng chính";
}

function sameStringArray(a?: string[], b?: string[]): boolean {
  const left = [...(a ?? [])].sort();
  const right = [...(b ?? [])].sort();
  if (left.length !== right.length) return false;
  return left.every((val, idx) => val === right[idx]);
}

function describePageChanges(prev: PageConfig, next: AppDraftPage): string[] {
  const changes: string[] = [];
  if (prev.label !== next.label) {
    changes.push(`Tên trang: "${prev.label}" → "${next.label}"`);
  }
  if (prev.path !== next.path) {
    changes.push(`Đường dẫn: /${prev.path} → /${next.path}`);
  }
  if (prev.layout !== next.layout) {
    changes.push(`Bố cục: ${formatLayout(prev.layout)} → ${formatLayout(next.layout)}`);
  }
  if ((prev.menuOrder ?? 0) !== (next.menuOrder ?? 0)) {
    changes.push(`Thứ tự menu: ${prev.menuOrder ?? 0} → ${next.menuOrder ?? 0}`);
  }
  if (Boolean(prev.hidden) !== Boolean(next.hidden)) {
    changes.push(next.hidden ? "Ẩn trang khỏi menu" : "Hiện lại trang trên menu");
  }
  if (!sameStringArray(prev.visibleToRoles, next.visibleToRoles)) {
    const nextLabel =
      next.visibleToRoles && next.visibleToRoles.length > 0
        ? next.visibleToRoles.map((r) => getRoleLabel(r)).join(", ")
        : "Tất cả vai trò";
    changes.push(`Phạm vi hiển thị: ${nextLabel}`);
  }
  return changes;
}

function describeComponentChanges(
  prev: ComponentConfig,
  next: AppDraftComponent,
): string[] {
  const changes: string[] = [];
  if ((prev.label ?? "") !== (next.label ?? "")) {
    changes.push(`Tiêu đề: "${prev.label || prev.id}" → "${next.label || next.id}"`);
  }
  if (
    prev.type !== next.type ||
    prev.featureId !== next.featureId ||
    prev.resource !== next.resource ||
    (prev.action ?? "read") !== (next.action ?? "read")
  ) {
    changes.push(
      `Gắn dữ liệu: ${formatComponentBinding(prev)} → ${formatComponentBinding(next)}`,
    );
  }
  if (prev.zone !== next.zone) {
    changes.push(`Vị trí cột: ${formatZone(prev.zone)} → ${formatZone(next.zone)}`);
  }
  if ((prev.order ?? 0) !== (next.order ?? 0)) {
    changes.push(`Thứ tự: ${prev.order ?? 0} → ${next.order ?? 0}`);
  }
  if (Boolean(prev.hidden) !== Boolean(next.hidden)) {
    changes.push(next.hidden ? "Ẩn thành phần" : "Hiện lại thành phần");
  }
  if (!sameStringArray(prev.visibleToRoles, next.visibleToRoles)) {
    const nextLabel =
      next.visibleToRoles && next.visibleToRoles.length > 0
        ? next.visibleToRoles.map((r) => getRoleLabel(r)).join(", ")
        : "Theo trang";
    changes.push(`Vai trò xem: ${nextLabel}`);
  }
  return changes;
}

/**
 * So sánh bản nháp hiện tại với phiên bản đã xuất bản gần nhất (nếu có)
 * và trả về danh sách thay đổi gom nhóm bằng tiếng Việt rõ ràng.
 */
export function computeDraftDiffV25(
  draft: AppDraftDefinitionV25,
  published: PublishedAppV25 | null,
  catalogFeatures?: CatalogFeature[],
): DraftDiffSummary {
  if (!published) {
    return {
      isFirstPublish: true,
      totalChanges: 0,
      groups: [],
    };
  }

  const featureEntries: DiffEntry[] = [];
  const pageEntries: DiffEntry[] = [];
  const componentEntries: DiffEntry[] = [];
  const roleEntries: DiffEntry[] = [];

  // 1. Chức năng (features)
  const prevFeatures = new Map((published.features ?? []).map((f) => [f.id, f]));
  const nextFeatures = new Map((draft.features ?? []).map((f) => [f.id, f]));

  for (const [id] of nextFeatures) {
    if (!prevFeatures.has(id)) {
      featureEntries.push({
        kind: "added",
        label: `Bật chức năng "${getFeatureLabel(id)}"`,
      });
    }
  }
  for (const [id] of prevFeatures) {
    if (!nextFeatures.has(id)) {
      featureEntries.push({
        kind: "removed",
        label: `Tắt chức năng "${getFeatureLabel(id)}"`,
      });
    }
  }

  // 2. Trang (pages) & 3. Thành phần (components)
  const prevPages = new Map((published.pages ?? []).map((p) => [p.id, p]));
  const nextPages = new Map((draft.pages ?? []).map((p) => [p.id, p]));

  for (const [pageId, nextPage] of nextPages) {
    const prevPage = prevPages.get(pageId);
    if (!prevPage) {
      pageEntries.push({
        kind: "added",
        label: `Thêm trang "${nextPage.label || nextPage.id}"`,
        detail: `Đường dẫn /${nextPage.path} · ${formatLayout(nextPage.layout)} · ${nextPage.components.length} thành phần`,
      });
      for (const comp of nextPage.components) {
        componentEntries.push({
          kind: "added",
          label: `Thêm "${comp.label || comp.id}" vào trang "${nextPage.label || nextPage.id}"`,
          detail: formatComponentBinding(comp),
        });
      }
      continue;
    }

    const pageChanges = describePageChanges(prevPage, nextPage);
    if (pageChanges.length > 0) {
      pageEntries.push({
        kind: "modified",
        label: `Cập nhật trang "${nextPage.label || nextPage.id}"`,
        detail: pageChanges.join(" · "),
      });
    }

    // Diff components within this page
    const prevComps = new Map((prevPage.components ?? []).map((c) => [c.id, c]));
    const nextComps = new Map((nextPage.components ?? []).map((c) => [c.id, c]));

    for (const [compId, nextComp] of nextComps) {
      const prevComp = prevComps.get(compId);
      if (!prevComp) {
        componentEntries.push({
          kind: "added",
          label: `Thêm "${nextComp.label || nextComp.id}" vào trang "${nextPage.label || nextPage.id}"`,
          detail: formatComponentBinding(nextComp),
        });
      } else {
        const compChanges = describeComponentChanges(prevComp, nextComp);
        if (compChanges.length > 0) {
          componentEntries.push({
            kind: "modified",
            label: `Sửa "${nextComp.label || nextComp.id}" trong trang "${nextPage.label || nextPage.id}"`,
            detail: compChanges.join(" · "),
          });
        }
      }
    }

    for (const [compId, prevComp] of prevComps) {
      if (!nextComps.has(compId)) {
        componentEntries.push({
          kind: "removed",
          label: `Xóa "${prevComp.label || prevComp.id}" khỏi trang "${nextPage.label || nextPage.id}"`,
          detail: formatComponentBinding(prevComp),
        });
      }
    }
  }

  for (const [pageId, prevPage] of prevPages) {
    if (!nextPages.has(pageId)) {
      pageEntries.push({
        kind: "removed",
        label: `Xóa trang "${prevPage.label || prevPage.id}"`,
        detail: `Đường dẫn /${prevPage.path}`,
      });
    }
  }

  // 4. Vai trò & quyền (roles) — chỉ so sánh khi phiên bản đã xuất bản có danh sách vai trò
  if (Array.isArray(published.roles)) {
    const prevRoles = new Map(published.roles.map((r) => [r.id, r]));
    const nextRoles = new Map((draft.roles ?? []).map((r) => [r.id, r]));

    for (const [roleId, nextRole] of nextRoles) {
      const prevRole = prevRoles.get(roleId);
      if (!prevRole) {
        roleEntries.push({
          kind: "added",
          label: `Thêm vai trò "${getRoleLabel(roleId)}"`,
          detail:
            nextRole.permissions.length > 0
              ? `Gồm ${nextRole.permissions.length} quyền`
              : "Chưa gán quyền",
        });
        continue;
      }

      const prevPerms = new Set(prevRole.permissions ?? []);
      const nextPerms = new Set(nextRole.permissions ?? []);
      const addedPerms = [...nextPerms].filter((p) => !prevPerms.has(p));
      const removedPerms = [...prevPerms].filter((p) => !nextPerms.has(p));

      for (const perm of addedPerms) {
        roleEntries.push({
          kind: "added",
          label: `Cấp quyền "${formatPermissionLabelVi(perm, catalogFeatures)}" cho vai trò "${getRoleLabel(roleId)}"`,
        });
      }
      for (const perm of removedPerms) {
        roleEntries.push({
          kind: "removed",
          label: `Gỡ quyền "${formatPermissionLabelVi(perm, catalogFeatures)}" khỏi vai trò "${getRoleLabel(roleId)}"`,
        });
      }
    }

    for (const [roleId] of prevRoles) {
      if (!nextRoles.has(roleId)) {
        roleEntries.push({
          kind: "removed",
          label: `Xóa vai trò "${getRoleLabel(roleId)}"`,
        });
      }
    }
  }

  const allGroups: DiffGroup[] = [
    { id: "features", title: "Chức năng", entries: featureEntries },
    { id: "pages", title: "Trang & menu", entries: pageEntries },
    { id: "components", title: "Thành phần trên trang", entries: componentEntries },
    { id: "roles", title: "Vai trò & quyền", entries: roleEntries },
  ];

  const nonEmptyGroups = allGroups.filter((g) => g.entries.length > 0);
  const totalChanges = nonEmptyGroups.reduce((acc, g) => acc + g.entries.length, 0);

  return {
    isFirstPublish: false,
    baseVersion: published.version,
    totalChanges,
    groups: nonEmptyGroups,
  };
}

/**
 * Đánh giá danh sách điều kiện bắt buộc trước khi xuất bản theo APP_PUBLISHED_V2_SCHEMA.
 */
export function evaluatePublishChecklist(params: {
  draft: AppDraftDefinitionV25;
  isDirty: boolean;
  issues: ValidateDraftIssue[];
  validationValid: boolean | null;
}): PublishChecklistSummary {
  const { draft, isDirty, issues } = params;
  const hasFeatures = (draft.features?.length ?? 0) > 0;
  const hasRoles = (draft.roles?.length ?? 0) > 0;
  const hasPages = (draft.pages?.length ?? 0) > 0;
  const emptyPages = (draft.pages ?? []).filter(
    (p) => !p.components || p.components.length === 0,
  );
  const allPagesHaveComponents = hasPages && emptyPages.length === 0;
  const noValidationIssues = issues.length === 0;
  const isSaved = !isDirty;

  const items: PublishChecklistItem[] = [
    {
      id: "features",
      label: "Ít nhất 1 chức năng được bật",
      passed: hasFeatures,
      reason: hasFeatures ? undefined : "Chưa bật chức năng nào.",
      jumpTab: "features",
      jumpPath: "/features",
    },
    {
      id: "roles",
      label: "Ít nhất 1 vai trò được khai báo",
      passed: hasRoles,
      reason: hasRoles ? undefined : "Chưa khai báo vai trò nào.",
      jumpTab: "roles",
      jumpPath: "/roles",
    },
    {
      id: "pages",
      label: "Ít nhất 1 trang và mỗi trang có tối thiểu 1 thành phần",
      passed: allPagesHaveComponents,
      reason: !hasPages
        ? "Chưa tạo trang nào cho ứng dụng."
        : emptyPages.length > 0
          ? `Trang "${emptyPages[0].label || emptyPages[0].id}" chưa có thành phần nào.`
          : undefined,
      jumpTab: "pages",
      jumpPath: !hasPages
        ? "/pages"
        : emptyPages.length > 0
          ? `/pages/${(draft.pages ?? []).indexOf(emptyPages[0])}/components`
          : undefined,
    },
    {
      id: "validation",
      label: "Không còn lỗi kiểm tra cấu hình",
      passed: noValidationIssues,
      reason: noValidationIssues
        ? undefined
        : `Đang có ${issues.length} lỗi cấu hình cần sửa trước khi xuất bản.`,
    },
    {
      id: "saved",
      label: "Bản nháp đã được lưu mới nhất",
      passed: isSaved,
      reason: isSaved
        ? undefined
        : "Bản nháp có thay đổi chưa lưu. Vui lòng bấm Lưu trước khi xuất bản.",
    },
  ];

  const blockingReasons = items
    .filter((item) => !item.passed && item.reason)
    .map((item) => item.reason as string);

  return {
    ready: blockingReasons.length === 0,
    items,
    blockingReasons,
  };
}
