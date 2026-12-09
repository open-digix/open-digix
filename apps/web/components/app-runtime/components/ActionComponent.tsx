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
import type { NormalizedComponent, DataSource } from "@/lib/app-runtime/types";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { employeeErrorVi } from "@/lib/employees/errors";

export interface ActionComponentProps {
  component: NormalizedComponent;
  dataSource: DataSource;
  onActionCompleted?: () => void;
  appId?: string;
  pageId?: string;
  readOnlyPreview?: boolean;
  currentMembershipId?: string;
  userRoles?: string[];
}

const ACTION_LABELS: Record<string, string> = {
  submit: "Gửi duyệt",
  approve: "Phê duyệt",
  reject: "Từ chối",
  receive: "Nhập kho",
  advance: "Chuyển giai đoạn",
  update_note: "Cập nhật ghi chú",
  update: "Cập nhật thông tin",
  link_account: "Liên kết tài khoản",
  delete: "Xóa mềm",
  restore: "Khôi phục",
  create: "Tạo mới",
};

const RESOURCE_LABELS: Record<string, string> = {
  requests: "yêu cầu mua",
  materials: "vật tư",
  receipts: "phiếu nhập kho",
  stock: "tồn kho",
  customers: "khách hàng",
  contacts: "người liên hệ",
  opportunities: "cơ hội",
  employees: "nhân viên",
};

export default function ActionComponent({
  component,
  dataSource,
  onActionCompleted,
  readOnlyPreview = false,
}: ActionComponentProps) {
  const { resource, featureId, action = "execute", label } = component;
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const actionLabel =
    label ||
    ACTION_LABELS[action] ||
    `Thao tác "${action}" trên ${RESOURCE_LABELS[resource] ?? resource}`;
  const resourceLabel = RESOURCE_LABELS[resource] ?? resource;
  // Thao tác trên từng bản ghi (gửi duyệt, duyệt, nhập kho...) cần chọn bản ghi:
  // với dữ liệu thật, hướng dẫn mở bản ghi trong bảng thay vì nút chạy không có bản ghi.
  const needsRecord = !dataSource.isMock && !action.startsWith("create");

  const handleConfirm = async () => {
    setIsProcessing(true);
    setMessage(null);
    setIsError(false);
    try {
      const idempotencyKey =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `act-${Date.now()}`;

      const res = await dataSource.runAction(
        resource,
        action,
        {},
        {
          idempotencyKey,
          featureId,
        }
      );

      if (res.success) {
        setIsError(false);
        setMessage(resource === "employees" ? "Đã thực hiện thao tác nhân viên." : res.message || `Đã thực hiện "${action}" thành công.`);
        setIsDialogOpen(false);
        onActionCompleted?.();
      } else {
        setIsError(true);
        setMessage(resource === "employees" ? employeeErrorVi(res.code) : res.message || "Không thể thực hiện hành động.");
      }
    } catch (err: unknown) {
      setIsError(true);
      const msg = err instanceof Error ? err.message : "Lỗi không xác định khi thực hiện hành động.";
      setMessage(resource === "employees" ? employeeErrorVi((err as { code?: string }).code) : msg);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div
      className="panel"
      style={{ padding: 20 }}
      data-testid={`action-${component.id}`}
    >
      <div className="action-content">
        <div>
          <h4 style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 600 }}>
            {actionLabel}
          </h4>
          <p style={{ margin: 0, fontSize: 12, color: "var(--ws-muted)" }}>
            {needsRecord
              ? `Bấm vào một ${resourceLabel} trong bảng để mở chi tiết, rồi chọn "${actionLabel}".`
              : `Thao tác trên ${resourceLabel}. Cần xác nhận trước khi hệ thống ghi nhận.`}
          </p>
        </div>

        {message && (
          <div
            role="status"
            className="info-banner"
            style={{
              margin: "8px 0",
              borderColor: isError ? "var(--ws-danger)" : undefined,
            }}
          >
            <span style={{ color: isError ? "var(--ws-danger)" : undefined }}>
              {message}
            </span>
          </div>
        )}

        {!needsRecord && (
          <div>
            <button
              type="button"
              disabled={isProcessing || readOnlyPreview}
              aria-disabled={readOnlyPreview ? "true" : undefined}
              onClick={() => {
                if (!readOnlyPreview) setIsDialogOpen(true);
              }}
              className="button primary"
            >
              {isProcessing
                ? "Đang xử lý..."
                : action === "approve"
                ? "Phê duyệt ngay"
                : action === "advance"
                ? "Chuyển giai đoạn"
                : actionLabel}
            </button>
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={isDialogOpen}
        onClose={() => setIsDialogOpen(false)}
        title="Xác nhận hành động"
        description={`Bạn có chắc chắn muốn thực hiện hành động "${action}" trên dữ liệu "${resource}" không? Thao tác này sẽ ghi nhận trạng thái mới vào hệ thống.`}
      >
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 12, marginTop: 24 }}>
          <button
            type="button"
            onClick={() => setIsDialogOpen(false)}
            disabled={isProcessing}
            className="button secondary"
          >
            Hủy
          </button>
          <button
            type="button"
            data-autofocus="true"
            onClick={handleConfirm}
            disabled={isProcessing}
            className="button primary"
          >
            {isProcessing ? "Đang xử lý..." : "Xác nhận thực hiện"}
          </button>
        </div>
      </ConfirmDialog>
    </div>
  );
}
