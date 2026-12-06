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

import React, { useState } from "react";
import type { AppDraftRole } from "../../lib/app-config/types";
import { getRoleLabel } from "../../lib/tenant/types";

export interface RoleVisibilityPickerProps {
  /** Câu hỏi hiển thị, vd. "Ai được thấy trang này?" */
  title: string;
  roles: readonly AppDraftRole[];
  /** Giá trị đang lưu (`visibleToRoles`), undefined = không giới hạn. */
  value: readonly string[] | undefined;
  visibilityMode?: "all" | "custom";
  /** Nhãn của lựa chọn mặc định, vd. "Tất cả vai trò". */
  allLabel: string;
  /** Đang ở lựa chọn mặc định hay không. */
  isAll: boolean;
  /** Giá trị lưu khi chọn lựa chọn mặc định. */
  allValue: string[] | undefined;
  /** Vai trò không chọn được và lý do (vd. chưa có quyền). */
  disabledReason?: (roleId: string) => string | undefined;
  /** Vai trò thực sự thấy được, để tóm tắt cho người dùng. */
  effectiveRoleIds: readonly string[];
  /** Khi không vai trò nào thấy được: nói rõ sai ở đâu và sửa thế nào. */
  emptyReason?: string;
  canEdit: boolean;
  issueField: string;
  hasError?: boolean;
  onChange: (next: string[] | undefined, mode?: "all" | "custom") => void;
}

/**
 * Chọn vai trò được thấy trang / thành phần, dạng 2 lựa chọn rõ ràng thay cho
 * "bỏ trống = tất cả", kèm dòng tóm tắt ai đang thấy.
 */
export default function RoleVisibilityPicker({
  title,
  roles,
  value,
  visibilityMode,
  allLabel,
  isAll,
  allValue,
  disabledReason,
  effectiveRoleIds,
  emptyReason,
  canEdit,
  issueField,
  hasError,
  onChange,
}: RoleVisibilityPickerProps) {
  // Người dùng vừa bấm "Chỉ vai trò được chọn" nhưng danh sách vẫn trùng mặc định
  const [forcedCustomIssueField, setForcedCustomIssueField] = useState<string | null>(null);
  const custom =
    visibilityMode === "custom" ||
    (visibilityMode !== "all" && (forcedCustomIssueField === issueField || !isAll));
  const name = `vis-${issueField}`;

  if (roles.length === 0) {
    return (
      <div style={{ fontSize: 12, color: "var(--ws-muted)" }} data-issue-field={issueField}>
        {title} Chưa khai báo vai trò, mọi người đều thấy. Thêm vai trò ở thẻ Vai trò.
      </div>
    );
  }

  const toggle = (roleId: string) => {
    const cur = value ?? [];
    const next = cur.includes(roleId) ? cur.filter((r) => r !== roleId) : [...cur, roleId];
    onChange(next);
  };

  return (
    <div
      data-issue-field={issueField}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 6,
        width: "100%",
      }}
    >
      <div
        style={{
          fontSize: 12,
          fontWeight: 700,
          color: hasError ? "var(--ws-danger)" : undefined,
        }}
      >
        {title}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 14, fontSize: 12 }}>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <input
            type="radio"
            name={name}
            disabled={!canEdit}
            checked={!custom}
            onChange={() => {
              setForcedCustomIssueField(null);
              onChange(allValue, "all");
            }}
          />
          {allLabel}
        </label>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <input
            type="radio"
            name={name}
            disabled={!canEdit}
            checked={custom}
            onChange={() => {
              setForcedCustomIssueField(issueField);
              onChange([...effectiveRoleIds], "custom");
            }}
          />
          Chỉ các vai trò tôi chọn
        </label>
      </div>

      {custom && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {roles.map((r) => {
            const checked = Boolean(value?.includes(r.id)) && !disabledReason?.(r.id);
            const isLastChecked = checked && (value ?? []).length === 1;
            const reason =
              disabledReason?.(r.id) ??
              (isLastChecked
                ? "Cần giữ ít nhất 1 vai trò. Muốn mọi vai trò thấy thì chọn lựa chọn phía trên."
                : undefined);
            return (
              <label
                key={r.id}
                title={reason}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 12,
                  padding: "2px 8px",
                  borderRadius: 6,
                  border: "1px solid var(--ws-border)",
                  opacity: reason && !checked ? 0.5 : 1,
                }}
              >
                <input
                  type="checkbox"
                  disabled={!canEdit || Boolean(reason)}
                  checked={checked}
                  onChange={() => toggle(r.id)}
                />
                {getRoleLabel(r.id)}
              </label>
            );
          })}
        </div>
      )}

      <div
        style={{
          fontSize: 12,
          color: effectiveRoleIds.length === 0 ? "var(--ws-danger)" : "var(--ws-muted)",
        }}
        data-testid={`${issueField}-summary`}
      >
        {effectiveRoleIds.length === 0
          ? emptyReason ?? "Chưa chọn vai trò nào."
          : `Đang hiện cho: ${effectiveRoleIds.map((id) => getRoleLabel(id)).join(", ")}`}
      </div>
    </div>
  );
}
