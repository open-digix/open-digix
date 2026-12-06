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
import {
  assignAppMemberRoleAction,
  listAppRolesAndMembersAction,
  revokeAppMemberRoleAction,
} from "../../lib/app-members/actions";
import type {
  AppMembershipItem,
  AppRoleItem,
} from "../../lib/app-members/types";
import { getRoleLabel } from "../../lib/tenant/types";
import ConfirmDialog from "../common/ConfirmDialog";

export interface MembersTabProps {
  appId: string;
  appName: string;
  currentMembershipId?: string;
  onJumpToRolesTab?: () => void;
}

function resolveRoleDisplayName(
  code: string,
  roleMap: Map<string, AppRoleItem>,
): string {
  const known = getRoleLabel(code);
  if (known && known !== code) return known;
  const fromApi = roleMap.get(code)?.name;
  if (fromApi && fromApi !== code) return fromApi;
  return code;
}

export default function MembersTab({
  appId,
  appName,
  currentMembershipId,
  onJumpToRolesTab,
}: MembersTabProps) {
  const [roles, setRoles] = useState<AppRoleItem[]>([]);
  const [memberships, setMemberships] = useState<AppMembershipItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  // Hộp gán vai trò
  const [assignTarget, setAssignTarget] = useState<AppMembershipItem | null>(
    null,
  );
  const [selectedRoleCode, setSelectedRoleCode] = useState("");
  const [isAssigning, setIsAssigning] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);

  // Hộp xác nhận gỡ vai trò
  const [revokeTarget, setRevokeTarget] = useState<{
    member: AppMembershipItem;
    roleCode: string;
  } | null>(null);
  const [isRevoking, setIsRevoking] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listAppRolesAndMembersAction(appId);
      if (!res.ok) {
        setError(
          res.error ||
            "Không thể tải danh sách thành viên và vai trò của ứng dụng.",
        );
        setRoles([]);
        setMemberships([]);
      } else {
        setRoles(res.roles ?? []);
        setMemberships(res.memberships ?? []);
      }
    } catch {
      setError("Không thể kết nối máy chủ để tải danh sách thành viên.");
    } finally {
      setLoading(false);
    }
  }, [appId]);

  useEffect(() => {
    let active = true;
    listAppRolesAndMembersAction(appId)
      .then((res) => {
        if (!active) return;
        if (!res.ok) {
          setError(
            res.error ||
              "Không thể tải danh sách thành viên và vai trò của ứng dụng.",
          );
          setRoles([]);
          setMemberships([]);
        } else {
          setRoles(res.roles ?? []);
          setMemberships(res.memberships ?? []);
        }
      })
      .catch(() => {
        if (active) {
          setError("Không thể kết nối máy chủ để tải danh sách thành viên.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [appId]);

  const roleMap = useMemo(
    () => new Map(roles.map((r) => [r.code, r])),
    [roles],
  );

  const businessRoles = useMemo(
    () => roles.filter((r) => !r.isSystem),
    [roles],
  );
  const systemRoles = useMemo(
    () => roles.filter((r) => r.isSystem),
    [roles],
  );

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return memberships;
    return memberships.filter(
      (m) =>
        (m.name || "").toLowerCase().includes(q) ||
        (m.email || "").toLowerCase().includes(q),
    );
  }, [memberships, search]);

  const openAssignModal = (member: AppMembershipItem) => {
    setAssignTarget(member);
    setAssignError(null);
    setSuccessMsg(null);
    // Ưu tiên chọn vai trò nghiệp vụ chưa gán, sau đó tới vai trò hệ thống chưa gán
    const ordered = [...businessRoles, ...systemRoles];
    const firstAvailable = ordered.find((r) => !member.roles.includes(r.code));
    setSelectedRoleCode(firstAvailable?.code || "");
  };

  const handleConfirmAssign = async () => {
    if (!assignTarget || !selectedRoleCode || isAssigning) return;
    setIsAssigning(true);
    setAssignError(null);
    setError(null);
    setSuccessMsg(null);

    try {
      const res = await assignAppMemberRoleAction(
        appId,
        assignTarget.membershipId,
        selectedRoleCode,
      );
      if (!res.ok) {
        setAssignError(res.error || "Không thể gán vai trò cho thành viên.");
        return;
      }
      const roleLabel = resolveRoleDisplayName(selectedRoleCode, roleMap);
      const memberName = assignTarget.name || assignTarget.email || "thành viên";
      setAssignTarget(null);
      setSuccessMsg(`Đã gán vai trò "${roleLabel}" cho ${memberName}.`);
      await loadData();
    } catch {
      setAssignError("Không thể kết nối máy chủ để gán vai trò.");
    } finally {
      setIsAssigning(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget || isRevoking) return;
    setIsRevoking(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const res = await revokeAppMemberRoleAction(
        appId,
        revokeTarget.member.membershipId,
        revokeTarget.roleCode,
      );
      const roleLabel = resolveRoleDisplayName(revokeTarget.roleCode, roleMap);
      const memberName =
        revokeTarget.member.name || revokeTarget.member.email || "thành viên";
      setRevokeTarget(null);

      if (!res.ok) {
        setError(res.error || "Không thể gỡ vai trò khỏi thành viên.");
        return;
      }
      setSuccessMsg(`Đã gỡ vai trò "${roleLabel}" khỏi ${memberName}.`);
      await loadData();
    } catch {
      setRevokeTarget(null);
      setError("Không thể kết nối máy chủ để gỡ vai trò.");
    } finally {
      setIsRevoking(false);
    }
  };

  const isSelfSystemRoleRevoke = Boolean(
    revokeTarget &&
      currentMembershipId &&
      revokeTarget.member.membershipId === currentMembershipId &&
      (revokeTarget.roleCode === "designer" ||
        revokeTarget.roleCode === "publisher"),
  );

  return (
    <div
      data-testid="members-tab"
      style={{ display: "flex", flexDirection: "column", gap: 16 }}
    >
      {/* Header */}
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
            Thành viên &amp; vai trò của {appName}
          </h2>
          <p style={{ margin: 0, fontSize: 13, color: "var(--ws-muted)" }}>
            Gán vai trò nghiệp vụ hoặc quyền thiết kế cho thành viên trong doanh nghiệp để sử dụng ứng dụng.
          </p>
          <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--ws-muted)" }}>
            Vai trò mới thêm trong bản nháp cần được lưu trước khi gán; quyền chỉ có hiệu lực sau khi xuất bản.
          </p>
        </div>
        <button
          type="button"
          className="button secondary"
          onClick={() => void loadData()}
          disabled={loading}
          data-testid="btn-reload-members"
        >
          {loading ? "Đang tải..." : "Tải lại"}
        </button>
      </div>

      {/* Hướng dẫn khi chưa có vai trò nghiệp vụ (bản nháp chưa có vai trò) */}
      {!loading && !error && businessRoles.length === 0 && (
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
          data-testid="members-no-business-roles-notice"
        >
          <span style={{ fontSize: 13 }}>
            <strong>Chưa có vai trò nghiệp vụ nào.</strong>{" "}
            Thêm vai trò ở thẻ Vai trò rồi lưu bản nháp để có thể gán cho thành viên.
          </span>
          {onJumpToRolesTab && (
            <button
              type="button"
              className="button primary"
              onClick={onJumpToRolesTab}
              data-testid="btn-jump-to-roles-from-members"
            >
              Đi tới thẻ Vai trò
            </button>
          )}
        </div>
      )}

      {/* Thành công / Lỗi */}
      {successMsg && (
        <div
          className="info-banner"
          role="status"
          style={{ borderColor: "var(--ws-success)" }}
          data-testid="members-success-banner"
        >
          <span style={{ color: "var(--ws-success)" }}>{successMsg}</span>
        </div>
      )}
      {error && (
        <div
          className="info-banner"
          role="alert"
          style={{ borderColor: "var(--ws-danger)" }}
          data-testid="members-error-banner"
        >
          <span style={{ color: "var(--ws-danger)" }}>{error}</span>
        </div>
      )}

      {/* Thanh tìm kiếm + bảng thành viên */}
      <section className="panel" style={{ padding: 18 }}>
        <div style={{ marginBottom: 14 }}>
          <label
            htmlFor="members-search-input"
            style={{
              display: "block",
              fontSize: 13,
              fontWeight: 600,
              marginBottom: 6,
            }}
          >
            Tìm thành viên
          </label>
          <input
            id="members-search-input"
            type="text"
            className="input"
            placeholder="Tìm theo tên hoặc email thành viên..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: "100%", maxWidth: 420 }}
            data-testid="members-search-input"
          />
        </div>

        {loading ? (
          <p style={{ margin: 0, fontSize: 13, color: "var(--ws-muted)" }}>
            Đang tải danh sách thành viên...
          </p>
        ) : filteredMembers.length === 0 ? (
          <div
            style={{ textAlign: "center", padding: "24px 12px" }}
            data-testid="members-empty-state"
          >
            <p style={{ margin: 0, color: "var(--ws-muted)", fontSize: 13 }}>
              Không tìm thấy thành viên phù hợp.
            </p>
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="data-table" data-testid="members-table">
              <thead>
                <tr>
                  <th>Thành viên</th>
                  <th>Email</th>
                  <th>Vai trò ứng dụng</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredMembers.map((member, idx) => {
                  const isSelf =
                    Boolean(currentMembershipId) &&
                    member.membershipId === currentMembershipId;
                  return (
                    <tr
                      key={member.membershipId}
                      data-testid={`member-row-${idx}`}
                    >
                      <td>
                        <strong>{member.name || "Chưa cập nhật tên"}</strong>
                        {isSelf && (
                          <span
                            className="badge"
                            style={{ marginLeft: 6, fontSize: 10 }}
                          >
                            Bạn
                          </span>
                        )}
                      </td>
                      <td style={{ fontSize: 13, color: "var(--ws-muted)" }}>
                        {member.email || "—"}
                      </td>
                      <td>
                        {member.roles.length === 0 ? (
                          <span
                            style={{ fontSize: 12, color: "var(--ws-muted)" }}
                          >
                            Chưa có vai trò
                          </span>
                        ) : (
                          <div
                            style={{
                              display: "flex",
                              flexWrap: "wrap",
                              gap: 6,
                            }}
                          >
                            {member.roles.map((code) => {
                              const label = resolveRoleDisplayName(
                                code,
                                roleMap,
                              );
                              return (
                                <span
                                  key={code}
                                  className="badge"
                                  style={{
                                    fontSize: 12,
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 6,
                                  }}
                                  data-testid={`member-role-badge-${idx}-${code}`}
                                >
                                  <span>{label}</span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevokeTarget({ member, roleCode: code })
                                    }
                                    aria-label={`Gỡ vai trò ${label} khỏi ${member.name || member.email || "thành viên"}`}
                                    style={{
                                      background: "none",
                                      border: "none",
                                      cursor: "pointer",
                                      color: "inherit",
                                      padding: 0,
                                      fontWeight: 700,
                                    }}
                                    data-testid={`btn-revoke-role-${idx}-${code}`}
                                  >
                                    ×
                                  </button>
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="button secondary"
                          style={{
                            padding: "4px 10px",
                            height: "auto",
                            fontSize: 12,
                          }}
                          onClick={() => openAssignModal(member)}
                          disabled={roles.length === 0}
                          data-testid={`btn-open-assign-role-${idx}`}
                        >
                          Gán vai trò
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Hộp gán vai trò */}
      <ConfirmDialog
        isOpen={Boolean(assignTarget)}
        onClose={() => setAssignTarget(null)}
        title="Gán vai trò ứng dụng"
        description={
          assignTarget
            ? `Chọn vai trò cho ${assignTarget.name || assignTarget.email || "thành viên"}.`
            : undefined
        }
      >
        <div
          style={{ display: "flex", flexDirection: "column", gap: 12 }}
          data-testid="assign-role-modal"
        >
          {assignError && (
            <div
              className="info-banner"
              role="alert"
              style={{
                margin: 0,
                borderColor: "var(--ws-danger)",
                color: "var(--ws-danger)",
                fontSize: 13,
              }}
              data-testid="assign-role-error"
            >
              {assignError}
            </div>
          )}

          <div>
            <label
              htmlFor="select-app-role-to-assign"
              style={{
                display: "block",
                fontSize: 13,
                fontWeight: 600,
                marginBottom: 6,
              }}
            >
              Vai trò cần gán
            </label>
            <select
              id="select-app-role-to-assign"
              className="input"
              value={selectedRoleCode}
              onChange={(e) => setSelectedRoleCode(e.target.value)}
              style={{ width: "100%" }}
              data-testid="select-app-role-to-assign"
            >
              <option value="">-- Chọn vai trò --</option>
              {businessRoles.length > 0 && (
                <optgroup label="Vai trò nghiệp vụ">
                  {businessRoles.map((r) => {
                    const already = assignTarget?.roles.includes(r.code);
                    return (
                      <option
                        key={r.code}
                        value={r.code}
                        disabled={Boolean(already)}
                      >
                        {resolveRoleDisplayName(r.code, roleMap)}
                        {already ? " (đã có)" : ""}
                      </option>
                    );
                  })}
                </optgroup>
              )}
              {systemRoles.length > 0 && (
                <optgroup label="Quyền thiết kế">
                  {systemRoles.map((r) => {
                    const already = assignTarget?.roles.includes(r.code);
                    return (
                      <option
                        key={r.code}
                        value={r.code}
                        disabled={Boolean(already)}
                      >
                        {resolveRoleDisplayName(r.code, roleMap)}
                        {already ? " (đã có)" : ""}
                      </option>
                    );
                  })}
                </optgroup>
              )}
            </select>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: 8,
              marginTop: 6,
            }}
          >
            <button
              type="button"
              className="button secondary"
              onClick={() => setAssignTarget(null)}
              disabled={isAssigning}
            >
              Hủy
            </button>
            <button
              type="button"
              className="button primary"
              onClick={() => void handleConfirmAssign()}
              disabled={!selectedRoleCode || isAssigning}
              data-testid="btn-confirm-assign-role"
            >
              {isAssigning ? "Đang gán..." : "Xác nhận gán"}
            </button>
          </div>
        </div>
      </ConfirmDialog>

      {/* Hộp xác nhận gỡ vai trò */}
      <ConfirmDialog
        isOpen={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        title="Xác nhận gỡ vai trò"
        description={
          revokeTarget
            ? `Gỡ vai trò "${resolveRoleDisplayName(revokeTarget.roleCode, roleMap)}" khỏi ${revokeTarget.member.name || revokeTarget.member.email || "thành viên"}?`
            : undefined
        }
      >
        <div
          style={{ display: "flex", flexDirection: "column", gap: 12 }}
          data-testid="revoke-role-dialog"
        >
          {isSelfSystemRoleRevoke && (
            <div
              className="info-banner"
              role="alert"
              style={{
                margin: 0,
                borderColor: "var(--ws-warning)",
                fontSize: 13,
              }}
              data-testid="self-revoke-warning"
            >
              <strong>Cảnh báo:</strong> Bạn đang tự gỡ quyền{" "}
              <strong>
                {resolveRoleDisplayName(revokeTarget!.roleCode, roleMap)}
              </strong>{" "}
              của chính mình. Sau khi gỡ, bạn sẽ mất quyền{" "}
              {revokeTarget!.roleCode === "designer"
                ? "chỉnh sửa bản nháp"
                : "xuất bản và quản lý chia sẻ"}{" "}
              của ứng dụng này.
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button
              type="button"
              className="button secondary"
              onClick={() => setRevokeTarget(null)}
              disabled={isRevoking}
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
              data-testid="btn-confirm-revoke-role"
            >
              {isRevoking ? "Đang gỡ..." : "Xác nhận gỡ"}
            </button>
          </div>
        </div>
      </ConfirmDialog>
    </div>
  );
}
