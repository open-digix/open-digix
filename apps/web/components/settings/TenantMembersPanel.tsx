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
  createTenantMemberAction,
  listTenantMembersAction,
  resetTenantMemberPasswordAction,
  updateTenantMemberStatusAction,
} from "../../lib/tenant-members/actions";
import {
  suggestUsernameFromEmail,
  TENANT_MEMBER_STATUS_LABELS,
  validateCreateTenantMember,
  type CreateTenantMemberInput,
  type TenantMemberItem,
} from "../../lib/tenant-members/types";
import { getRoleLabel } from "../../lib/tenant/types";
import ConfirmDialog from "../common/ConfirmDialog";

export interface TenantMembersPanelProps {
  currentMembershipId?: string | null;
  isMockMode?: boolean;
}

type PendingAction =
  | { kind: "suspended" | "active" | "removed"; member: TenantMemberItem }
  | { kind: "reset"; member: TenantMemberItem };

interface CredentialNotice {
  title: string;
  memberLabel: string;
  username?: string;
  temporaryPassword: string;
}

const EMPTY_FORM: CreateTenantMemberInput = {
  lastName: "",
  firstName: "",
  email: "",
  username: "",
  role: "member",
};

const labelStyle: React.CSSProperties = {
  display: "block",
  fontSize: 13,
  fontWeight: 600,
  marginBottom: 6,
};
const fieldErrorStyle: React.CSSProperties = {
  margin: "4px 0 0",
  fontSize: 12,
  color: "var(--ws-danger)",
};
const smallButton: React.CSSProperties = {
  padding: "4px 10px",
  height: "auto",
  fontSize: 12,
};

function memberLabel(member: TenantMemberItem): string {
  return member.name || member.email || "thành viên";
}

function actionCopy(action: PendingAction): {
  title: string;
  description: string;
  confirm: string;
  danger: boolean;
} {
  const who = memberLabel(action.member);
  switch (action.kind) {
    case "suspended":
      return {
        title: "Tạm khóa thành viên",
        description: `${who} sẽ không vào được doanh nghiệp này cho tới khi được mở khóa. Vai trò ứng dụng vẫn được giữ.`,
        confirm: "Tạm khóa",
        danger: true,
      };
    case "active":
      return {
        title: "Mở khóa thành viên",
        description: `${who} sẽ đăng nhập và dùng lại doanh nghiệp này với vai trò cũ.`,
        confirm: "Mở khóa",
        danger: false,
      };
    case "removed":
      return {
        title: "Gỡ thành viên khỏi doanh nghiệp",
        description: `${who} sẽ mất quyền truy cập doanh nghiệp này. Thao tác không hoàn tác được từ màn hình này.`,
        confirm: "Gỡ thành viên",
        danger: true,
      };
    case "reset":
      return {
        title: "Đặt lại mật khẩu",
        description: `Tạo mật khẩu tạm mới cho ${who}. Mật khẩu cũ hết hiệu lực; người dùng phải đổi mật khẩu ở lần đăng nhập kế tiếp.`,
        confirm: "Đặt lại mật khẩu",
        danger: false,
      };
  }
}

