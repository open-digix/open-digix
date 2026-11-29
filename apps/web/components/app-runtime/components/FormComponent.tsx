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

import React, { useState, useEffect } from "react";
import type { NormalizedComponent, DataSource } from "@/lib/app-runtime/types";

export interface FormComponentProps {
  component: NormalizedComponent;
  dataSource: DataSource;
  onActionCompleted?: () => void;
  appId?: string;
  pageId?: string;
}

export default function FormComponent({
  component,
  dataSource,
  onActionCompleted,
}: FormComponentProps) {
  const { resource, featureId, action = "create", label } = component;
  const [formData, setFormData] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedbackType, setFeedbackType] = useState<"success" | "error" | "conflict">("success");
  const [activeIdempotencyKey, setActiveIdempotencyKey] = useState<string>("");

  // Customer options for opportunities
  const [customerOptions, setCustomerOptions] = useState<{ id: string; name: string }[]>([]);
  const [loadingCustomers, setLoadingCustomers] = useState(false);

  const ACTION_TITLES: Record<string, string> = {
    "requests:create": "Tạo yêu cầu mua",
    "requests:submit": "Gửi yêu cầu mua",
    "materials:create": "Thêm vật tư mới",
    "customers:create": "Thêm khách hàng",
    "contacts:create": "Thêm người liên hệ",
    "contacts:create_contact": "Thêm người liên hệ",
    "opportunities:create": "Tạo cơ hội bán hàng",
    "receipts:receive": "Nhập kho vật tư",
  };
  const actionKey = `${resource}:${action}`;
  const displayTitle = label || ACTION_TITLES[actionKey] || "Biểu mẫu nhập liệu";

  // Load customer options if creating opportunity
  useEffect(() => {
    let isMounted = true;
    if (resource === "opportunities") {
      dataSource
        .list("customers", { limit: 50, featureId: "crm.customers" })
        .then((res) => {
          if (!isMounted) return;
          const list = (res.items || []).map((c) => ({
            id: String(c.id || ""),
            name: String(c.name || c.customer_code || c.customerCode || c.id || ""),
          }));
          setCustomerOptions(list);
          setFormData((prev) => (prev.customerId ? prev : { ...prev, customerId: list[0]?.id || "" }));
        })
        .catch(() => {
          if (isMounted) setCustomerOptions([]);
        })
        .finally(() => {
          if (isMounted) setLoadingCustomers(false);
        });
    }
    return () => {
      isMounted = false;
    };
  }, [resource, dataSource]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFeedback(null);

    // Keep same idempotencyKey on retry; generate new key on first submit
    const key =
      activeIdempotencyKey ||
      (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `sub-${Date.now()}`);
    setActiveIdempotencyKey(key);

    try {
      const res = await dataSource.submit(resource, action, formData, {
        idempotencyKey: key,
        featureId,
        parentId: formData.customerId || formData.parentId,
      });

      if (res.success) {
        setFeedbackType("success");
        setFeedback(res.message || "Đã lưu bản ghi thành công.");
        setFormData({});
        setActiveIdempotencyKey(""); // Reset idempotency key for next new record
        onActionCompleted?.();
      } else {
        if (res.status === 409 || res.code === "CUSTOMER_CODE_EXISTS") {
          setFeedbackType("conflict");
        } else {
          setFeedbackType("error");
        }
        setFeedback(res.message || "Lỗi khi lưu bản ghi.");
      }
    } catch (err: unknown) {
      setFeedbackType("error");
      const msg = err instanceof Error ? err.message : "Lỗi không xác định khi lưu.";
      setFeedback(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="panel"
      style={{ padding: 20 }}
      data-testid={`form-${component.id}`}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
        <h4 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
          {displayTitle}
        </h4>
      </div>

      {feedback && (
        <div
          role="alert"
          className="info-banner"
          style={{
            marginBottom: 16,
            borderColor:
              feedbackType === "error"
                ? "var(--ws-danger)"
                : feedbackType === "conflict"
                ? "var(--ws-warning)"
                : undefined,
          }}
        >
          <span
            style={{
              color:
                feedbackType === "error"
                  ? "var(--ws-danger)"
                  : feedbackType === "conflict"
                  ? "var(--ws-warning)"
                  : undefined,
              fontWeight: 500,
            }}
          >
            {feedback}
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {/* Resource: Requests */}
        {resource === "requests" && (
          <>
            <div>
              <label htmlFor="req-title" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                Tiêu đề yêu cầu mua *
              </label>
              <input
                id="req-title"
                type="text"
                name="title"
                required
                value={formData.title || ""}
                onChange={handleChange}
                placeholder="Ví dụ: Mua vật tư đợt 2 DA..."
                className="input"
              />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
              <div>
                <label htmlFor="req-requester" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Người đề xuất *
                </label>
                <input
                  id="req-requester"
                  type="text"
                  name="requester"
                  required
                  value={formData.requester || ""}
                  onChange={handleChange}
                  placeholder="Họ và tên..."
                  className="input"
                />
              </div>
              <div>
                <label htmlFor="req-total" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Dự toán ước tính (VNĐ)
                </label>
                <input
                  id="req-total"
                  type="number"
                  name="totalEstimated"
                  value={formData.totalEstimated || ""}
                  onChange={handleChange}
                  placeholder="Ví dụ: 25000000"
                  className="input"
                />
              </div>
            </div>
          </>
        )}

        {/* Resource: Customers */}
        {resource === "customers" && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
              <div>
                <label htmlFor="cust-code" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Mã khách hàng *
                </label>
                <input
                  id="cust-code"
                  type="text"
                  name="code"
                  required
                  value={formData.code || ""}
                  onChange={handleChange}
                  placeholder="Ví dụ: KH-001..."
                  className="input"
                />
              </div>
              <div>
                <label htmlFor="cust-name" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Tên doanh nghiệp *
                </label>
                <input
                  id="cust-name"
                  type="text"
                  name="name"
                  required
                  value={formData.name || ""}
                  onChange={handleChange}
                  placeholder="Tên công ty/khách hàng..."
                  className="input"
                />
              </div>
            </div>
          </>
        )}

        {/* Resource: Contacts */}
        {resource === "contacts" && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
              <div>
                <label htmlFor="ct-name" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Tên người liên hệ *
                </label>
                <input
                  id="ct-name"
                  type="text"
                  name="name"
                  required
                  value={formData.name || ""}
                  onChange={handleChange}
                  placeholder="Họ và tên..."
                  className="input"
                />
              </div>
              <div>
                <label htmlFor="ct-email" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Email
                </label>
                <input
                  id="ct-email"
                  type="email"
                  name="email"
                  value={formData.email || ""}
                  onChange={handleChange}
                  placeholder="email@example.com..."
                  className="input"
                />
              </div>
            </div>
          </>
        )}

        {/* Resource: Opportunities */}
        {resource === "opportunities" && (
          <>
            <div>
              <label htmlFor="opp-title" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                Tên cơ hội bán hàng *
              </label>
              <input
                id="opp-title"
                type="text"
                name="name"
                required
                value={formData.name || ""}
                onChange={handleChange}
                placeholder="Ví dụ: Cung cấp vật tư hoàn thiện DA..."
                className="input"
              />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
              <div>
                <label htmlFor="opp-cust-id" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Chọn khách hàng *
                </label>
                {customerOptions.length > 0 ? (
                  <select
                    id="opp-cust-id"
                    name="customerId"
                    required
                    value={formData.customerId || ""}
                    onChange={handleChange}
                    className="select"
                    style={{ width: "100%", height: 38 }}
                  >
                    {customerOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="opp-cust-id"
                    type="text"
                    name="customerId"
                    required
                    value={formData.customerId || ""}
                    onChange={handleChange}
                    placeholder={loadingCustomers ? "Đang tải khách hàng..." : "Mã UUID khách hàng..."}
                    className="input"
                  />
                )}
              </div>
              <div>
                <label htmlFor="opp-assignee" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Mã người phụ trách (tùy chọn)
                </label>
                <input
                  id="opp-assignee"
                  type="text"
                  name="assigneeId"
                  value={formData.assigneeId || ""}
                  onChange={handleChange}
                  placeholder="UUID thành viên phụ trách (nếu có)..."
                  className="input"
                />
              </div>
            </div>
          </>
        )}

        {/* Fallback for other resources */}
        {resource !== "requests" &&
          resource !== "customers" &&
          resource !== "contacts" &&
          resource !== "opportunities" && (
            <div>
              <label htmlFor="misc-name" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                Thông tin bản ghi ({resource}) *
              </label>
              <input
                id="misc-name"
                type="text"
                name="name"
                required
                value={formData.name || ""}
                onChange={handleChange}
                placeholder="Nhập thông tin..."
                className="input"
              />
            </div>
          )}

        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
          <button
            type="submit"
            disabled={isSubmitting}
            className="button primary"
          >
            {isSubmitting ? "Đang gửi..." : "Lưu dữ liệu"}
          </button>
        </div>
      </form>
    </div>
  );
}
