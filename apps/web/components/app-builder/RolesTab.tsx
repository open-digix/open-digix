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
import type {
  AppDraftFeature,
  AppDraftPage,
  AppDraftRole,
  CatalogFeature,
  FeatureAction,
} from "../../lib/app-config/types";
import { APP_KEY_REGEX } from "../../lib/app-config/types";
import {
  ACTION_LABELS,
  RESOURCE_LABELS,
  formatActionLabel,
  formatResourceLabel,
  getFeatureLabel,
} from "../../lib/app-config/feature-labels";
import { formatPermissionLabelVi } from "../../lib/app-config/issue-messages";
import {
  ROLE_PRESETS,
  isPresetRoleId,
  isRoleAutoPreset,
  presetPermissions,
} from "../../lib/app-config/role-presets";
import { getRoleLabel } from "../../lib/tenant/types";
import { SYSTEM_PERMISSIONS, isSystemPermission } from "../../lib/app-config/system-permissions";
import ConfirmDialog from "../common/ConfirmDialog";

export interface RolesTabProps {
  roles: AppDraftRole[];
  enabledFeatures: AppDraftFeature[];
  catalogFeatures: CatalogFeature[];
  pages: AppDraftPage[];
  canEdit: boolean;
  onChangeRoles: (next: AppDraftRole[]) => void;
  unlockedPresetRoles?: ReadonlySet<string>;
  onUnlockPresetRole?: (roleId: string) => void;
  highlightedRoleIndex?: number;
  highlightedPermissionIndex?: number;
  highlightedField?: string;
}

function slugifyRoleId(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^[^a-z]+/, "")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
}

function formatCatalogPermissionHint(action: FeatureAction, featureId: string): string {
  const verb = ACTION_LABELS[action.action];
  const resource = formatResourceLabel(action.resource, featureId);
  if (
    !verb ||
    (!RESOURCE_LABELS[action.resource] &&
      (featureId !== "hr.attendance" || resource === "Dữ liệu chấm công"))
  ) {
    return action.permission;
  }
  if (/_self$|_team$/.test(action.action)) {
    return `Cho phép ${verb}.`;
  }
  return `Cho phép ${verb} ${resource.toLocaleLowerCase("vi")}.`;
}

