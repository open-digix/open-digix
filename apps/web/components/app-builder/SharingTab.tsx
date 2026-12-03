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

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { listAppsAction } from "../../lib/app-config/actions";
import { groupAppVersions } from "../../lib/app-config/app-list";
import type { AppSummary } from "../../lib/app-config/types";
import {
  createShareAction,
  inspectTargetAppForSharingAction,
  listSharesAction,
  listSourceMaterialsForSharingAction,
  revokeShareAction,
  updateShareAction,
} from "../../lib/app-sharing/actions";
import type {
  AppShare,
  SharedMaterialRecord,
  TargetAppSharingPrerequisites,
} from "../../lib/app-sharing/types";
import {
  APP_SHARE_ROLE_REGEX,
  EXCLUDED_TARGET_SHARE_ROLES,
} from "../../lib/app-sharing/types";
import { getRoleLabel } from "../../lib/tenant/types";
import ConfirmDialog from "../common/ConfirmDialog";

export interface SharingTabProps {
  sourceAppId: string;
  sourceAppName: string;
  canManageSharing: boolean;
  isTenantAdmin?: boolean;
  missingPublisherRole?: boolean;
  onJumpToPublishTab?: () => void;
  isMockMode?: boolean;
}

const FALLBACK_SUGGESTED_TARGET_ROLES = [
  { code: "sales", label: "Nhân viên kinh doanh (sales)" },
  { code: "manager", label: "Quản lý (manager)" },
  { code: "buyer", label: "Người mua hàng (buyer)" },
  { code: "viewer", label: "Người xem (viewer)" },
];

