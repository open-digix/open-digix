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

"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  applyAutoRolesToComponent,
  rolesForComponent,
} from "../../lib/app-config/default-layout";
import { formatPermissionLabelVi } from "../../lib/app-config/issue-messages";
import RoleVisibilityPicker from "./RoleVisibilityPicker";
import { getRoleLabel } from "../../lib/tenant/types";
import type {
  AppDraftComponent,
  AppDraftFeature,
  AppDraftPage,
  AppDraftRole,
  CatalogFeature,
} from "../../lib/app-config/types";
import { APP_KEY_REGEX } from "../../lib/app-config/types";
import {
  formatActionLabel,
  formatResourceLabel,
  getFeatureLabel,
} from "../../lib/app-config/feature-labels";
import ConfirmDialog from "../common/ConfirmDialog";
import { getPageIcon, PAGE_ICONS } from "../../lib/app-runtime/page-icon";
import PageIcon from "../common/PageIcon";

export interface PagesTabProps {
  pages: AppDraftPage[];
  enabledFeatures: AppDraftFeature[];
  catalogFeatures: CatalogFeature[];
  roles: AppDraftRole[];
  canEdit: boolean;
  onChangePages: (next: AppDraftPage[]) => void;
  highlightedPageIndex?: number;
  highlightedComponentIndex?: number;
  highlightedField?: string;
}

const COMPONENT_TYPE_LABELS: Record<AppDraftComponent["type"], string> = {
  form: "Biểu mẫu",
  table: "Bảng dữ liệu",
  detail: "Chi tiết bản ghi",
  metric: "Chỉ số thống kê",
  action: "Nút thao tác",
  my_tasks: "Việc của tôi (H)",
  process_guard: "Quy trình & Rào chắn (P)",
  context_assistant: "Trợ lý ngữ cảnh (I)",
};

const READ_ONLY_TYPES = new Set<AppDraftComponent["type"]>([
  "table",
  "detail",
  "metric",
  "my_tasks",
  "process_guard",
  "context_assistant",
]);

export function slugifyVietnamesePath(input: string): string {
  const slug = input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^[^a-z]+/, "")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
  if (slug.length >= 2) return slug;
  if (slug.length === 1) return `${slug}_1`;
  return "trang_moi";
}

function generateUniqueId(prefix: string, existingIds: string[]): string {
  let counter = existingIds.length + 1;
  let candidate = `${prefix}_${counter}`;
  while (existingIds.includes(candidate)) {
    counter += 1;
    candidate = `${prefix}_${counter}`;
  }
  return candidate;
}

function reindexPages(pages: AppDraftPage[]): AppDraftPage[] {
  return pages.map((p, idx) => ({
    ...p,
    menuOrder: idx,
  }));
}

function reindexComponents(components: AppDraftComponent[]): AppDraftComponent[] {
  const mainOrder = { count: 0 };
  const sideOrder = { count: 0 };
  return components.map((c) => {
    if (c.zone === "side") {
      const order = sideOrder.count;
      sideOrder.count += 1;
      return { ...c, order };
    }
    const order = mainOrder.count;
    mainOrder.count += 1;
    return { ...c, order };
  });
}