export default function RolesTab({
  roles,
  enabledFeatures,
  catalogFeatures,
  pages,
  canEdit,
  onChangeRoles,
  unlockedPresetRoles,
  onUnlockPresetRole,
  highlightedRoleIndex,
  highlightedPermissionIndex,
  highlightedField,
}: RolesTabProps) {
  const [selectedRoleIdx, setSelectedRoleIdx] = useState<number>(0);
  const [newRoleInput, setNewRoleInput] = useState<string>("");
  const [newRoleError, setNewRoleError] = useState<string | null>(null);
  const [pendingDeleteIdx, setPendingDeleteIdx] = useState<number | null>(null);
  const [permissionSearch, setPermissionSearch] = useState("");
  const [localUnlockedRoles, setLocalUnlockedRoles] = useState<Set<string>>(
    () => new Set(),
  );
  const permContainerRef = useRef<HTMLDivElement | null>(null);

  const effectiveUnlockedRoles = unlockedPresetRoles ?? localUnlockedRoles;
  const handleUnlockPresetRole = (roleId: string) => {
    if (onUnlockPresetRole) {
      onUnlockPresetRole(roleId);
    } else {
      setLocalUnlockedRoles((prev) => new Set([...prev, roleId]));
    }
  };

  const safeSelectedIdx =
    roles.length === 0 ? -1 : Math.min(selectedRoleIdx, roles.length - 1);
  const activeRole = safeSelectedIdx >= 0 ? roles[safeSelectedIdx] : null;

  useEffect(() => {
    if (
      highlightedRoleIndex === undefined ||
      highlightedRoleIndex < 0 ||
      highlightedRoleIndex >= roles.length
    ) {
      return;
    }
    const timer = setTimeout(() => {
      setSelectedRoleIdx(highlightedRoleIndex);
      if (highlightedField === "permissions") {
        setTimeout(() => {
          const exactSelector =
            highlightedPermissionIndex !== undefined
              ? `[data-perm-index="${highlightedPermissionIndex}"]`
              : 'input[type="checkbox"]';
          const targetEl =
            (permContainerRef.current?.querySelector(exactSelector) as HTMLElement | null) ||
            (permContainerRef.current?.querySelector('input[type="checkbox"]') as HTMLElement | null);
          if (targetEl) {
            targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
            targetEl.focus();
          }
        }, 40);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [highlightedRoleIndex, highlightedPermissionIndex, highlightedField, roles.length]);

  const enabledCatalogFeatures = catalogFeatures.filter((cf) =>
    enabledFeatures.some((ef) => ef.id === cf.id),
  );
  const enabledPermissionSet = new Set(
    enabledCatalogFeatures.flatMap((cf) => cf.actions.map((a) => a.permission)),
  );
  const orphanPermissions: Array<{ permission: string; indexInRole: number }> = activeRole
    ? activeRole.permissions
        .map((permission, indexInRole) => ({ permission, indexInRole }))
        .filter(
          ({ permission }) =>
            !enabledPermissionSet.has(permission) && !isSystemPermission(permission),
        )
    : [];

  const handleRemoveAllOrphanPermissions = () => {
    if (!canEdit || safeSelectedIdx < 0 || !activeRole) return;
    const nextPerms = activeRole.permissions.filter(
      (p) => enabledPermissionSet.has(p) || isSystemPermission(p),
    );
    const next = roles.map((r, idx) =>
      idx === safeSelectedIdx ? { ...r, permissions: nextPerms } : r,
    );
    onChangeRoles(next);
  };

  const activeRoleIsAutoPreset = activeRole
    ? isRoleAutoPreset(activeRole, enabledCatalogFeatures, effectiveUnlockedRoles)
    : false;
  const activeRoleIsPresetId = activeRole ? isPresetRoleId(activeRole.id) : false;
  const canEditActivePermissions = canEdit && !activeRoleIsAutoPreset;

  const handleAddRole = (presetId?: string) => {
    if (!canEdit) return;
    const candidate = presetId ? presetId : slugifyRoleId(newRoleInput);
    if (!candidate || !APP_KEY_REGEX.test(candidate)) {
      setNewRoleError(
        "Mã vai trò phải bắt đầu bằng chữ cái thường, dài 2–64 ký tự (chỉ dùng a-z, 0-9, _ hoặc -).",
      );
      return;
    }
    if (roles.some((r) => r.id === candidate)) {
      setNewRoleError(`Vai trò "${getRoleLabel(candidate)}" đã tồn tại.`);
      return;
    }
    const initialPermissions = presetId
      ? presetPermissions(candidate, enabledCatalogFeatures)
      : [];
    const next = [...roles, { id: candidate, permissions: initialPermissions }];
    onChangeRoles(next);
    setSelectedRoleIdx(next.length - 1);
    setNewRoleInput("");
    setNewRoleError(null);
  };

  const getRoleReferences = (roleId: string): string[] => {
    const refs: string[] = [];
    pages.forEach((p) => {
      if (p.visibleToRoles?.includes(roleId)) {
        refs.push(`Trang "${p.label}"`);
      }
      p.components.forEach((c) => {
        if (c.visibleToRoles?.includes(roleId)) {
          refs.push(`Thành phần "${c.label || c.id}" trong "${p.label}"`);
        }
      });
    });
    return refs;
  };

  const confirmDeleteRole = () => {
    if (pendingDeleteIdx === null) return;
    const next = roles.filter((_, idx) => idx !== pendingDeleteIdx);
    onChangeRoles(next);
    setPendingDeleteIdx(null);
    if (safeSelectedIdx >= next.length) {
      setSelectedRoleIdx(Math.max(0, next.length - 1));
    }
  };

  const handleTogglePermission = (permission: string) => {
    if (!canEditActivePermissions || safeSelectedIdx < 0 || !activeRole) return;
    const hasPerm = activeRole.permissions.includes(permission);
    const nextPerms = hasPerm
      ? activeRole.permissions.filter((p) => p !== permission)
      : [...activeRole.permissions, permission];
    const next = roles.map((r, idx) =>
      idx === safeSelectedIdx ? { ...r, permissions: nextPerms } : r,
    );
    onChangeRoles(next);
  };

  // Quyền hệ thống chọn riêng, kể cả khi vai trò mẫu đang ở chế độ tự động.
  const handleToggleSystemPermission = (permission: string) => {
    if (!canEdit || safeSelectedIdx < 0 || !activeRole) return;
    const hasPerm = activeRole.permissions.includes(permission);
    const nextPerms = hasPerm
      ? activeRole.permissions.filter((p) => p !== permission)
      : [...activeRole.permissions, permission];
    const next = roles.map((r, idx) =>
      idx === safeSelectedIdx ? { ...r, permissions: nextPerms } : r,
    );
    onChangeRoles(next);
  };

  const handleSelectAllSystemPerms = () => {
    if (!canEdit || safeSelectedIdx < 0 || !activeRole) return;
    const allPerms = SYSTEM_PERMISSIONS.map((sp) => sp.permission);
    const allSelected = allPerms.every((p) => activeRole.permissions.includes(p));
    const nextPerms = allSelected
      ? activeRole.permissions.filter((p) => !allPerms.includes(p))
      : Array.from(new Set([...activeRole.permissions, ...allPerms]));
    const next = roles.map((r, idx) =>
      idx === safeSelectedIdx ? { ...r, permissions: nextPerms } : r,
    );
    onChangeRoles(next);
  };

  const handleSelectAllFeaturePerms = (feat: CatalogFeature) => {
    if (!canEditActivePermissions || safeSelectedIdx < 0 || !activeRole) return;
    const featPerms = feat.actions.map((a) => a.permission);
    const allSelected = featPerms.every((p) => activeRole.permissions.includes(p));
    const nextPerms = allSelected
      ? activeRole.permissions.filter((p) => !featPerms.includes(p))
      : Array.from(new Set([...activeRole.permissions, ...featPerms]));
    const next = roles.map((r, idx) =>
      idx === safeSelectedIdx ? { ...r, permissions: nextPerms } : r,
    );
    onChangeRoles(next);
  };

  const handleToggleResourcePerms = (
    actions: CatalogFeature["actions"],
  ) => {
    if (!canEditActivePermissions || safeSelectedIdx < 0 || !activeRole) return;
    const permissions = actions.map((action) => action.permission);
    const allSelected = permissions.every((permission) =>
      activeRole.permissions.includes(permission),
    );
    const nextPerms = allSelected
      ? activeRole.permissions.filter((permission) => !permissions.includes(permission))
      : Array.from(new Set([...activeRole.permissions, ...permissions]));
    onChangeRoles(
      roles.map((role, idx) =>
        idx === safeSelectedIdx ? { ...role, permissions: nextPerms } : role,
      ),
    );
  };

  const pendingDeleteRole =
    pendingDeleteIdx !== null ? roles[pendingDeleteIdx] : null;
  const pendingDeleteRefs = pendingDeleteRole
    ? getRoleReferences(pendingDeleteRole.id)
    : [];

  return (
    <div className="designer-tab-panel" data-testid="designer-roles-tab">
      <div className="designer-split-grid">
        {/* Cột trái: Danh sách vai trò & Thêm vai trò */}
        <div className="panel" style={{ padding: 18 }} data-issue-field="roles-list">
          <h2 style={{ margin: "0 0 8px", fontSize: 15, fontWeight: 700 }}>
            Danh sách vai trò ({roles.length})
          </h2>
          <p style={{ margin: "0 0 14px", fontSize: 12, color: "var(--ws-muted)" }}>
            Mỗi vai trò quyết định người dùng được xem trang nào và thực hiện thao tác nào.
          </p>

          {roles.length === 0 ? (
            <div
              style={{
                padding: 16,
                textAlign: "center",
                border: "1px dashed var(--ws-border)",
                borderRadius: 8,
                color: "var(--ws-muted)",
                fontSize: 13,
                marginBottom: 14,
              }}
            >
              Chưa có vai trò nào. Hãy chọn gợi ý bên dưới hoặc thêm vai trò mới.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 16 }}>
              {roles.map((role, idx) => {
                const isSelected = idx === safeSelectedIdx;
                const isHighlighted = highlightedRoleIndex === idx;
                return (
                  <div
                    key={role.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "8px 10px",
                      borderRadius: 8,
                      border: isHighlighted
                        ? "2px solid var(--ws-danger)"
                        : isSelected
                          ? "1px solid var(--ws-accent)"
                          : "1px solid var(--ws-border)",
                      background: isSelected
                        ? "var(--ws-bg-soft)"
                        : "var(--ws-bg-surface)",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedRoleIdx(idx)}
                      style={{
                        flex: 1,
                        textAlign: "left",
                        background: "none",
                        border: "none",
                        cursor: "pointer",
                        padding: 0,
                        color: "var(--ws-text)",
                      }}
                      data-testid={`role-item-${role.id}`}
                    >
                      <div style={{ fontWeight: 700, fontSize: 13 }}>
                        {getRoleLabel(role.id)}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--ws-muted)" }}>
                        {role.permissions.length} quyền đã cấp
                      </div>
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        className="button secondary"
                        style={{
                          padding: "3px 8px",
                          fontSize: 11,
                          height: "auto",
                          color: "var(--ws-danger)",
                        }}
                        aria-label={`Xóa vai trò ${getRoleLabel(role.id)}`}
                        onClick={() => setPendingDeleteIdx(idx)}
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {canEdit && (
            <div style={{ borderTop: "1px solid var(--ws-border)", paddingTop: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
                Thêm nhanh vai trò phổ biến
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
                {ROLE_PRESETS.filter((p) => !roles.some((r) => r.id === p.id)).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="button secondary"
                    style={{ padding: "4px 10px", fontSize: 12, height: "auto" }}
                    onClick={() => handleAddRole(preset.id)}
                    data-testid={`add-preset-role-${preset.id}`}
                  >
                    + {getRoleLabel(preset.id)}
                  </button>
                ))}
              </div>

              <label
                htmlFor="new-role-input"
                style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 4 }}
              >
                Hoặc thêm vai trò khác
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  id="new-role-input"
                  type="text"
                  className="input"
                  value={newRoleInput}
                  onChange={(e) => {
                    setNewRoleInput(e.target.value);
                    if (newRoleError) setNewRoleError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddRole();
                    }
                  }}
                  placeholder="Ví dụ: ke_toan"
                  style={{ flex: 1 }}
                />
                <button
                  type="button"
                  className="button primary"
                  onClick={() => handleAddRole()}
                  data-testid="btn-add-custom-role"
                >
                  Thêm
                </button>
              </div>
              {newRoleError && (
                <p role="alert" style={{ margin: "6px 0 0", fontSize: 12, color: "var(--ws-danger)" }}>
                  {newRoleError}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Cột phải: Gán quyền theo chức năng */}
        <div className="panel" style={{ padding: 18 }} ref={permContainerRef}>
          {!activeRole ? (
            <div style={{ padding: 32, textAlign: "center", color: "var(--ws-muted)", fontSize: 13 }}>
              Chọn hoặc thêm một vai trò ở cột bên trái để gán quyền.
            </div>
          ) : (
            <>
              <div style={{ marginBottom: 16 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                      Phân quyền cho: {getRoleLabel(activeRole.id)}
                    </h2>
                    {activeRoleIsAutoPreset && (
                      <span
                        className="badge"
                        style={{ fontSize: 11, color: "var(--ws-accent)", borderColor: "var(--ws-accent)" }}
                        data-testid="role-auto-preset-badge"
                      >
                        Tự động theo vai trò mẫu
                      </span>
                    )}
                    {activeRoleIsPresetId && !activeRoleIsAutoPreset && (
                      <span
                        className="badge"
                        style={{ fontSize: 11, color: "var(--ws-muted)" }}
                        data-testid="role-custom-badge"
                      >
                        Tùy chỉnh
                      </span>
                    )}
                  </div>
                  {canEdit && activeRoleIsAutoPreset && (
                    <button
                      type="button"
                      className="button secondary"
                      style={{ padding: "4px 10px", fontSize: 12, height: "auto" }}
                      onClick={() => handleUnlockPresetRole(activeRole.id)}
                      data-testid="btn-customize-role-perms"
                    >
                      Tùy chỉnh quyền
                    </button>
                  )}
                </div>
                <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--ws-muted)" }}>
                  {activeRoleIsAutoPreset
                    ? "Quyền được tự động điền và cập nhật theo các chức năng đang bật. Bấm \"Tùy chỉnh quyền\" nếu muốn tự chọn tay."
                    : "Chọn các hành động mà vai trò này được phép thực hiện trong từng chức năng đã bật."}
                </p>
                <p style={{ margin: "8px 0 0", fontSize: 12, color: "var(--ws-muted)" }}>
                  Các quyền bên dưới được cấp cho vai trò <strong>{getRoleLabel(activeRole.id)}</strong>.
                  Tìm theo chức năng, dữ liệu, thao tác hoặc mã quyền.
                </p>
              </div>

              {orphanPermissions.length > 0 && (
                <div
                  style={{
                    padding: 14,
                    marginBottom: 14,
                    borderRadius: 10,
                    border: "1px solid var(--ws-danger)",
                    background: "var(--ws-bg-surface-2)",
                  }}
                  data-testid="orphan-permissions-group"
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 8,
                      marginBottom: 10,
                    }}
                  >
                    <strong style={{ fontSize: 14, color: "var(--ws-danger)" }}>
                      Quyền của chức năng đã tắt ({orphanPermissions.length})
                    </strong>
                    {canEdit && (
                      <button
                        type="button"
                        className="button secondary"
                        style={{
                          padding: "3px 10px",
                          fontSize: 11,
                          height: "auto",
                          color: "var(--ws-danger)",
                        }}
                        onClick={handleRemoveAllOrphanPermissions}
                        data-testid="btn-remove-all-orphan-perms"
                      >
                        Gỡ tất cả
                      </button>
                    )}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {orphanPermissions.map(({ permission, indexInRole }) => {
                      const isThisPermHighlighted =
                        highlightedRoleIndex === safeSelectedIdx &&
                        highlightedPermissionIndex === indexInRole;
                      return (
                        <div
                          key={`${permission}-${indexInRole}`}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            padding: "6px 10px",
                            borderRadius: 6,
                            background: "var(--ws-bg-surface)",
                            border: isThisPermHighlighted
                              ? "2px solid var(--ws-danger)"
                              : "1px solid var(--ws-border)",
                            fontSize: 13,
                          }}
                        >
                          <span>{formatPermissionLabelVi(permission, catalogFeatures)}</span>
                          {canEdit && (
                            <button
                              type="button"
                              className="button secondary"
                              style={{
                                padding: "2px 8px",
                                fontSize: 11,
                                height: "auto",
                                color: "var(--ws-danger)",
                              }}
                              onClick={() => handleTogglePermission(permission)}
                              data-perm-index={indexInRole}
                              data-testid={`btn-remove-orphan-${indexInRole}`}
                            >
                              Gỡ
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {enabledCatalogFeatures.length === 0 ? (
                <div className="info-banner" role="status">
                  Chưa có chức năng nào được bật. Hãy bật chức năng ở thẻ &quot;Chức năng&quot; trước khi gán quyền.
                </div>
              ) : (
                <>
                <label style={{ display: "block", marginBottom: 12 }}>
                  <span style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                    Tìm quyền
                  </span>
                  <input
                    type="search"
                    className="input"
                    value={permissionSearch}
                    onChange={(event) => setPermissionSearch(event.target.value)}
                    placeholder="Ví dụ: kỳ lương, phê duyệt, hr.payroll..."
                    aria-label="Tìm quyền theo chức năng, dữ liệu, thao tác hoặc mã quyền"
                  />
                </label>
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  {enabledCatalogFeatures.map((feat) => {
                    const query = permissionSearch.trim().toLocaleLowerCase("vi");
                    const groupedActions = new Map<string, typeof feat.actions>();
                    feat.actions.forEach((action) => {
                      const actions = groupedActions.get(action.resource) ?? [];
                      groupedActions.set(action.resource, [...actions, action]);
                    });
                    const matchingGroups = Array.from(groupedActions.entries())
                      .map(([resource, actions]) => [
                        resource,
                        actions.filter((action) =>
                          [
                            getFeatureLabel(feat.id),
                            formatResourceLabel(resource, feat.id),
                            formatActionLabel(action.action),
                            action.permission,
                          ]
                            .join(" ")
                            .toLocaleLowerCase("vi")
                            .includes(query),
                        ),
                      ] as const)
                      .filter(([, actions]) => actions.length > 0);
                    if (matchingGroups.length === 0) return null;
                    const allSelected =
                      feat.actions.length > 0 &&
                      feat.actions.every((a) => activeRole.permissions.includes(a.permission));
                    const isPermHighlighted =
                      highlightedRoleIndex === safeSelectedIdx &&
                      highlightedField === "permissions";

                    return (
                      <div
                        key={feat.id}
                        style={{
                          padding: 14,
                          borderRadius: 10,
                          border: isPermHighlighted
                            ? "2px solid var(--ws-danger)"
                            : "1px solid var(--ws-border)",
                          background: "var(--ws-bg-surface-2)",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            marginBottom: 10,
                          }}
                        >
                          <div>
                            <strong style={{ fontSize: 14 }}>{getFeatureLabel(feat.id)}</strong>
                            <div style={{ fontSize: 11, color: "var(--ws-muted)", marginTop: 2 }}>
                              {feat.domain.toUpperCase()} · {feat.actions.length} quyền
                            </div>
                          </div>
                          {canEditActivePermissions && (
                            <button
                              type="button"
                              className="button secondary"
                              style={{ padding: "3px 10px", fontSize: 11, height: "auto" }}
                              onClick={() => handleSelectAllFeaturePerms(feat)}
                            >
                              {allSelected ? "Bỏ chọn tất cả" : "Chọn tất cả"}
                            </button>
                          )}
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                          {matchingGroups.map(([resource, actions]) => {
                            const resourceSelected = actions.every((action) =>
                              activeRole.permissions.includes(action.permission),
                            );
                            return (
                            <section key={resource} style={{ padding: 10, borderRadius: 8, border: "1px solid var(--ws-border)", background: "var(--ws-bg-surface)" }}>
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                                <strong style={{ fontSize: 13 }}>{formatResourceLabel(resource, feat.id)}</strong>
                                {canEditActivePermissions && (
                                  <button
                                    type="button"
                                    className="button secondary"
                                    style={{ padding: "2px 8px", fontSize: 11, height: "auto" }}
                                    onClick={() => handleToggleResourcePerms(actions)}
                                  >
                                    {resourceSelected ? "Bỏ chọn nhóm" : "Chọn nhóm"}
                                  </button>
                                )}
                              </div>
                              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: 8 }}>
                          {actions.map((act) => {
                            const permIndexInRole = activeRole.permissions.indexOf(act.permission);
                            const checked = permIndexInRole >= 0;
                            const isThisPermHighlighted =
                              highlightedRoleIndex === safeSelectedIdx &&
                              highlightedPermissionIndex !== undefined &&
                              highlightedPermissionIndex === permIndexInRole;
                            return (
                              <label
                                key={act.permission}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 8,
                                  padding: "6px 10px",
                                  borderRadius: 6,
                                  background: "var(--ws-bg-surface)",
                                  border: isThisPermHighlighted
                                    ? "2px solid var(--ws-danger)"
                                    : checked
                                      ? "1px solid var(--ws-accent)"
                                      : "1px solid var(--ws-border)",
                                  cursor: canEditActivePermissions ? "pointer" : "default",
                                  fontSize: 13,
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={!canEditActivePermissions}
                                  onChange={() => handleTogglePermission(act.permission)}
                                  data-perm-index={checked ? permIndexInRole : undefined}
                                  data-testid={`perm-${activeRole.id}-${act.permission}`}
                                />
                                <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                  <strong>{formatActionLabel(act.action)}</strong>
                                  <small
                                    title={`Mã quyền: ${act.permission}`}
                                    style={{ color: "var(--ws-muted)", overflowWrap: "anywhere" }}
                                  >
                                    {formatCatalogPermissionHint(act, feat.id)}
                                  </small>
                                </span>
                              </label>
                            );
                          })}
                              </div>
                            </section>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {enabledCatalogFeatures.every((feat) =>
                  feat.actions.every((action) => {
                    const query = permissionSearch.trim().toLocaleLowerCase("vi");
                    return ![
                      getFeatureLabel(feat.id),
                      formatResourceLabel(action.resource, feat.id),
                      formatActionLabel(action.action),
                      action.permission,
                    ].join(" ").toLocaleLowerCase("vi").includes(query);
                  }),
                ) && (
                  <p role="status" style={{ color: "var(--ws-muted)", fontSize: 13 }}>
                    Không tìm thấy quyền phù hợp.
                  </p>
                )}
                </>
              )}

              <div
                style={{
                  marginTop: 14,
                  padding: 14,
                  borderRadius: 10,
                  border: "1px solid var(--ws-border)",
                  background: "var(--ws-bg-surface-2)",
                }}
                data-testid="system-permissions-group"
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    marginBottom: 4,
                  }}
                >
                  <strong style={{ fontSize: 14 }}>Quyền hệ thống</strong>
                  {canEdit && (
                    <button
                      type="button"
                      className="button secondary"
                      style={{ padding: "3px 10px", fontSize: 11, height: "auto" }}
                      onClick={handleSelectAllSystemPerms}
                      data-testid="btn-select-all-system-perms"
                    >
                      {SYSTEM_PERMISSIONS.every((sp) =>
                        activeRole.permissions.includes(sp.permission),
                      )
                        ? "Bỏ chọn tất cả"
                        : "Chọn tất cả"}
                    </button>
                  )}
                </div>
                <p style={{ margin: "4px 0 10px", fontSize: 12, color: "var(--ws-muted)" }}>
                  Không thuộc chức năng nào. Có hiệu lực sau khi xuất bản.
                </p>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
                    gap: 8,
                  }}
                >
                  {SYSTEM_PERMISSIONS.map((sp) => {
                    const checked = activeRole.permissions.includes(sp.permission);
                    return (
                      <label
                        key={sp.permission}
                        style={{
                          display: "flex",
                          alignItems: "flex-start",
                          gap: 8,
                          padding: "8px 10px",
                          borderRadius: 6,
                          background: "var(--ws-bg-surface)",
                          border: checked
                            ? "1px solid var(--ws-accent)"
                            : "1px solid var(--ws-border)",
                          cursor: canEdit ? "pointer" : "default",
                          fontSize: 13,
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!canEdit}
                          onChange={() => handleToggleSystemPermission(sp.permission)}
                          data-testid={`sysperm-${activeRole.id}-${sp.permission}`}
                        />
                        <span>
                          <strong>{sp.label}</strong>
                          <br />
                          <small style={{ color: "var(--ws-muted)" }}>{sp.description}</small>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Hộp xác nhận xóa vai trò (cảnh báo nếu đang được trang/thành phần tham chiếu) */}
      <ConfirmDialog
        isOpen={pendingDeleteIdx !== null && pendingDeleteRole !== null}
        onClose={() => setPendingDeleteIdx(null)}
        title={`Xóa vai trò "${pendingDeleteRole ? getRoleLabel(pendingDeleteRole.id) : ""}"?`}
        description={
          pendingDeleteRefs.length > 0
            ? `Cảnh báo: Vai trò này đang được tham chiếu tại ${pendingDeleteRefs.join(", ")}. Nếu xóa, bạn cần cập nhật lại giới hạn vai trò ở các vị trí đó để tránh lỗi kiểm tra.`
            : "Bạn có chắc chắn muốn xóa vai trò này khỏi bản nháp?"
        }
      >
        <div className="modal-actions" style={{ marginTop: 16 }}>
          <button
            type="button"
            className="button secondary"
            onClick={() => setPendingDeleteIdx(null)}
          >
            Hủy
          </button>
          <button
            type="button"
            className="button primary"
            style={{ background: "var(--ws-danger)", borderColor: "var(--ws-danger)" }}
            onClick={confirmDeleteRole}
          >
            Xóa vai trò
          </button>
        </div>
      </ConfirmDialog>
    </div>
  );
}