export default function TenantMembersPanel({
  currentMembershipId,
  isMockMode = false,
}: TenantMembersPanelProps) {
  const [members, setMembers] = useState<TenantMemberItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [form, setForm] = useState<CreateTenantMemberInput>(EMPTY_FORM);
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof CreateTenantMemberInput, string>>
  >({});
  const [addError, setAddError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const [pending, setPending] = useState<PendingAction | null>(null);
  const [isApplying, setIsApplying] = useState(false);

  const [credential, setCredential] = useState<CredentialNotice | null>(null);
  const [copied, setCopied] = useState(false);

  const applyList = useCallback(
    (res: Awaited<ReturnType<typeof listTenantMembersAction>>) => {
      if (!res.ok) {
        setError(
          res.error || "Không thể tải danh sách thành viên doanh nghiệp.",
        );
        setMembers([]);
      } else {
        setMembers(res.data ?? []);
      }
    },
    [],
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      applyList(await listTenantMembersAction());
    } catch {
      setError("Không thể kết nối máy chủ để tải danh sách thành viên.");
    } finally {
      setLoading(false);
    }
  }, [applyList]);

  useEffect(() => {
    let active = true;
    listTenantMembersAction()
      .then((res) => {
        if (active) applyList(res);
      })
      .catch(() => {
        if (active)
          setError("Không thể kết nối máy chủ để tải danh sách thành viên.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyList]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        (m.name || "").toLowerCase().includes(q) ||
        (m.email || "").toLowerCase().includes(q),
    );
  }, [members, search]);

  const activeCount = members.filter((m) => m.status === "active").length;

  const openAdd = () => {
    setForm(EMPTY_FORM);
    setUsernameTouched(false);
    setFieldErrors({});
    setAddError(null);
    setSuccessMsg(null);
    setIsAddOpen(true);
  };

  const updateField = (key: keyof CreateTenantMemberInput, value: string) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value } as CreateTenantMemberInput;
      if (key === "email" && !usernameTouched) {
        next.username = suggestUsernameFromEmail(value);
      }
      return next;
    });
    setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const handleCreate = async () => {
    if (isCreating) return;
    const issues = validateCreateTenantMember(form);
    if (Object.keys(issues).length > 0) {
      setFieldErrors(issues);
      return;
    }
    setIsCreating(true);
    setAddError(null);
    try {
      const res = await createTenantMemberAction(form);
      if (!res.ok || !res.data) {
        setFieldErrors(res.fieldErrors ?? {});
        setAddError(res.error || "Không thể thêm thành viên.");
        return;
      }
      setIsAddOpen(false);
      setCopied(false);
      setCredential({
        title: "Đã thêm thành viên",
        memberLabel:
          res.data.member.name || res.data.member.email || "Thành viên mới",
        username: res.data.username,
        temporaryPassword: res.data.temporaryPassword,
      });
      await loadData();
    } catch {
      setAddError("Không thể kết nối máy chủ để thêm thành viên.");
    } finally {
      setIsCreating(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!pending || isApplying) return;
    const action = pending;
    setIsApplying(true);
    setError(null);
    setSuccessMsg(null);
    try {
      if (action.kind === "reset") {
        const res = await resetTenantMemberPasswordAction(
          action.member.membershipId,
        );
        setPending(null);
        if (!res.ok || !res.data) {
          setError(res.error || "Không thể đặt lại mật khẩu.");
          return;
        }
        setCopied(false);
        setCredential({
          title: "Đã đặt lại mật khẩu",
          memberLabel: memberLabel(action.member),
          temporaryPassword: res.data.temporaryPassword,
        });
        return;
      }
      const res = await updateTenantMemberStatusAction(
        action.member.membershipId,
        action.kind,
      );
      setPending(null);
      if (!res.ok) {
        setError(res.error || "Không thể cập nhật trạng thái thành viên.");
        return;
      }
      const verb =
        action.kind === "suspended"
          ? "Đã tạm khóa"
          : action.kind === "active"
            ? "Đã mở khóa"
            : "Đã gỡ";
      setSuccessMsg(`${verb} ${memberLabel(action.member)}.`);
      await loadData();
    } catch {
      setPending(null);
      setError("Không thể kết nối máy chủ để thực hiện thao tác.");
    } finally {
      setIsApplying(false);
    }
  };

  const copyPassword = async () => {
    if (!credential) return;
    try {
      await navigator.clipboard.writeText(credential.temporaryPassword);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const closeCredential = () => {
    // Xóa mật khẩu tạm khỏi bộ nhớ giao diện ngay khi đóng.
    setCredential(null);
    setCopied(false);
  };

  const pendingCopy = pending ? actionCopy(pending) : null;

  return (
    <section
      className="panel"
      data-testid="tenant-members-panel"
      style={{ maxWidth: 1040 }}
    >
      <div className="panel-head">
        <div>
          <h2>Thành viên doanh nghiệp</h2>
          <p>
            Thêm người dùng mới với mật khẩu tạm, tạm khóa, gỡ hoặc đặt lại mật
            khẩu. Gán vai trò ứng dụng ở thẻ Thành viên của từng ứng dụng.
            {isMockMode ? " (Dữ liệu MẪU THỬ)" : ""}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className="button secondary"
            onClick={() => void loadData()}
            disabled={loading}
            data-testid="btn-reload-tenant-members"
          >
            {loading ? "Đang tải..." : "Tải lại"}
          </button>
          <button
            type="button"
            className="button primary"
            onClick={openAdd}
            data-testid="btn-open-add-member"
          >
            Thêm thành viên
          </button>
        </div>
      </div>

      <div
        className="panel-body"
        style={{ display: "flex", flexDirection: "column", gap: 14 }}
      >
        {successMsg && (
          <div
            className="info-banner"
            role="status"
            style={{ borderColor: "var(--ws-success)", margin: 0 }}
            data-testid="tenant-members-success"
          >
            <span style={{ color: "var(--ws-success)" }}>{successMsg}</span>
          </div>
        )}
        {error && (
          <div
            className="info-banner"
            role="alert"
            style={{ borderColor: "var(--ws-danger)", margin: 0 }}
            data-testid="tenant-members-error"
          >
            <span style={{ color: "var(--ws-danger)" }}>{error}</span>
          </div>
        )}

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 12,
            alignItems: "end",
            justifyContent: "space-between",
          }}
        >
          <div style={{ flex: "1 1 280px", maxWidth: 420 }}>
            <label htmlFor="tenant-members-search" style={labelStyle}>
              Tìm thành viên
            </label>
            <input
              id="tenant-members-search"
              type="text"
              className="input"
              placeholder="Tìm theo tên hoặc email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ width: "100%" }}
              data-testid="tenant-members-search"
            />
          </div>
          {!loading && (
            <small
              style={{ color: "var(--ws-muted)" }}
              data-testid="tenant-members-count"
            >
              {activeCount} đang hoạt động / {members.length} thành viên
            </small>
          )}
        </div>

        {loading ? (
          <p style={{ margin: 0, fontSize: 13, color: "var(--ws-muted)" }}>
            Đang tải danh sách thành viên...
          </p>
        ) : filtered.length === 0 ? (
          <p
            style={{
              margin: 0,
              fontSize: 13,
              color: "var(--ws-muted)",
              textAlign: "center",
              padding: "20px 0",
            }}
            data-testid="tenant-members-empty"
          >
            {members.length === 0 && !error
              ? "Chưa có thành viên nào."
              : "Không tìm thấy thành viên phù hợp."}
          </p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="data-table" data-testid="tenant-members-table">
              <thead>
                <tr>
                  <th>Thành viên</th>
                  <th>Email</th>
                  <th>Vai trò doanh nghiệp</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((member, idx) => {
                  const isSelf =
                    Boolean(currentMembershipId) &&
                    member.membershipId === currentMembershipId;
                  const tenantRoles = member.roles.length
                    ? member.roles.map(getRoleLabel)
                    : ["Thành viên"];
                  return (
                    <tr
                      key={member.membershipId}
                      data-testid={`tenant-member-row-${idx}`}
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
                        <div
                          style={{ display: "flex", flexWrap: "wrap", gap: 6 }}
                        >
                          {tenantRoles.map((label) => (
                            <span
                              key={label}
                              className="badge"
                              style={{ fontSize: 12 }}
                            >
                              {label}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td>
                        <span
                          className="status"
                          style={{
                            color:
                              member.status === "active"
                                ? "var(--ws-success)"
                                : "var(--ws-warning)",
                          }}
                          data-testid={`tenant-member-status-${idx}`}
                        >
                          {TENANT_MEMBER_STATUS_LABELS[member.status] ??
                            member.status}
                        </span>
                      </td>
                      <td>
                        {isSelf ? (
                          <small style={{ color: "var(--ws-muted)" }}>
                            Đổi mật khẩu ở menu tài khoản
                          </small>
                        ) : (
                          <div
                            style={{
                              display: "flex",
                              flexWrap: "wrap",
                              gap: 6,
                            }}
                          >
                            {member.status === "active" ? (
                              <button
                                type="button"
                                className="button secondary"
                                style={smallButton}
                                onClick={() =>
                                  setPending({ kind: "suspended", member })
                                }
                                data-testid={`btn-suspend-member-${idx}`}
                              >
                                Tạm khóa
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="button secondary"
                                style={smallButton}
                                onClick={() =>
                                  setPending({ kind: "active", member })
                                }
                                data-testid={`btn-activate-member-${idx}`}
                              >
                                Mở khóa
                              </button>
                            )}
                            <button
                              type="button"
                              className="button secondary"
                              style={smallButton}
                              onClick={() =>
                                setPending({ kind: "reset", member })
                              }
                              data-testid={`btn-reset-password-${idx}`}
                            >
                              Đặt lại mật khẩu
                            </button>
                            <button
                              type="button"
                              className="button secondary"
                              style={{
                                ...smallButton,
                                color: "var(--ws-danger)",
                              }}
                              onClick={() =>
                                setPending({ kind: "removed", member })
                              }
                              data-testid={`btn-remove-member-${idx}`}
                            >
                              Gỡ
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Hộp thêm thành viên */}
      <ConfirmDialog
        isOpen={isAddOpen}
        onClose={() => {
          if (!isCreating) setIsAddOpen(false);
        }}
        title="Thêm thành viên"
        description="Hệ thống tạo tài khoản với mật khẩu tạm. Người dùng phải đổi mật khẩu ở lần đăng nhập đầu."
        maxWidth={520}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleCreate();
          }}
          style={{ display: "flex", flexDirection: "column", gap: 12 }}
          data-testid="add-member-form"
          noValidate
        >
          {addError && (
            <div
              className="info-banner"
              role="alert"
              style={{
                margin: 0,
                borderColor: "var(--ws-danger)",
                color: "var(--ws-danger)",
                fontSize: 13,
              }}
              data-testid="add-member-error"
            >
              {addError}
            </div>
          )}
          <div
            style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}
          >
            <div>
              <label htmlFor="add-member-last-name" style={labelStyle}>
                Họ và tên đệm
              </label>
              <input
                id="add-member-last-name"
                className="input"
                value={form.lastName}
                onChange={(e) => updateField("lastName", e.target.value)}
                autoComplete="off"
                style={{ width: "100%" }}
                aria-invalid={Boolean(fieldErrors.lastName)}
              />
              {fieldErrors.lastName && (
                <p style={fieldErrorStyle}>{fieldErrors.lastName}</p>
              )}
            </div>
            <div>
              <label htmlFor="add-member-first-name" style={labelStyle}>
                Tên
              </label>
              <input
                id="add-member-first-name"
                className="input"
                value={form.firstName}
                onChange={(e) => updateField("firstName", e.target.value)}
                autoComplete="off"
                style={{ width: "100%" }}
                aria-invalid={Boolean(fieldErrors.firstName)}
              />
              {fieldErrors.firstName && (
                <p style={fieldErrorStyle}>{fieldErrors.firstName}</p>
              )}
            </div>
          </div>
          <div>
            <label htmlFor="add-member-email" style={labelStyle}>
              Email
            </label>
            <input
              id="add-member-email"
              type="email"
              className="input"
              value={form.email}
              onChange={(e) => updateField("email", e.target.value)}
              autoComplete="off"
              style={{ width: "100%" }}
              aria-invalid={Boolean(fieldErrors.email)}
            />
            {fieldErrors.email && (
              <p style={fieldErrorStyle}>{fieldErrors.email}</p>
            )}
          </div>
          <div>
            <label htmlFor="add-member-username" style={labelStyle}>
              Tên đăng nhập
            </label>
            <input
              id="add-member-username"
              className="input"
              value={form.username}
              onChange={(e) => {
                setUsernameTouched(true);
                updateField("username", e.target.value.toLowerCase());
              }}
              autoComplete="off"
              style={{ width: "100%" }}
              aria-invalid={Boolean(fieldErrors.username)}
            />
            {fieldErrors.username ? (
              <p style={fieldErrorStyle}>{fieldErrors.username}</p>
            ) : (
              <p
                style={{
                  margin: "4px 0 0",
                  fontSize: 12,
                  color: "var(--ws-muted)",
                }}
              >
                Tự gợi ý từ email; dùng để đăng nhập cùng với email.
              </p>
            )}
          </div>
          <div>
            <label htmlFor="add-member-role" style={labelStyle}>
              Vai trò doanh nghiệp
            </label>
            <select
              id="add-member-role"
              className="input"
              value={form.role}
              onChange={(e) => updateField("role", e.target.value)}
              style={{ width: "100%" }}
            >
              <option value="member">Thành viên</option>
              <option value="tenant_admin">Quản trị doanh nghiệp</option>
            </select>
          </div>
          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: 8,
              marginTop: 4,
            }}
          >
            <button
              type="button"
              className="button secondary"
              onClick={() => setIsAddOpen(false)}
              disabled={isCreating}
            >
              Hủy
            </button>
            <button
              type="submit"
              className="button primary"
              disabled={isCreating}
              data-testid="btn-submit-add-member"
            >
              {isCreating ? "Đang tạo..." : "Tạo tài khoản"}
            </button>
          </div>
        </form>
      </ConfirmDialog>

      {/* Hộp xác nhận khóa / mở / gỡ / đặt lại */}
      <ConfirmDialog
        isOpen={Boolean(pending)}
        onClose={() => {
          if (!isApplying) setPending(null);
        }}
        title={pendingCopy?.title ?? ""}
        description={pendingCopy?.description}
      >
        <div
          style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}
          data-testid="member-action-dialog"
        >
          <button
            type="button"
            className="button secondary"
            onClick={() => setPending(null)}
            disabled={isApplying}
          >
            Hủy
          </button>
          <button
            type="button"
            className="button primary"
            style={
              pendingCopy?.danger
                ? {
                    background: "var(--ws-danger)",
                    borderColor: "var(--ws-danger)",
                  }
                : undefined
            }
            onClick={() => void handleConfirmAction()}
            disabled={isApplying}
            data-testid="btn-confirm-member-action"
          >
            {isApplying ? "Đang xử lý..." : pendingCopy?.confirm}
          </button>
        </div>
      </ConfirmDialog>

      {/* Hộp hiện mật khẩu tạm một lần */}
      <ConfirmDialog
        isOpen={Boolean(credential)}
        onClose={closeCredential}
        title={credential?.title ?? ""}
        description={
          credential
            ? `Gửi thông tin này cho ${credential.memberLabel} qua kênh riêng. Mật khẩu tạm chỉ hiện một lần.`
            : undefined
        }
      >
        {credential && (
          <div
            style={{ display: "flex", flexDirection: "column", gap: 12 }}
            data-testid="temporary-password-dialog"
          >
            {credential.username && (
              <div>
                <span style={labelStyle}>Tên đăng nhập</span>
                <code data-testid="temporary-username">
                  {credential.username}
                </code>
              </div>
            )}
            <div>
              <span style={labelStyle}>Mật khẩu tạm</span>
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  alignItems: "center",
                  flexWrap: "wrap",
                }}
              >
                <code
                  style={{
                    fontSize: 15,
                    padding: "6px 10px",
                    border: "1px solid var(--ws-border, #ccc)",
                    borderRadius: 6,
                    userSelect: "all",
                  }}
                  data-testid="temporary-password-value"
                >
                  {credential.temporaryPassword}
                </code>
                <button
                  type="button"
                  className="button secondary"
                  style={smallButton}
                  onClick={() => void copyPassword()}
                  data-testid="btn-copy-temporary-password"
                >
                  {copied ? "Đã sao chép" : "Sao chép"}
                </button>
              </div>
            </div>
            <div
              className="info-banner"
              role="note"
              style={{
                margin: 0,
                fontSize: 13,
                borderColor: "var(--ws-warning)",
              }}
            >
              Người dùng đăng nhập bằng mật khẩu này, sau đó hệ thống bắt đặt
              mật khẩu mới (tối thiểu 8 ký tự). Không gửi mật khẩu qua nhóm chat
              chung.
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                className="button primary"
                onClick={closeCredential}
                data-testid="btn-close-temporary-password"
              >
                Đã lưu, đóng
              </button>
            </div>
          </div>
        )}
      </ConfirmDialog>
    </section>
  );
}