export default function PagesTab({
  pages,
  enabledFeatures,
  catalogFeatures,
  roles,
  canEdit,
  onChangePages,
  highlightedPageIndex,
  highlightedComponentIndex,
  highlightedField,
}: PagesTabProps) {
  const [selectedPageIdx, setSelectedPageIdx] = useState<number>(0);
  const [expandedCompIdx, setExpandedCompIdx] = useState<number | null>(0);
  const [pendingDeletePageIdx, setPendingDeletePageIdx] = useState<number | null>(null);
  const [customPathEdited, setCustomPathEdited] = useState<Record<string, boolean>>({});
  const editorRef = useRef<HTMLDivElement | null>(null);

  const safePageIdx = pages.length === 0 ? -1 : Math.min(selectedPageIdx, pages.length - 1);
  const activePage = safePageIdx >= 0 ? pages[safePageIdx] : null;

  const enabledCatalogFeatures = catalogFeatures.filter((cf) =>
    enabledFeatures.some((ef) => ef.id === cf.id),
  );

  // Tự động nhảy tới trang / thành phần / trường lỗi khi người dùng bấm lỗi
  useEffect(() => {
    if (
      highlightedPageIndex === undefined ||
      highlightedPageIndex < 0 ||
      highlightedPageIndex >= pages.length
    ) {
      return;
    }
    const timer = setTimeout(() => {
      setSelectedPageIdx(highlightedPageIndex);
      if (highlightedComponentIndex !== undefined) {
        setExpandedCompIdx(highlightedComponentIndex);
      }
      setTimeout(() => {
        const selector =
          highlightedComponentIndex !== undefined && highlightedField
            ? `[data-issue-field="page-${highlightedPageIndex}-comp-${highlightedComponentIndex}-${highlightedField}"]`
            : highlightedField
              ? `[data-issue-field="page-${highlightedPageIndex}-${highlightedField}"]`
              : `[data-issue-field="page-${highlightedPageIndex}-label"]`;
        const el = editorRef.current?.querySelector(selector) as HTMLElement | null;
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          el.focus();
        }
      }, 40);
    }, 0);
    return () => clearTimeout(timer);
  }, [highlightedPageIndex, highlightedComponentIndex, highlightedField, pages.length]);

  const updatePageAt = (idx: number, updater: (p: AppDraftPage) => AppDraftPage) => {
    const next = pages.map((p, i) => (i === idx ? updater(p) : p));
    onChangePages(reindexPages(next));
  };

  const handleAddPage = () => {
    if (!canEdit) return;
    const existingIds = pages.map((p) => p.id);
    const existingPaths = pages.map((p) => p.path);
    const id = generateUniqueId("trang", existingIds);
    const label = `Trang ${pages.length + 1}`;
    let path = slugifyVietnamesePath(label);
    if (existingPaths.includes(path)) {
      path = generateUniqueId(path, existingPaths);
    }

    const newPage: AppDraftPage = {
      id,
      label,
      path,
      layout: "single",
      menuOrder: pages.length,
      hidden: false,
      components: [],
    };
    const next = reindexPages([...pages, newPage]);
    onChangePages(next);
    setSelectedPageIdx(next.length - 1);
    setExpandedCompIdx(null);
  };

  const handleMovePage = (idx: number, direction: -1 | 1) => {
    if (!canEdit) return;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= pages.length) return;
    const copy = [...pages];
    const temp = copy[idx];
    copy[idx] = copy[targetIdx];
    copy[targetIdx] = temp;
    onChangePages(reindexPages(copy));
    if (safePageIdx === idx) {
      setSelectedPageIdx(targetIdx);
    } else if (safePageIdx === targetIdx) {
      setSelectedPageIdx(idx);
    }
  };

  const confirmDeletePage = () => {
    if (pendingDeletePageIdx === null) return;
    const next = reindexPages(pages.filter((_, i) => i !== pendingDeletePageIdx));
    onChangePages(next);
    setPendingDeletePageIdx(null);
    if (safePageIdx >= next.length) {
      setSelectedPageIdx(Math.max(0, next.length - 1));
    }
  };

  const handlePageLabelChange = (newLabel: string) => {
    if (!canEdit || safePageIdx < 0 || !activePage) return;
    const isCustomPath = customPathEdited[activePage.id];
    updatePageAt(safePageIdx, (p) => {
      let nextPath = p.path;
      if (!isCustomPath && newLabel.trim()) {
        const suggested = slugifyVietnamesePath(newLabel);
        const otherPaths = pages.filter((_, idx) => idx !== safePageIdx).map((op) => op.path);
        nextPath = otherPaths.includes(suggested)
          ? generateUniqueId(suggested, otherPaths)
          : suggested;
      }
      return { ...p, label: newLabel, path: nextPath };
    });
  };

  const handlePagePathChange = (rawPath: string) => {
    if (!canEdit || safePageIdx < 0 || !activePage) return;
    setCustomPathEdited((prev) => ({ ...prev, [activePage.id]: true }));
    const cleaned = rawPath.toLowerCase().replace(/[^a-z0-9_-]/g, "");
    updatePageAt(safePageIdx, (p) => ({ ...p, path: cleaned }));
  };

  const handleLayoutChange = (layout: "single" | "two_columns") => {
    if (!canEdit || safePageIdx < 0) return;
    updatePageAt(safePageIdx, (p) => {
      const comps =
        layout === "single"
          ? reindexComponents(p.components.map((c) => ({ ...c, zone: "main" })))
          : p.components;
      return { ...p, layout, components: comps };
    });
  };

  // Component operations
  const handleAddComponent = () => {
    if (!canEdit || safePageIdx < 0 || !activePage) return;
    const defaultFeat = enabledCatalogFeatures[0];
    if (!defaultFeat) return;

    const defaultType = defaultFeat.components.includes("table")
      ? "table"
      : defaultFeat.components[0] || "table";
    const defaultResource = defaultFeat.resources[0] || "";
    const actionsForResource = defaultFeat.actions.filter((a) => a.resource === defaultResource);
    const defaultAction = READ_ONLY_TYPES.has(defaultType)
      ? undefined
      : actionsForResource.find((a) => a.action !== "read")?.action ||
        actionsForResource[0]?.action;

    const existingCompIds = activePage.components.map((c) => c.id);
    const newComp: AppDraftComponent = {
      id: generateUniqueId("tp", existingCompIds),
      type: defaultType,
      componentVersion: 1,
      featureId: defaultFeat.id,
      resource: defaultResource,
      ...(defaultAction ? { action: defaultAction } : {}),
      zone: "main",
      order: activePage.components.length,
      hidden: false,
    };

    updatePageAt(safePageIdx, (p) =>
      applyAutoRolesToComponent(
        { ...p, components: reindexComponents([...p.components, newComp]) },
        p.components.length,
        roles,
        catalogFeatures,
      ),
    );
    setExpandedCompIdx(activePage.components.length);
  };

  const updateComponentAt = (
    compIdx: number,
    updater: (c: AppDraftComponent) => AppDraftComponent,
    autoRoles = false,
  ) => {
    if (!canEdit || safePageIdx < 0) return;
    updatePageAt(safePageIdx, (p) => {
      const next = {
        ...p,
        components: reindexComponents(
          p.components.map((c, idx) => (idx === compIdx ? updater(c) : c)),
        ),
      };
      // #188: đổi chức năng / loại / tài nguyên / thao tác thì tick lại vai trò có quyền
      return autoRoles
        ? applyAutoRolesToComponent(next, compIdx, roles, catalogFeatures)
        : next;
    });
  };

  const handleMoveComponent = (compIdx: number, direction: -1 | 1) => {
    if (!canEdit || safePageIdx < 0 || !activePage) return;
    const targetIdx = compIdx + direction;
    if (targetIdx < 0 || targetIdx >= activePage.components.length) return;
    updatePageAt(safePageIdx, (p) => {
      const copy = [...p.components];
      const tmp = copy[compIdx];
      copy[compIdx] = copy[targetIdx];
      copy[targetIdx] = tmp;
      return { ...p, components: reindexComponents(copy) };
    });
    setExpandedCompIdx(targetIdx);
  };

  const handleDeleteComponent = (compIdx: number) => {
    if (!canEdit || safePageIdx < 0) return;
    updatePageAt(safePageIdx, (p) => ({
      ...p,
      components: reindexComponents(p.components.filter((_, idx) => idx !== compIdx)),
    }));
    setExpandedCompIdx(null);
  };

  const handleComponentFeatureChange = (compIdx: number, newFeatureId: string) => {
    const feat = catalogFeatures.find((f) => f.id === newFeatureId);
    updateComponentAt(compIdx, (c) => {
      if (!feat) return { ...c, featureId: newFeatureId };
      const nextType = feat.components.includes(c.type)
        ? c.type
        : feat.components[0] || "table";
      const nextResource = feat.resources.includes(c.resource)
        ? c.resource
        : feat.resources[0] || "";
      const actionsForRes = feat.actions.filter((a) => a.resource === nextResource);
      const nextAction = READ_ONLY_TYPES.has(nextType)
        ? undefined
        : actionsForRes.find((a) => a.action !== "read")?.action ||
          actionsForRes[0]?.action;
      return {
        ...c,
        featureId: newFeatureId,
        type: nextType,
        resource: nextResource,
        action: nextAction,
      };
    }, true);
  };

  const handleComponentTypeChange = (
    compIdx: number,
    newType: AppDraftComponent["type"],
    feat: CatalogFeature | undefined,
  ) => {
    updateComponentAt(compIdx, (c) => {
      if (READ_ONLY_TYPES.has(newType)) {
        return { ...c, type: newType, action: undefined };
      }
      const actionsForRes = (feat?.actions || []).filter((a) => a.resource === c.resource);
      const writeActions = actionsForRes.filter((a) => a.action !== "read");
      const nextAction =
        c.action && actionsForRes.some((a) => a.action === c.action)
          ? c.action
          : writeActions[0]?.action || actionsForRes[0]?.action;
      return { ...c, type: newType, action: nextAction };
    }, true);
  };

  const handleComponentResourceChange = (
    compIdx: number,
    newResource: string,
    feat: CatalogFeature | undefined,
  ) => {
    updateComponentAt(compIdx, (c) => {
      if (READ_ONLY_TYPES.has(c.type)) {
        return { ...c, resource: newResource, action: undefined };
      }
      const actionsForRes = (feat?.actions || []).filter((a) => a.resource === newResource);
      const writeActions = actionsForRes.filter((a) => a.action !== "read");
      const nextAction = writeActions[0]?.action || actionsForRes[0]?.action;
      return { ...c, resource: newResource, action: nextAction };
    }, true);
  };

  // Vai trò thấy được một thành phần = có quyền của thành phần ∩ được thấy trang ∩ được chọn
  const componentVisibility = (comp: AppDraftComponent) => {
    const feat = catalogFeatures.find((f) => f.id === comp.featureId);
    const permRoles = rolesForComponent(roles, feat, comp);
    const pageRoles = activePage?.visibleToRoles ?? roles.map((r) => r.id);
    const autoRoles = permRoles.filter((r) => pageRoles.includes(r));
    const readOnly = READ_ONLY_TYPES.has(comp.type);
    const binding = feat?.actions.find(
      (a) => a.resource === comp.resource && a.action === (readOnly ? "read" : comp.action),
    );
    const permLabel = binding
      ? formatPermissionLabelVi(binding.permission, catalogFeatures)
      : "của thành phần";
    const isAll =
      comp.visibilityMode === "all" ||
      (comp.visibilityMode !== "custom" &&
        (!comp.visibleToRoles ||
          (comp.visibleToRoles.length === autoRoles.length &&
            autoRoles.every((r) => comp.visibleToRoles!.includes(r)))));
    return {
      isAll,
      allLabel: `Mọi vai trò có quyền "${permLabel}"`,
      // Trang đã giới hạn vai trò thì phải ghi rõ danh sách, nếu không backend báo vai trò thiếu quyền
      allValue: activePage?.visibleToRoles ? autoRoles : undefined,
      effective: (comp.visibleToRoles ?? autoRoles).filter((r) => autoRoles.includes(r)),
      // Nói rõ vì sao không ai thấy: thiếu quyền ở thẻ Vai trò, hay bị ẩn ở cấp trang
      emptyReason:
        permRoles.length === 0
          ? `Chưa vai trò nào có quyền "${permLabel}". Vào thẻ Vai trò, tick quyền này cho ít nhất 1 vai trò.`
          : autoRoles.length === 0
            ? `${permRoles.map((r) => getRoleLabel(r)).join(", ")} có quyền nhưng trang đang ẩn với họ. Thêm họ ở mục "Ai được thấy trang này trên menu?".`
            : "Chưa chọn vai trò nào.",
      disabledReason: (roleId: string) =>
        !permRoles.includes(roleId)
          ? `Vai trò này chưa có quyền "${permLabel}". Cấp quyền ở thẻ Vai trò.`
          : !pageRoles.includes(roleId)
            ? "Trang này đang ẩn với vai trò này."
            : undefined,
    };
  };

  const isFieldError = (pageIdx: number, field: string, compIdx?: number): boolean => {
    if (highlightedPageIndex !== pageIdx) return false;
    if (compIdx !== undefined) {
      return highlightedComponentIndex === compIdx && highlightedField === field;
    }
    return highlightedComponentIndex === undefined && highlightedField === field;
  };

  const pendingDeletePage =
    pendingDeletePageIdx !== null ? pages[pendingDeletePageIdx] : null;

  return (
    <div className="designer-tab-panel" data-testid="designer-pages-tab" ref={editorRef}>
      <div className="designer-split-grid">
        {/* Cột trái: Danh sách trang & thứ tự menu */}
        <div className="panel" style={{ padding: 18 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              marginBottom: 12,
            }}
          >
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
              Trang &amp; menu ({pages.length})
            </h2>
            {canEdit && (
              <button
                type="button"
                className="button primary"
                style={{ padding: "5px 10px", fontSize: 12, height: "auto" }}
                onClick={handleAddPage}
                data-testid="btn-add-page"
                data-issue-field="pages-add"
              >
                + Thêm trang
              </button>
            )}
          </div>

          {pages.length === 0 ? (
            <div
              style={{
                padding: 20,
                textAlign: "center",
                border: "1px dashed var(--ws-border)",
                borderRadius: 8,
                color: "var(--ws-muted)",
                fontSize: 13,
              }}
            >
              Chưa có trang nào. Bấm &quot;+ Thêm trang&quot; để bắt đầu dựng menu ứng dụng.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {pages.map((page, idx) => {
                const isSelected = idx === safePageIdx;
                const isPageHighlighted = highlightedPageIndex === idx;
                return (
                  <div
                    key={page.id}
                    style={{
                      padding: "10px 12px",
                      borderRadius: 8,
                      border: isPageHighlighted
                        ? "2px solid var(--ws-danger)"
                        : isSelected
                          ? "1px solid var(--ws-accent)"
                          : "1px solid var(--ws-border)",
                      background: isSelected
                        ? "var(--ws-bg-soft)"
                        : "var(--ws-bg-surface)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPageIdx(idx);
                          setExpandedCompIdx(0);
                        }}
                        style={{
                          flex: 1,
                          textAlign: "left",
                          background: "none",
                          border: "none",
                          cursor: "pointer",
                          padding: 0,
                          color: "var(--ws-text)",
                        }}
                        data-testid={`page-list-item-${idx}`}
                      >
                        <div style={{ fontWeight: 700, fontSize: 13 }}>
                          {idx + 1}. {page.label || "(Chưa đặt tên)"}
                          {page.hidden && (
                            <span
                              className="badge"
                              style={{ marginLeft: 6, fontSize: 10 }}
                            >
                              Đã ẩn
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--ws-muted)", marginTop: 2 }}>
                          /{page.path} · {page.components.length} thành phần ·{" "}
                          {page.layout === "two_columns" ? "2 cột" : "1 cột"}
                        </div>
                      </button>

                      {canEdit && (
                        <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="button secondary"
                            style={{ padding: "2px 6px", fontSize: 11, height: "auto" }}
                            disabled={idx === 0}
                            onClick={() => handleMovePage(idx, -1)}
                            aria-label={`Đưa trang ${page.label} lên trên`}
                            title="Lên trên"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="button secondary"
                            style={{ padding: "2px 6px", fontSize: 11, height: "auto" }}
                            disabled={idx === pages.length - 1}
                            onClick={() => handleMovePage(idx, 1)}
                            aria-label={`Đưa trang ${page.label} xuống dưới`}
                            title="Xuống dưới"
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            className="button secondary"
                            style={{
                              padding: "2px 6px",
                              fontSize: 11,
                              height: "auto",
                              color: "var(--ws-danger)",
                            }}
                            onClick={() => setPendingDeletePageIdx(idx)}
                            aria-label={`Xóa trang ${page.label}`}
                            data-testid={`btn-delete-page-${idx}`}
                          >
                            Xóa
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Cột phải: Cấu hình chi tiết trang & danh sách thành phần */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {!activePage ? (
            <div
              className="panel"
              style={{ padding: 36, textAlign: "center", color: "var(--ws-muted)", fontSize: 13 }}
            >
              Chọn một trang bên trái hoặc thêm trang mới để cấu hình bố cục và thành phần.
            </div>
          ) : (
            <>
              {/* Cài đặt trang */}
              <div className="panel" style={{ padding: 18 }}>
                <h3 style={{ margin: "0 0 14px", fontSize: 15, fontWeight: 700 }}>
                  Cấu hình trang: {activePage.label || "(Chưa đặt tên)"}
                </h3>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                    gap: 14,
                    marginBottom: 14,
                  }}
                >
                  <div>
                    <label
                      htmlFor="page-label-input"
                      style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 4 }}
                    >
                      Tên trang trên menu *
                    </label>
                    <input
                      id="page-label-input"
                      type="text"
                      className="input"
                      disabled={!canEdit}
                      value={activePage.label}
                      onChange={(e) => handlePageLabelChange(e.target.value)}
                      placeholder="Ví dụ: Yêu cầu mua hàng"
                      data-issue-field={`page-${safePageIdx}-label`}
                      style={{
                        width: "100%",
                        borderColor: isFieldError(safePageIdx, "label")
                          ? "var(--ws-danger)"
                          : undefined,
                      }}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="page-icon-input"
                      style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 4 }}
                    >
                      Biểu tượng trang
                    </label>
                    <select
                      id="page-icon-input"
                      className="select"
                      disabled={!canEdit}
                      value={PAGE_ICONS.some(([name]) => name === activePage.icon) ? activePage.icon : ""}
                      onChange={(e) =>
                        updatePageAt(safePageIdx, (p) => ({
                          ...p,
                          icon: e.target.value || undefined,
                        }))
                      }
                      style={{ width: "100%" }}
                    >
                      <option value="">Tự động theo chức năng</option>
                      {PAGE_ICONS.map(([name, label]) => (
                        <option key={name} value={name}>{label}</option>
                      ))}
                    </select>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--ws-muted)", marginTop: 4 }}>
                      <span style={{ width: 18, height: 18, display: "inline-flex" }}><PageIcon name={getPageIcon(activePage)} /></span>
                      Xem trước biểu tượng
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="page-path-input"
                      style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 4 }}
                    >
                      Đường dẫn trang *
                    </label>
                    <input
                      id="page-path-input"
                      type="text"
                      className="input"
                      disabled={!canEdit}
                      value={activePage.path}
                      onChange={(e) => handlePagePathChange(e.target.value)}
                      placeholder="yeu_cau_mua"
                      data-issue-field={`page-${safePageIdx}-path`}
                      style={{
                        width: "100%",
                        borderColor:
                          isFieldError(safePageIdx, "path") ||
                          !APP_KEY_REGEX.test(activePage.path)
                            ? "var(--ws-danger)"
                            : undefined,
                      }}
                    />
                    {!APP_KEY_REGEX.test(activePage.path) && (
                      <div style={{ fontSize: 11, color: "var(--ws-danger)", marginTop: 4 }}>
                        Chỉ dùng chữ thường a-z, số 0-9, gạch dưới/ngang, bắt đầu bằng chữ cái (tối thiểu 2 ký tự).
                      </div>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="page-layout-select"
                      style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 4 }}
                    >
                      Bố cục trang
                    </label>
                    <select
                      id="page-layout-select"
                      className="select"
                      disabled={!canEdit}
                      value={activePage.layout}
                      onChange={(e) =>
                        handleLayoutChange(e.target.value as "single" | "two_columns")
                      }
                      data-issue-field={`page-${safePageIdx}-layout`}
                      style={{ width: "100%" }}
                    >
                      <option value="single">1 cột (Vùng chính)</option>
                      <option value="two_columns">2 cột (Vùng chính + Vùng phụ)</option>
                    </select>
                  </div>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: 18,
                    paddingTop: 10,
                    borderTop: "1px solid var(--ws-border)",
                  }}
                >
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={Boolean(activePage.hidden)}
                      onChange={(e) =>
                        updatePageAt(safePageIdx, (p) => ({ ...p, hidden: e.target.checked }))
                      }
                    />
                    Ẩn trang khỏi menu
                  </label>

                  <RoleVisibilityPicker
                    key={`page-${activePage.id}-visibility`}
                    title="Ai được thấy trang này trên menu?"
                    roles={roles}
                    value={activePage.visibleToRoles}
                    visibilityMode={activePage.visibilityMode}
                    allLabel="Tất cả vai trò"
                    isAll={!activePage.visibleToRoles || activePage.visibleToRoles.length === 0}
                    allValue={undefined}
                    effectiveRoleIds={activePage.visibleToRoles ?? roles.map((r) => r.id)}
                    canEdit={canEdit}
                    issueField={`page-${safePageIdx}-visibleToRoles`}
                    hasError={isFieldError(safePageIdx, "visibleToRoles")}
                    onChange={(next, mode) =>
                      updatePageAt(safePageIdx, (p) => ({
                        ...p,
                        visibleToRoles: next && next.length > 0 ? next : undefined,
                        visibilityMode: mode ?? p.visibilityMode,
                      }))
                    }
                  />
                </div>
              </div>

              {/* Danh sách thành phần trong trang */}
              <div
                className="panel"
                style={{ padding: 18 }}
                data-issue-field={`page-${safePageIdx}-components`}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 10,
                    marginBottom: 14,
                  }}
                >
                  <div>
                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                      Thành phần trong trang ({activePage.components.length})
                    </h3>
                    <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--ws-muted)" }}>
                      Chọn chức năng đã bật, tài nguyên và hành động từ danh mục chuẩn.
                    </p>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      className="button primary"
                      style={{ padding: "5px 12px", fontSize: 12, height: "auto" }}
                      disabled={enabledCatalogFeatures.length === 0}
                      onClick={handleAddComponent}
                      data-testid="btn-add-component"
                    >
                      + Thêm thành phần
                    </button>
                  )}
                </div>

                {enabledCatalogFeatures.length === 0 && (
                  <div className="info-banner" role="status" style={{ marginBottom: 12 }}>
                    Cần bật ít nhất một chức năng ở thẻ &quot;Chức năng&quot; trước khi thêm thành phần.
                  </div>
                )}

                {activePage.components.length === 0 ? (
                  <div
                    style={{
                      padding: 24,
                      textAlign: "center",
                      border: "1px dashed var(--ws-border)",
                      borderRadius: 8,
                      color: "var(--ws-muted)",
                      fontSize: 13,
                    }}
                  >
                    Trang chưa có thành phần nào. Bấm &quot;+ Thêm thành phần&quot; để gắn bảng, biểu mẫu hoặc thao tác.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    {activePage.components.map((comp, compIdx) => {
                      const isExpanded = expandedCompIdx === compIdx;
                      const isCompHighlighted =
                        highlightedPageIndex === safePageIdx &&
                        highlightedComponentIndex === compIdx;
                      const featMeta = catalogFeatures.find((f) => f.id === comp.featureId);
                      const isFeatureEnabled = enabledFeatures.some(
                        (ef) => ef.id === comp.featureId,
                      );
                      const allowedTypes = featMeta?.components || ["table"];
                      const availableResources = featMeta?.resources || [];
                      const actionsForRes = (featMeta?.actions || []).filter(
                        (a) => a.resource === comp.resource,
                      );
                      const isReadOnlyType = READ_ONLY_TYPES.has(comp.type);

                      return (
                        <div
                          key={comp.id}
                          style={{
                            borderRadius: 10,
                            border: isCompHighlighted
                              ? "2px solid var(--ws-danger)"
                              : "1px solid var(--ws-border)",
                            background: "var(--ws-bg-surface-2)",
                            overflow: "hidden",
                          }}
                          data-testid={`component-card-${compIdx}`}
                        >
                          {/* Header thành phần */}
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 8,
                              padding: "10px 14px",
                              background: "var(--ws-bg-surface)",
                              borderBottom: isExpanded ? "1px solid var(--ws-border)" : "none",
                            }}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedCompIdx(isExpanded ? null : compIdx)
                              }
                              style={{
                                flex: 1,
                                textAlign: "left",
                                background: "none",
                                border: "none",
                                cursor: "pointer",
                                padding: 0,
                                color: "var(--ws-text)",
                              }}
                            >
                              <div style={{ fontWeight: 700, fontSize: 13 }}>
                                {compIdx + 1}.{" "}
                                {comp.label ||
                                  `${COMPONENT_TYPE_LABELS[comp.type] || comp.type} – ${formatResourceLabel(comp.resource, comp.featureId)}`}
                                {!isFeatureEnabled && (
                                  <span
                                    className="badge"
                                    style={{
                                      marginLeft: 6,
                                      fontSize: 10,
                                      color: "var(--ws-danger)",
                                    }}
                                  >
                                    Chức năng chưa bật
                                  </span>
                                )}
                                {comp.hidden && (
                                  <span className="badge" style={{ marginLeft: 6, fontSize: 10 }}>
                                    Đã ẩn
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: 11, color: "var(--ws-muted)", marginTop: 2 }}>
                                {COMPONENT_TYPE_LABELS[comp.type]} ·{" "}
                                {getFeatureLabel(comp.featureId)} ·{" "}
                                {comp.zone === "side" ? "Vùng phụ" : "Vùng chính"}
                              </div>
                            </button>

                            {canEdit && (
                              <div style={{ display: "flex", gap: 4 }}>
                                <button
                                  type="button"
                                  className="button secondary"
                                  style={{ padding: "2px 6px", fontSize: 11, height: "auto" }}
                                  disabled={compIdx === 0}
                                  onClick={() => handleMoveComponent(compIdx, -1)}
                                  aria-label={`Đưa thành phần #${compIdx + 1} lên trên`}
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  className="button secondary"
                                  style={{ padding: "2px 6px", fontSize: 11, height: "auto" }}
                                  disabled={compIdx === activePage.components.length - 1}
                                  onClick={() => handleMoveComponent(compIdx, 1)}
                                  aria-label={`Đưa thành phần #${compIdx + 1} xuống dưới`}
                                >
                                  ↓
                                </button>
                                <button
                                  type="button"
                                  className="button secondary"
                                  style={{
                                    padding: "2px 6px",
                                    fontSize: 11,
                                    height: "auto",
                                    color: "var(--ws-danger)",
                                  }}
                                  onClick={() => handleDeleteComponent(compIdx)}
                                  aria-label={`Xóa thành phần #${compIdx + 1}`}
                                >
                                  Xóa
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Thân cấu hình thành phần */}
                          {isExpanded && (
                            <div style={{ padding: 14 }}>
                              <div
                                style={{
                                  display: "grid",
                                  gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
                                  gap: 12,
                                  marginBottom: 12,
                                }}
                              >
                                {/* 1. Chức năng */}
                                <div>
                                  <label
                                    htmlFor={`comp-feat-${compIdx}`}
                                    style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 4 }}
                                  >
                                    Chức năng *
                                  </label>
                                  <select
                                    id={`comp-feat-${compIdx}`}
                                    className="select"
                                    disabled={!canEdit}
                                    value={comp.featureId}
                                    onChange={(e) =>
                                      handleComponentFeatureChange(compIdx, e.target.value)
                                    }
                                    data-issue-field={`page-${safePageIdx}-comp-${compIdx}-featureId`}
                                    style={{
                                      width: "100%",
                                      borderColor:
                                        isFieldError(safePageIdx, "featureId", compIdx) ||
                                        !isFeatureEnabled
                                          ? "var(--ws-danger)"
                                          : undefined,
                                    }}
                                  >
                                    {!isFeatureEnabled && (
                                      <option value={comp.featureId}>
                                        {getFeatureLabel(comp.featureId)} (chưa bật)
                                      </option>
                                    )}
                                    {enabledCatalogFeatures.map((f) => (
                                      <option key={f.id} value={f.id}>
                                        {getFeatureLabel(f.id)}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                {/* 2. Loại thành phần (chỉ loại được chức năng cho phép) */}
                                <div>
                                  <label
                                    htmlFor={`comp-type-${compIdx}`}
                                    style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 4 }}
                                  >
                                    Loại thành phần *
                                  </label>
                                  <select
                                    id={`comp-type-${compIdx}`}
                                    className="select"
                                    disabled={!canEdit}
                                    value={comp.type}
                                    onChange={(e) =>
                                      handleComponentTypeChange(
                                        compIdx,
                                        e.target.value as AppDraftComponent["type"],
                                        featMeta,
                                      )
                                    }
                                    data-issue-field={`page-${safePageIdx}-comp-${compIdx}-type`}
                                    style={{
                                      width: "100%",
                                      borderColor: isFieldError(safePageIdx, "type", compIdx)
                                        ? "var(--ws-danger)"
                                        : undefined,
                                    }}
                                  >
                                    {!allowedTypes.includes(comp.type) && (
                                      <option value={comp.type}>
                                        {COMPONENT_TYPE_LABELS[comp.type] || comp.type} (không hỗ trợ)
                                      </option>
                                    )}
                                    {allowedTypes.map((t) => (
                                      <option key={t} value={t}>
                                        {COMPONENT_TYPE_LABELS[t] || t}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                {/* 3. Tài nguyên */}
                                <div>
                                  <label
                                    htmlFor={`comp-res-${compIdx}`}
                                    style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 4 }}
                                  >
                                    Tài nguyên *
                                  </label>
                                  <select
                                    id={`comp-res-${compIdx}`}
                                    className="select"
                                    disabled={!canEdit}
                                    value={comp.resource}
                                    onChange={(e) =>
                                      handleComponentResourceChange(
                                        compIdx,
                                        e.target.value,
                                        featMeta,
                                      )
                                    }
                                    data-issue-field={`page-${safePageIdx}-comp-${compIdx}-resource`}
                                    style={{
                                      width: "100%",
                                      borderColor: isFieldError(safePageIdx, "resource", compIdx)
                                        ? "var(--ws-danger)"
                                        : undefined,
                                    }}
                                  >
                                    {availableResources.map((r) => (
                                      <option key={r} value={r}>
                                        {formatResourceLabel(r, featMeta?.id)}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                {/* 4. Hành động */}
                                <div>
                                  <label
                                    htmlFor={`comp-act-${compIdx}`}
                                    style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 4 }}
                                  >
                                    Hành động {!isReadOnlyType && "*"}
                                  </label>
                                  {isReadOnlyType ? (
                                    <input
                                      id={`comp-act-${compIdx}`}
                                      type="text"
                                      className="input"
                                      disabled
                                      value="Xem dữ liệu (chỉ đọc)"
                                      data-issue-field={`page-${safePageIdx}-comp-${compIdx}-action`}
                                      style={{ width: "100%" }}
                                    />
                                  ) : (
                                    <select
                                      id={`comp-act-${compIdx}`}
                                      className="select"
                                      disabled={!canEdit}
                                      value={comp.action || ""}
                                      onChange={(e) =>
                                        updateComponentAt(
                                          compIdx,
                                          (c) => ({
                                            ...c,
                                            action: e.target.value || undefined,
                                          }),
                                          true,
                                        )
                                      }
                                      data-issue-field={`page-${safePageIdx}-comp-${compIdx}-action`}
                                      style={{
                                        width: "100%",
                                        borderColor: isFieldError(safePageIdx, "action", compIdx)
                                          ? "var(--ws-danger)"
                                          : undefined,
                                      }}
                                    >
                                      <option value="">-- Chọn hành động --</option>
                                      {actionsForRes.map((a) => (
                                        <option key={a.action} value={a.action}>
                                          {formatActionLabel(a.action)}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </div>

                                {/* 5. Vùng hiển thị */}
                                <div>
                                  <label
                                    htmlFor={`comp-zone-${compIdx}`}
                                    style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 4 }}
                                  >
                                    Vùng hiển thị
                                  </label>
                                  <select
                                    id={`comp-zone-${compIdx}`}
                                    className="select"
                                    disabled={!canEdit}
                                    value={comp.zone}
                                    onChange={(e) =>
                                      updateComponentAt(compIdx, (c) => ({
                                        ...c,
                                        zone: e.target.value as "main" | "side",
                                      }))
                                    }
                                    data-issue-field={`page-${safePageIdx}-comp-${compIdx}-zone`}
                                    style={{
                                      width: "100%",
                                      borderColor: isFieldError(safePageIdx, "zone", compIdx)
                                        ? "var(--ws-danger)"
                                        : undefined,
                                    }}
                                  >
                                    <option value="main">Vùng chính</option>
                                    {activePage.layout === "two_columns" && (
                                      <option value="side">Vùng phụ (cột phải)</option>
                                    )}
                                  </select>
                                </div>

                                {/* 6. Nhãn hiển thị */}
                                <div>
                                  <label
                                    htmlFor={`comp-label-${compIdx}`}
                                    style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 4 }}
                                  >
                                    Nhãn hiển thị (tùy chọn)
                                  </label>
                                  <input
                                    id={`comp-label-${compIdx}`}
                                    type="text"
                                    className="input"
                                    disabled={!canEdit}
                                    value={comp.label || ""}
                                    onChange={(e) =>
                                      updateComponentAt(compIdx, (c) => ({
                                        ...c,
                                        label: e.target.value || undefined,
                                      }))
                                    }
                                    placeholder="Tự đặt theo tài nguyên nếu bỏ trống"
                                    data-issue-field={`page-${safePageIdx}-comp-${compIdx}-label`}
                                    style={{ width: "100%" }}
                                  />
                                </div>
                              </div>

                              {/* Ẩn & Giới hạn vai trò thành phần */}
                              <div
                                style={{
                                  display: "flex",
                                  flexWrap: "wrap",
                                  alignItems: "center",
                                  gap: 14,
                                  paddingTop: 10,
                                  borderTop: "1px solid var(--ws-border)",
                                }}
                              >
                                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                                  <input
                                    type="checkbox"
                                    disabled={!canEdit}
                                    checked={Boolean(comp.hidden)}
                                    onChange={(e) =>
                                      updateComponentAt(compIdx, (c) => ({
                                        ...c,
                                        hidden: e.target.checked,
                                      }))
                                    }
                                  />
                                  Ẩn thành phần
                                </label>

                                {(() => {
                                  const v = componentVisibility(comp);
                                  return (
                                    <RoleVisibilityPicker
                                      key={`component-${comp.id}-visibility`}
                                      title="Ai được thấy thành phần này?"
                                      roles={roles}
                                      value={comp.visibleToRoles}
                                      visibilityMode={comp.visibilityMode}
                                      allLabel={v.allLabel}
                                      isAll={v.isAll}
                                      allValue={v.allValue}
                                      disabledReason={v.disabledReason}
                                      effectiveRoleIds={v.effective}
                                      emptyReason={v.emptyReason}
                                      canEdit={canEdit}
                                      issueField={`page-${safePageIdx}-comp-${compIdx}-visibleToRoles`}
                                      hasError={isFieldError(safePageIdx, "visibleToRoles", compIdx)}
                                      onChange={(next, mode) =>
                                        updateComponentAt(compIdx, (c) => ({
                                          ...c,
                                          visibleToRoles: next && next.length > 0 ? next : undefined,
                                          visibilityMode: mode ?? c.visibilityMode,
                                        }))
                                      }
                                    />
                                  );
                                })()}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Hộp xác nhận xóa trang */}
      <ConfirmDialog
        isOpen={pendingDeletePageIdx !== null && pendingDeletePage !== null}
        onClose={() => setPendingDeletePageIdx(null)}
        title={`Xóa trang "${pendingDeletePage?.label || ""}"?`}
        description="Toàn bộ thành phần bên trong trang này cũng sẽ bị xóa khỏi bản nháp. Bạn có chắc chắn muốn xóa?"
      >
        <div className="modal-actions" style={{ marginTop: 16 }}>
          <button
            type="button"
            className="button secondary"
            onClick={() => setPendingDeletePageIdx(null)}
          >
            Hủy
          </button>
          <button
            type="button"
            className="button primary"
            style={{ background: "var(--ws-danger)", borderColor: "var(--ws-danger)" }}
            onClick={confirmDeletePage}
          >
            Xóa trang
          </button>
        </div>
      </ConfirmDialog>
    </div>
  );
}