function formatDateTimeVi(iso?: string | null): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function SharingTab({
  sourceAppId,
  sourceAppName,
  canManageSharing,
  isTenantAdmin = false,
  missingPublisherRole = false,
  onJumpToPublishTab,
  isMockMode = true,
}: SharingTabProps) {
  const [shares, setShares] = useState<AppShare[]>([]);
  const [apps, setApps] = useState<AppSummary[]>([]);
  const [materials, setMaterials] = useState<SharedMaterialRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isConflict, setIsConflict] = useState(false);
  const [apiForbidden403, setApiForbidden403] = useState(false);

  // Form modal (tạo / sửa dùng chung một hộp)
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingShare, setEditingShare] = useState<AppShare | null>(null);
  const [targetAppId, setTargetAppId] = useState("");
  const [selectedRecordIds, setSelectedRecordIds] = useState<string[]>([]);
  const [materialSearch, setMaterialSearch] = useState("");
  const [roleInput, setRoleInput] = useState("");
  const [targetRoles, setTargetRoles] = useState<string[]>(["sales"]);
  const [allowWriteNote, setAllowWriteNote] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [targetPrereqs, setTargetPrereqs] =
    useState<TargetAppSharingPrerequisites | null>(null);

  // Hộp xác nhận thu hồi
  const [revokingShare, setRevokingShare] = useState<AppShare | null>(null);
  const [isRevoking, setIsRevoking] = useState(false);

  const fetchAllData = useCallback(async () => {
    const [sharesRes, appsList, materialsRes] = await Promise.all([
      listSharesAction(sourceAppId),
      listAppsAction().catch(() => [] as AppSummary[]),
      listSourceMaterialsForSharingAction(sourceAppId),
    ]);
    return { sharesRes, appsList, materialsRes };
  }, [sourceAppId]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { sharesRes, appsList, materialsRes } = await fetchAllData();
      setApps(appsList);
      if (materialsRes.ok && materialsRes.materials) {
        setMaterials(materialsRes.materials);
      }
      if (!sharesRes.ok) {
        setError(sharesRes.error || "Không thể tải danh sách chia sẻ.");
        setShares([]);
      } else {
        setShares(sharesRes.shares || []);
      }
    } catch {
      setError("Không thể tải dữ liệu chia sẻ.");
    } finally {
      setLoading(false);
    }
  }, [fetchAllData]);

  useEffect(() => {
    let active = true;
    fetchAllData()
      .then(({ sharesRes, appsList, materialsRes }) => {
        if (!active) return;
        setApps(appsList);
        if (materialsRes.ok && materialsRes.materials) {
          setMaterials(materialsRes.materials);
        }
        if (!sharesRes.ok) {
          setError(sharesRes.error || "Không thể tải danh sách chia sẻ.");
          setShares([]);
        } else {
          setShares(sharesRes.shares || []);
        }
      })
      .catch(() => {
        if (active) setError("Không thể tải dữ liệu chia sẻ.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchAllData]);

  const groupedApps = useMemo(() => groupAppVersions(apps), [apps]);

  const appNameMap = useMemo(
    () => new Map(groupedApps.map((a) => [a.appId, a.name])),
    [groupedApps],
  );

  const targetAppOptions = useMemo(
    () => groupedApps.filter((a) => a.appId !== sourceAppId),
    [groupedApps, sourceAppId],
  );

  // Tải định nghĩa app đích khi mở hộp tạo/sửa để gợi ý vai trò đích & kiểm tra điều kiện
  useEffect(() => {
    if (!editorOpen || !targetAppId) return;
    let active = true;
    inspectTargetAppForSharingAction(targetAppId)
      .then((res) => {
        if (!active) return;
        setTargetPrereqs(res.ok ? (res.prerequisites ?? null) : null);
      })
      .catch(() => {
        if (active) setTargetPrereqs(null);
      });
    return () => {
      active = false;
    };
  }, [editorOpen, targetAppId]);

  const activeTargetPrereqs =
    editorOpen && targetAppId && targetPrereqs?.appId === targetAppId
      ? targetPrereqs
      : null;

  const suggestedTargetRoles = useMemo(() => {
    if (activeTargetPrereqs && activeTargetPrereqs.roles.length > 0) {
      const fromTarget = activeTargetPrereqs.roles
        .filter((r) => !EXCLUDED_TARGET_SHARE_ROLES.has(r.id))
        .map((r) => ({
          code: r.id,
          label: `${r.name || getRoleLabel(r.id)} (${r.id})`,
        }));
      if (fromTarget.length > 0) return fromTarget;
    }
    return FALLBACK_SUGGESTED_TARGET_ROLES;
  }, [activeTargetPrereqs]);

  const targetPrereqWarnings = useMemo(() => {
    if (!activeTargetPrereqs) return [] as string[];
    const warnings: string[] = [];

    if (!activeTargetPrereqs.hasMaterialsFeature) {
      warnings.push(
        "Ứng dụng đích hiện chưa bật chức năng Quản lý vật tư (erp.materials).",
      );
    }

    const roleMap = new Map(activeTargetPrereqs.roles.map((r) => [r.id, r]));
    for (const code of targetRoles) {
      if (EXCLUDED_TARGET_SHARE_ROLES.has(code)) {
        warnings.push(
          `Vai trò "${code}" là vai trò thiết kế/xuất bản, không phải vai trò nghiệp vụ trong ứng dụng đích.`,
        );
        continue;
      }
      const roleInfo = roleMap.get(code);
      if (!roleInfo) {
        warnings.push(
          `Vai trò "${getRoleLabel(code)}" (${code}) chưa có trong danh sách vai trò của ứng dụng đích.`,
        );
        continue;
      }
      const perms = roleInfo.permissions || [];
      const hasRead =
        perms.includes("*") || perms.includes("erp.materials.materials.read");
      const hasUpdateNote =
        perms.includes("*") ||
        perms.includes("erp.materials.materials.update_note");
      const roleLabel = roleInfo.name || getRoleLabel(code);

      if (!hasRead) {
        warnings.push(
          `Vai trò "${roleLabel}" thiếu quyền Vật tư: xem (erp.materials.materials.read).`,
        );
      }
      if (allowWriteNote && !hasUpdateNote) {
        warnings.push(
          `Vai trò "${roleLabel}" thiếu quyền Vật tư: sửa ghi chú (erp.materials.materials.update_note).`,
        );
      }
    }

    return warnings;
  }, [activeTargetPrereqs, targetRoles, allowWriteNote]);

  const filteredMaterials = useMemo(() => {
    const q = materialSearch.trim().toLowerCase();
    if (!q) return materials;
    return materials.filter(
      (m) =>
        m.sku.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.unit.toLowerCase().includes(q),
    );
  }, [materials, materialSearch]);

  const openCreateModal = () => {
    setEditingShare(null);
    setTargetAppId(targetAppOptions[0]?.appId || "");
    setSelectedRecordIds([]);
    setMaterialSearch("");
    setRoleInput("");
    setTargetRoles(["sales"]);
    setAllowWriteNote(false);
    setFormError(null);
    setIsConflict(false);
    setEditorOpen(true);
  };

  const openEditModal = (share: AppShare) => {
    setEditingShare(share);
    setTargetAppId(share.targetApplicationId);
    setSelectedRecordIds([...share.recordScope.ids]);
    setMaterialSearch("");
    setRoleInput("");
    setTargetRoles([...share.targetRoles]);
    setAllowWriteNote(
      share.allowedActions.includes("write") &&
        share.writeActions.includes("update_note"),
    );
    setFormError(null);
    setIsConflict(false);
    setEditorOpen(true);
  };

  const toggleMaterial = (id: string) => {
    setSelectedRecordIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const addRoleCode = (raw: string) => {
    const normalized = raw.trim().toLowerCase();
    if (!normalized) return;
    if (!APP_SHARE_ROLE_REGEX.test(normalized)) {
      setFormError(
        `Mã vai trò "${raw}" chưa hợp lệ (dùng chữ thường, số, gạch dưới hoặc gạch ngang, bắt đầu bằng chữ cái).`,
      );
      return;
    }
    setFormError(null);
    setTargetRoles((prev) =>
      prev.includes(normalized) ? prev : [...prev, normalized],
    );
    setRoleInput("");
  };

  const removeRoleCode = (code: string) => {
    setTargetRoles((prev) => prev.filter((r) => r !== code));
  };

  const handleSubmitForm = async () => {
    if (!canManageSharing || isSubmitting) return;
    setFormError(null);
    setError(null);
    setSuccessMsg(null);
    setIsConflict(false);

    // Gộp thêm mã vai trò đang gõ dở (nếu có)
    let effectiveRoles = [...targetRoles];
    if (roleInput.trim()) {
      const normalized = roleInput.trim().toLowerCase();
      if (!APP_SHARE_ROLE_REGEX.test(normalized)) {
        setFormError(
          `Mã vai trò "${roleInput}" chưa hợp lệ (chỉ gồm chữ thường, số, gạch dưới hoặc gạch ngang).`,
        );
        return;
      }
      if (!effectiveRoles.includes(normalized)) {
        effectiveRoles = [...effectiveRoles, normalized];
      }
    }

    if (!editingShare && !targetAppId) {
      setFormError("Vui lòng chọn ứng dụng đích.");
      return;
    }
    if (selectedRecordIds.length === 0) {
      setFormError("Vui lòng chọn ít nhất một vật tư để chia sẻ.");
      return;
    }
    if (effectiveRoles.length === 0) {
      setFormError("Vui lòng nhập hoặc chọn ít nhất một vai trò đích.");
      return;
    }

    setIsSubmitting(true);
    try {
      const allowedActions: ("read" | "write")[] = allowWriteNote
        ? ["read", "write"]
        : ["read"];
      const writeActions = allowWriteNote ? ["update_note"] : undefined;

      const res = editingShare
        ? await updateShareAction(editingShare.id, {
            resourceType: "materials",
            allowedActions,
            ...(writeActions ? { writeActions } : {}),
            recordIds: selectedRecordIds,
            targetRoles: effectiveRoles,
            expectedRevision: editingShare.revision,
          })
        : await createShareAction({
            sourceAppId,
            targetAppId,
            resourceType: "materials",
            allowedActions,
            ...(writeActions ? { writeActions } : {}),
            recordIds: selectedRecordIds,
            targetRoles: effectiveRoles,
          });

      if (!res.ok) {
        if (res.status === 403) {
          setApiForbidden403(true);
          setEditorOpen(false);
          setError(
            res.error || "Bạn không có quyền quản lý chia sẻ của ứng dụng này.",
          );
          return;
        }
        if (res.status === 409) {
          setIsConflict(true);
          setEditorOpen(false);
          setError(
            res.error ||
              "Cấu hình chia sẻ đã bị sửa ở nơi khác. Vui lòng tải lại để tránh ghi đè.",
          );
          return;
        }
        setFormError(res.error || "Không thể lưu cấu hình chia sẻ.");
        return;
      }

      setEditorOpen(false);
      setSuccessMsg(
        editingShare
          ? "Đã cập nhật cấu hình chia sẻ thành công."
          : "Đã tạo liên kết chia sẻ mới thành công.",
      );
      await loadAll();
    } catch {
      setFormError("Không thể kết nối máy chủ để lưu chia sẻ.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokingShare || !canManageSharing || isRevoking) return;
    setIsRevoking(true);
    setError(null);
    setSuccessMsg(null);
    setIsConflict(false);

    try {
      const res = await revokeShareAction(
        revokingShare.id,
        revokingShare.revision,
      );
      setRevokingShare(null);
      if (!res.ok) {
        if (res.status === 403) {
          setApiForbidden403(true);
        }
        if (res.status === 409) {
          setIsConflict(true);
        }
        setError(res.error || "Không thể thu hồi liên kết chia sẻ.");
        return;
      }
      setSuccessMsg("Đã thu hồi liên kết chia sẻ (hiệu lực ngay).");
      await loadAll();
    } catch {
      setRevokingShare(null);
      setError("Không thể kết nối máy chủ để thu hồi chia sẻ.");
    } finally {
      setIsRevoking(false);
    }
  };

  return (
    <div
      data-testid="sharing-tab"
      style={{ display: "flex", flexDirection: "column", gap: 16 }}
    >
      {/* Header khu vực chia sẻ */}
      <div
        className="panel"
        style={{
          padding: 18,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <div>
          <h2 style={{ margin: "0 0 4px", fontSize: 16 }}>
            Chia sẻ dữ liệu vật tư từ {sourceAppName}
          </h2>
          <p style={{ margin: 0, fontSize: 13, color: "var(--ws-muted)" }}>
            Cấp quyền đọc hoặc cập nhật ghi chú cho các ứng dụng khác trong cùng doanh nghiệp theo danh sách vật tư cụ thể.
            {isMockMode ? " (Dữ liệu MẪU THỬ)" : ""}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="button secondary"
            onClick={() => void loadAll()}
            disabled={loading}
            data-testid="btn-reload-shares"
          >
            {loading ? "Đang tải..." : "Tải lại"}
          </button>
          {canManageSharing && (
            <button
              type="button"
              className="button primary"
              onClick={openCreateModal}
              disabled={targetAppOptions.length === 0}
              data-testid="btn-create-share"
            >
              Tạo chia sẻ mới
            </button>
          )}
        </div>
      </div>

      {/* Gợi ý cho tenant_admin chưa có vai trò Người xuất bản ở ứng dụng này */}
      {isTenantAdmin && (missingPublisherRole || apiForbidden403) && (
        <div
          className="panel"
          style={{
            padding: 16,
            border: "1px solid var(--ws-warning)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
          role="status"
          data-testid="sharing-tenant-admin-hint"
        >
          <span style={{ fontSize: 13 }}>
            <strong>Bạn là quản trị doanh nghiệp nhưng chưa có vai trò Người xuất bản ở ứng dụng này.</strong>{" "}
            Hãy sang thẻ <strong>Xuất bản</strong> và bấm &quot;Cấp vai trò Người xuất bản cho tôi&quot; để quản lý chia sẻ.
          </span>
          {onJumpToPublishTab && (
            <button
              type="button"
              className="button primary"
              onClick={onJumpToPublishTab}
              data-testid="btn-jump-to-publish-from-sharing"
            >
              Đi tới thẻ Xuất bản
            </button>
          )}
        </div>
      )}

      {/* Thông báo không có quyền quản lý */}
      {!canManageSharing && (
        <div
          className="info-banner"
          role="status"
          data-testid="sharing-forbidden-notice"
        >
          Bạn không có quyền quản lý chia sẻ của ứng dụng này. Chỉ vai trò Người xuất bản hoặc Quản trị doanh nghiệp mới có thể tạo, sửa hoặc thu hồi chia sẻ.
        </div>
      )}

      {/* Banner xung đột 409 */}
      {isConflict && (
        <div
          className="info-banner"
          role="alert"
          style={{
            borderColor: "var(--ws-warning)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
          }}
          data-testid="sharing-conflict-banner"
        >
          <span>
            <strong>Cấu hình chia sẻ đã bị sửa ở nơi khác.</strong> Vui lòng tải lại danh sách để xem phiên bản mới nhất.
          </span>
          <button
            type="button"
            className="button primary"
            onClick={() => {
              setIsConflict(false);
              void loadAll();
            }}
            data-testid="btn-reload-shares-conflict"
          >
            Tải lại
          </button>
        </div>
      )}

      {/* Banner thành công / lỗi */}
      {successMsg && (
        <div
          className="info-banner"
          role="status"
          style={{ borderColor: "var(--ws-success)" }}
          data-testid="sharing-success-banner"
        >
          <span style={{ color: "var(--ws-success)" }}>{successMsg}</span>
        </div>
      )}
      {error && !isConflict && (
        <div
          className="info-banner"
          role="alert"
          style={{ borderColor: "var(--ws-danger)" }}
          data-testid="sharing-error-banner"
        >
          <span style={{ color: "var(--ws-danger)" }}>{error}</span>
        </div>
      )}

      {/* Danh sách liên kết chia sẻ */}
      <section className="panel" style={{ padding: 18 }}>
        {loading ? (
          <p style={{ margin: 0, fontSize: 13, color: "var(--ws-muted)" }}>
            Đang tải danh sách liên kết chia sẻ...
          </p>
        ) : shares.length === 0 ? (
          <div
            style={{ textAlign: "center", padding: "24px 12px" }}
            data-testid="sharing-empty-state"
          >
            <p style={{ margin: "0 0 12px", color: "var(--ws-muted)", fontSize: 13 }}>
              Chưa có liên kết chia sẻ vật tư nào từ ứng dụng này.
            </p>
            {canManageSharing && targetAppOptions.length > 0 && (
              <button
                type="button"
                className="button primary"
                onClick={openCreateModal}
              >
                Tạo chia sẻ đầu tiên
              </button>
            )}
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="data-table" data-testid="shares-table">
              <thead>
                <tr>
                  <th>Ứng dụng đích</th>
                  <th>Vai trò đích</th>
                  <th>Quyền hạn</th>
                  <th>Phạm vi</th>
                  <th>Trạng thái</th>
                  <th>Cập nhật lúc</th>
                  {canManageSharing && <th>Thao tác</th>}
                </tr>
              </thead>
              <tbody>
                {shares.map((share, idx) => {
                  const targetName =
                    appNameMap.get(share.targetApplicationId) ||
                    "Ứng dụng đích";
                  const canWrite =
                    share.allowedActions.includes("write") &&
                    share.writeActions.includes("update_note");
                  const isActive = share.status === "active";

                  return (
                    <tr key={share.id} data-testid={`share-row-${idx}`}>
                      <td>
                        <strong>{targetName}</strong>
                      </td>
                      <td>
                        {share.targetRoles.map((r) => getRoleLabel(r)).join(", ")}
                      </td>
                      <td>
                        {canWrite ? "Xem và sửa ghi chú" : "Chỉ xem"}
                      </td>
                      <td>{share.recordScope.ids.length} vật tư</td>
                      <td>
                        <span
                          className="badge"
                          style={{
                            fontSize: 11,
                            color: isActive
                              ? "var(--ws-success)"
                              : "var(--ws-muted)",
                            borderColor: isActive
                              ? "var(--ws-success)"
                              : "var(--ws-border)",
                          }}
                          data-testid={`share-status-${idx}`}
                        >
                          {isActive ? "Đang chia sẻ" : "Đã thu hồi"}
                        </span>
                      </td>
                      <td style={{ fontSize: 12, color: "var(--ws-muted)" }}>
                        {formatDateTimeVi(share.updatedAt)} · rev {share.revision}
                      </td>
                      {canManageSharing && (
                        <td>
                          {isActive ? (
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                              <button
                                type="button"
                                className="button secondary"
                                style={{ padding: "4px 10px", height: "auto", fontSize: 12 }}
                                onClick={() => openEditModal(share)}
                                data-testid={`btn-edit-share-${idx}`}
                              >
                                Sửa
                              </button>
                              <button
                                type="button"
                                className="button secondary"
                                style={{
                                  padding: "4px 10px",
                                  height: "auto",
                                  fontSize: 12,
                                  color: "var(--ws-danger)",
                                  borderColor: "var(--ws-danger)",
                                }}
                                onClick={() => setRevokingShare(share)}
                                data-testid={`btn-revoke-share-${idx}`}
                              >
                                Thu hồi
                              </button>
                            </div>
                          ) : (
                            <span style={{ fontSize: 12, color: "var(--ws-muted)" }}>
                              —
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Hộp tạo / sửa liên kết chia sẻ */}
      <ConfirmDialog
        isOpen={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={
          editingShare
            ? "Chỉnh sửa liên kết chia sẻ"
            : "Tạo liên kết chia sẻ vật tư"
        }
        description="Chọn ứng dụng đích, danh sách vật tư, vai trò được truy cập và mức quyền phù hợp."
      >
        <div
          style={{ display: "flex", flexDirection: "column", gap: 14 }}
          data-testid="share-editor-form"
        >
          {formError && (
            <div
              className="info-banner"
              role="alert"
              style={{ borderColor: "var(--ws-danger)", margin: 0 }}
              data-testid="share-form-error"
            >
              <span style={{ color: "var(--ws-danger)" }}>{formError}</span>
            </div>
          )}

          {/* 1. Ứng dụng đích */}
          <div>
            <label
              htmlFor="share-target-app"
              style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}
            >
              Ứng dụng đích
            </label>
            <select
              id="share-target-app"
              className="input"
              value={targetAppId}
              onChange={(e) => setTargetAppId(e.target.value)}
              disabled={Boolean(editingShare)}
              style={{ width: "100%" }}
              data-testid="select-target-app"
            >
              <option value="">-- Chọn ứng dụng đích --</option>
              {targetAppOptions.map((app) => (
                <option key={app.appId} value={app.appId}>
                  {app.name}
                </option>
              ))}
            </select>
          </div>

          {/* 2. Chọn vật tư (tìm kiếm + chọn nhiều) */}
          <div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 6,
              }}
            >
              <label
                htmlFor="share-material-search"
                style={{ fontSize: 13, fontWeight: 600 }}
              >
                Vật tư được chia sẻ ({selectedRecordIds.length} đã chọn)
              </label>
            </div>
            <input
              id="share-material-search"
              type="text"
              className="input"
              placeholder="Tìm theo mã SKU hoặc tên vật tư..."
              value={materialSearch}
              onChange={(e) => setMaterialSearch(e.target.value)}
              style={{ width: "100%", marginBottom: 8 }}
              data-testid="input-material-search"
            />
            <div
              style={{
                maxHeight: 170,
                overflowY: "auto",
                border: "1px solid var(--ws-border)",
                borderRadius: 8,
                padding: 8,
                display: "flex",
                flexDirection: "column",
                gap: 6,
                background: "var(--ws-bg-surface-2)",
              }}
              data-testid="material-picker-list"
            >
              {filteredMaterials.length === 0 ? (
                <div style={{ fontSize: 12, color: "var(--ws-muted)", padding: 6 }}>
                  Không tìm thấy vật tư phù hợp.
                </div>
              ) : (
                filteredMaterials.map((m) => {
                  const checked = selectedRecordIds.includes(m.id);
                  return (
                    <label
                      key={m.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        fontSize: 13,
                        cursor: "pointer",
                        padding: "4px 6px",
                        borderRadius: 6,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleMaterial(m.id)}
                        data-testid={`checkbox-material-${m.sku}`}
                      />
                      <span>
                        <strong>{m.sku}</strong> — {m.name} ({m.unit})
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          {/* 3. Vai trò đích */}
          <div>
            <label
              htmlFor="share-target-role-input"
              style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}
            >
              Vai trò đích
            </label>
            <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
              <input
                id="share-target-role-input"
                type="text"
                className="input"
                placeholder="Nhập mã vai trò (ví dụ: sales)..."
                value={roleInput}
                onChange={(e) => setRoleInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addRoleCode(roleInput);
                  }
                }}
                style={{ flex: 1 }}
                data-testid="input-target-role"
              />
              <button
                type="button"
                className="button secondary"
                onClick={() => addRoleCode(roleInput)}
                data-testid="btn-add-target-role"
              >
                Thêm
              </button>
            </div>
            {/* Gợi ý nhanh (lấy từ vai trò của ứng dụng đích, bỏ designer/publisher) */}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
              {suggestedTargetRoles.map((r) => (
                <button
                  key={r.code}
                  type="button"
                  className="button secondary"
                  style={{ fontSize: 11, padding: "2px 8px", height: "auto" }}
                  onClick={() => addRoleCode(r.code)}
                  data-testid={`suggest-role-${r.code}`}
                >
                  + {r.label}
                </button>
              ))}
            </div>
            {/* Danh sách vai trò đã chọn */}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {targetRoles.map((code) => (
                <span
                  key={code}
                  className="badge"
                  style={{
                    fontSize: 12,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                  data-testid={`selected-role-${code}`}
                >
                  {getRoleLabel(code)}
                  <button
                    type="button"
                    onClick={() => removeRoleCode(code)}
                    aria-label={`Gỡ vai trò ${code}`}
                    style={{
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      color: "inherit",
                      padding: 0,
                      fontWeight: 700,
                    }}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>

          {/* 4. Mức quyền */}
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
              Mức quyền
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                <input
                  type="radio"
                  name="share-permission"
                  checked={!allowWriteNote}
                  onChange={() => setAllowWriteNote(false)}
                  data-testid="radio-perm-read"
                />
                <span>Chỉ xem</span>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                <input
                  type="radio"
                  name="share-permission"
                  checked={allowWriteNote}
                  onChange={() => setAllowWriteNote(true)}
                  data-testid="radio-perm-write"
                />
                <span>Xem và sửa ghi chú</span>
              </label>
            </div>
          </div>

          {/* Khung lưu ý cố định về điều kiện ứng dụng đích */}
          <div
            className="info-banner"
            role="note"
            style={{ margin: 0, fontSize: 12 }}
            data-testid="share-target-prereq-notice"
          >
            App đích phải bật chức năng Quản lý vật tư và vai trò đích phải có quyền Vật tư: xem (và Vật tư: sửa ghi chú nếu cho sửa ghi chú). Hệ thống không tự cấp quyền.
          </div>

          {/* Cảnh báo cụ thể khi đọc được định nghĩa app đích nhưng thiếu điều kiện (không chặn lưu) */}
          {targetPrereqWarnings.length > 0 && (
            <div
              className="info-banner"
              role="status"
              style={{
                margin: 0,
                fontSize: 12,
                borderColor: "var(--ws-warning)",
              }}
              data-testid="share-target-prereq-warning"
            >
              <strong style={{ display: "block", marginBottom: 4 }}>
                Cảnh báo điều kiện ở ứng dụng đích (vẫn có thể lưu):
              </strong>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {targetPrereqWarnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Nút hành động */}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
            <button
              type="button"
              className="button secondary"
              onClick={() => setEditorOpen(false)}
            >
              Hủy
            </button>
            <button
              type="button"
              className="button primary"
              onClick={() => void handleSubmitForm()}
              disabled={isSubmitting}
              data-testid="btn-submit-share"
            >
              {isSubmitting
                ? "Đang lưu..."
                : editingShare
                  ? "Lưu thay đổi"
                  : "Tạo chia sẻ"}
            </button>
          </div>
        </div>
      </ConfirmDialog>

      {/* Hộp xác nhận thu hồi chia sẻ */}
      <ConfirmDialog
        isOpen={Boolean(revokingShare)}
        onClose={() => setRevokingShare(null)}
        title="Xác nhận thu hồi chia sẻ"
        description={`Thu hồi liên kết chia sẻ tới "${
          revokingShare
            ? appNameMap.get(revokingShare.targetApplicationId) || "Ứng dụng đích"
            : ""
        }" có hiệu lực ngay lập tức. Ứng dụng đích sẽ không còn đọc hay sửa được các vật tư này.`}
      >
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button
            type="button"
            className="button secondary"
            onClick={() => setRevokingShare(null)}
          >
            Hủy
          </button>
          <button
            type="button"
            className="button primary"
            style={{
              background: "var(--ws-danger)",
              borderColor: "var(--ws-danger)",
            }}
            onClick={() => void handleConfirmRevoke()}
            disabled={isRevoking}
            data-testid="btn-confirm-revoke-share"
          >
            {isRevoking ? "Đang thu hồi..." : "Xác nhận thu hồi"}
          </button>
        </div>
      </ConfirmDialog>
    </div>
  );
}
