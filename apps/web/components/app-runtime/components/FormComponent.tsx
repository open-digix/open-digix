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
import { employeeErrorVi } from "@/lib/employees/errors";
import { formatHttpErrorVi } from "@/lib/api/errors";

export interface FormComponentProps {
  component: NormalizedComponent;
  dataSource: DataSource;
  onActionCompleted?: () => void;
  appId?: string;
  pageId?: string;
  readOnlyPreview?: boolean;
  currentMembershipId?: string;
  userRoles?: string[];
}

interface RequestLineFormItem {
  id: string;
  materialId: string;
  quantity: number | string;
}

function toIsoTimestamp(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export default function FormComponent({
  component,
  dataSource,
  onActionCompleted,
  readOnlyPreview = false,
}: FormComponentProps) {
  const { resource, featureId, action = "create", label } = component;
  const [formData, setFormData] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedbackType, setFeedbackType] = useState<"success" | "error" | "conflict">("success");
  const [activeIdempotencyKey, setActiveIdempotencyKey] = useState<string>("");

  // CRM: Customer options for opportunities
  const [customerOptions, setCustomerOptions] = useState<{ id: string; name: string }[]>([]);
  const [loadingCustomers, setLoadingCustomers] = useState(false);

  // ERP: Material options for request lines
  const [materialOptions, setMaterialOptions] = useState<
    { id: string; sku: string; name: string; unit: string }[]
  >([]);
  const [loadingMaterials, setLoadingMaterials] = useState(false);
  const [requestLines, setRequestLines] = useState<RequestLineFormItem[]>([
    { id: "1", materialId: "", quantity: 1 },
  ]);

  // ERP: Post-creation submit action state
  const [createdRequest, setCreatedRequest] = useState<{
    id: string;
    lockVersion: number;
  } | null>(null);
  const [isSubmittingWorkflow, setIsSubmittingWorkflow] = useState(false);

  const isRequestResource =
    resource === "requests" ||
    resource === "purchase-requests" ||
    resource === "purchase_requests";
  const isEmployeeResource =
    resource === "employees" || featureId === "hr.employees";

  const ACTION_TITLES: Record<string, string> = {
    "requests:create": "Tạo yêu cầu mua",
    "requests:submit": "Gửi yêu cầu mua sắm",
    "materials:create": "Thêm vật tư mới",
    "customers:create": "Thêm khách hàng",
    "contacts:create": "Thêm người liên hệ",
    "contacts:create_contact": "Thêm người liên hệ",
    "opportunities:create": "Tạo cơ hội bán hàng",
    "receipts:receive": "Nhập kho vật tư",
  };
  const actionKey = `${resource}:${action}`;
  const displayTitle = label || ACTION_TITLES[actionKey] || "Biểu mẫu nhập liệu";

  // CRM: Load customer options if creating opportunity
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

  // ERP: Load material options if creating request (dùng chung cho runtime API và xem trước)
  useEffect(() => {
    let isMounted = true;
    if (isRequestResource) {
      dataSource
        .list("materials", { limit: 100 })
        .then((res) => {
          if (!isMounted) return;
          const list = (res.items || []).map((m) => ({
            id: String(m.id || ""),
            sku: String(m.sku || ""),
            name: String(m.name || ""),
            unit: String(m.unit || ""),
          }));
          setMaterialOptions(list);
          if (list.length > 0) {
            setRequestLines([
              { id: "1", materialId: list[0].id, quantity: 1 },
            ]);
          }
        })
        .catch(() => {
          if (isMounted) setMaterialOptions([]);
        })
        .finally(() => {
          if (isMounted) setLoadingMaterials(false);
        });
    }
    return () => {
      isMounted = false;
    };
  }, [isRequestResource, dataSource]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setActiveIdempotencyKey("");
  };

  // ERP request line handlers
  const handleLineChange = (index: number, field: "materialId" | "quantity", value: string) => {
    setRequestLines((prev) => {
      const next = [...prev];
      if (next[index]) {
        next[index] = { ...next[index], [field]: value };
      }
      return next;
    });
  };

  const handleAddLine = () => {
    const defaultMat = materialOptions.find(
      (m) => !requestLines.some((line) => line.materialId === m.id)
    ) || materialOptions[0];
    setRequestLines((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        materialId: defaultMat?.id || "",
        quantity: 1,
      },
    ]);
  };

  const handleRemoveLine = (index: number) => {
    if (requestLines.length <= 1) return;
    setRequestLines((prev) => prev.filter((_, i) => i !== index));
  };

  // Immediate workflow submit after request created
  const handleImmediateSubmitWorkflow = async () => {
    if (!createdRequest || isSubmittingWorkflow) return;
    setIsSubmittingWorkflow(true);
    setFeedback(null);

    const idempotencyKey =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `sub-wf-${Date.now()}`;

    try {
      const res = await dataSource.runAction(
        "requests",
        "submit",
        {
          id: createdRequest.id,
          expectedVersion: createdRequest.lockVersion,
        },
        {
          idempotencyKey,
          expectedVersion: createdRequest.lockVersion,
        }
      );

      if (res.success) {
        setFeedbackType("success");
        setFeedback("Đã gửi duyệt yêu cầu mua sắm thành công!");
        setCreatedRequest(null);
        onActionCompleted?.();
      } else {
        setFeedbackType("error");
        setFeedback(res.message || "Không thể gửi duyệt yêu cầu.");
      }
    } catch (err: unknown) {
      setFeedbackType("error");
      setFeedback(err instanceof Error ? err.message : "Lỗi khi gửi duyệt.");
    } finally {
      setIsSubmittingWorkflow(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFeedback(null);
    setCreatedRequest(null);

    // Keep same idempotencyKey on retry; generate new key on first submit
    const key =
      activeIdempotencyKey ||
      (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `sub-${Date.now()}`);
    setActiveIdempotencyKey(key);

    try {
      let payload: Record<string, unknown> = { ...formData };

      // ERP: Custom payload for Requests (dùng chung cho runtime API và xem trước)
      if (isRequestResource) {
        if (requestLines.length === 0) {
          setFeedbackType("error");
          setFeedback("Vui lòng thêm ít nhất một dòng vật tư.");
          setIsSubmitting(false);
          return;
        }

        // Validate duplicates
        const selectedMatIds = requestLines.map((l) => l.materialId).filter(Boolean);
        const uniqueMatIds = new Set(selectedMatIds);
        if (uniqueMatIds.size < selectedMatIds.length) {
          setFeedbackType("error");
          setFeedback("Không được chọn trùng vật tư giữa các dòng. Vui lòng gộp số lượng vào một dòng.");
          setIsSubmitting(false);
          return;
        }

        // Validate quantities
        for (const line of requestLines) {
          if (!line.materialId) {
            setFeedbackType("error");
            setFeedback("Vui lòng chọn vật tư cho tất cả các dòng.");
            setIsSubmitting(false);
            return;
          }
          const q = Number(line.quantity);
          if (Number.isNaN(q) || q <= 0 || !Number.isInteger(q)) {
            setFeedbackType("error");
            setFeedback("Số lượng vật tư phải là số nguyên dương lớn hơn 0.");
            setIsSubmitting(false);
            return;
          }
        }

        payload = {
          lines: requestLines.map((l) => {
            const mat = materialOptions.find((m) => m.id === l.materialId);
            return {
              materialId: l.materialId,
              quantity: Math.floor(Number(l.quantity)),
              sku: mat?.sku,
              name: mat?.name,
              unit: mat?.unit,
            };
          }),
        };
      } else if (resource === "materials") {
        if (!formData.sku?.trim() || !formData.name?.trim() || !formData.unit?.trim()) {
          setFeedbackType("error");
          setFeedback("Vui lòng nhập đầy đủ Mã SKU, Tên vật tư và Đơn vị tính.");
          setIsSubmitting(false);
          return;
        }
        payload = {
          sku: formData.sku.trim(),
          name: formData.name.trim(),
          unit: formData.unit.trim(),
          ...(formData.note?.trim() ? { note: formData.note.trim() } : {}),
        };
      } else if (isEmployeeResource) {
        const employeeCode = formData.employeeCode?.trim() || "";
        const fullName = formData.fullName?.trim() || "";
        const effectiveFrom = toIsoTimestamp(formData.effectiveFrom || "");
        const effectiveTo = formData.effectiveTo
          ? toIsoTimestamp(formData.effectiveTo)
          : null;

        if (!employeeCode || !fullName || !effectiveFrom) {
          setFeedbackType("error");
          setFeedback("Vui lòng nhập mã nhân viên, họ tên và ngày bắt đầu hiệu lực.");
          setIsSubmitting(false);
          return;
        }
        if (formData.effectiveTo && !effectiveTo) {
          setFeedbackType("error");
          setFeedback("Ngày kết thúc hiệu lực không hợp lệ.");
          setIsSubmitting(false);
          return;
        }

        payload = {
          employeeCode,
          fullName,
          workEmail: formData.workEmail?.trim() || null,
          workPhone: formData.workPhone?.trim() || null,
          departmentRef: formData.departmentRef?.trim() || null,
          positionRef: formData.positionRef?.trim() || null,
          approverMembershipId: formData.approverMembershipId?.trim() || null,
          employmentStatus: formData.employmentStatus || "active",
          effectiveFrom,
          effectiveTo,
        };
      }

      const res = await dataSource.submit(resource, action, payload, {
        idempotencyKey: key,
        featureId,
        parentId: formData.customerId || formData.parentId,
      });

      if (res.success) {
        setFeedbackType("success");
        setFormData({});
        setActiveIdempotencyKey("");

        // If request created in API mode, offer immediate submission for approval
        const resData = (res.data || res) as Record<string, unknown>;
        const createdId = String(resData.id || "");
        const lockVer = Number(resData.lockVersion ?? resData.lock_version ?? 1);

        if (isRequestResource && createdId) {
          setCreatedRequest({ id: createdId, lockVersion: lockVer });
          setFeedback("Đã tạo yêu cầu mua ở trạng thái Nháp thành công.");
          if (materialOptions.length > 0) {
            setRequestLines([{ id: "1", materialId: materialOptions[0].id, quantity: 1 }]);
          }
        } else {
          setFeedback(isEmployeeResource ? "Đã tạo hồ sơ nhân viên." : res.message || "Đã lưu bản ghi thành công.");
        }

        onActionCompleted?.();
      } else {
        if (res.status && res.status >= 400 && res.status < 500) {
          setActiveIdempotencyKey("");
        }
        if (
          res.status === 409 ||
          res.code === "CUSTOMER_CODE_EXISTS" ||
          res.code === "MATERIAL_SKU_TAKEN" ||
          res.code === "PURCHASE_REQUEST_ALREADY_EXISTS"
        ) {
          setFeedbackType("conflict");
        } else {
          setFeedbackType("error");
        }
        setFeedback(
          isEmployeeResource
            ? employeeErrorVi(res.code)
            : res.code === "MATERIAL_SKU_TAKEN"
              ? "Mã SKU đã tồn tại trong ứng dụng này."
              : formatHttpErrorVi(res, "Lỗi khi lưu bản ghi."),
        );
      }
    } catch (err: unknown) {
      setFeedbackType("error");
      setFeedback(
        isEmployeeResource
          ? employeeErrorVi((err as { code?: string }).code)
          : (err as { code?: string }).code === "MATERIAL_SKU_TAKEN"
            ? "Mã SKU đã tồn tại trong ứng dụng này."
            : formatHttpErrorVi(err, "Lỗi không xác định khi lưu."),
      );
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
          data-testid="form-feedback-banner"
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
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
            {createdRequest && (
              <button
                type="button"
                disabled={isSubmittingWorkflow}
                onClick={handleImmediateSubmitWorkflow}
                className="button primary"
                style={{ padding: "4px 12px", height: "auto", fontSize: 13 }}
                data-testid="btn-submit-workflow-now"
              >
                {isSubmittingWorkflow ? "Đang gửi duyệt..." : "Gửi duyệt yêu cầu này ngay"}
              </button>
            )}
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {/* Resource: Requests (hợp đồng B07, dùng chung cho runtime API và xem trước) */}
        {isRequestResource && (
          <>
            <div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: "var(--ws-text)" }}>
                  Danh mục vật tư đề xuất *
                </label>
                <button
                  type="button"
                  onClick={handleAddLine}
                  className="button secondary"
                  style={{ padding: "4px 10px", fontSize: 12, height: "auto" }}
                >
                  + Thêm dòng vật tư
                </button>
              </div>

              {loadingMaterials ? (
                <p style={{ margin: 0, fontSize: 13, color: "var(--ws-muted)" }}>
                  Đang tải danh mục vật tư...
                </p>
              ) : materialOptions.length === 0 ? (
                <div className="info-banner" style={{ margin: 0 }}>
                  Chưa có vật tư nào trong hệ thống. Vui lòng tạo vật tư ở danh mục vật tư trước.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {requestLines.map((line, idx) => (
                    <div
                      key={line.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        flexWrap: "wrap",
                        padding: 10,
                        background: "var(--ws-bg-surface-2)",
                        borderRadius: 6,
                        border: "1px solid var(--ws-border)",
                      }}
                    >
                      <div style={{ flex: "2 1 200px" }}>
                        <label
                          htmlFor={`mat-sel-${line.id}`}
                          style={{ display: "block", fontSize: 11, color: "var(--ws-muted)", marginBottom: 2 }}
                        >
                          Vật tư #{idx + 1}
                        </label>
                        <select
                          id={`mat-sel-${line.id}`}
                          value={line.materialId}
                          onChange={(e) => handleLineChange(idx, "materialId", e.target.value)}
                          className="select"
                          style={{ width: "100%", height: 36 }}
                          required
                        >
                          {materialOptions.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.sku} - {m.name} ({m.unit})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div style={{ flex: "1 1 100px" }}>
                        <label
                          htmlFor={`qty-inp-${line.id}`}
                          style={{ display: "block", fontSize: 11, color: "var(--ws-muted)", marginBottom: 2 }}
                        >
                          Số lượng
                        </label>
                        <input
                          id={`qty-inp-${line.id}`}
                          type="number"
                          min="1"
                          step="1"
                          required
                          value={line.quantity}
                          onChange={(e) => handleLineChange(idx, "quantity", e.target.value)}
                          className="input"
                          style={{ width: "100%", height: 36 }}
                        />
                      </div>

                      {requestLines.length > 1 && (
                        <div style={{ alignSelf: "flex-end" }}>
                          <button
                            type="button"
                            onClick={() => handleRemoveLine(idx)}
                            className="button secondary"
                            title="Xóa dòng"
                            style={{
                              height: 36,
                              padding: "0 10px",
                              color: "var(--ws-danger)",
                              borderColor: "var(--ws-border)",
                            }}
                          >
                            Xóa
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {/* Resource: Materials */}
        {resource === "materials" && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
              <div>
                <label htmlFor="mat-sku" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Mã SKU vật tư *
                </label>
                <input
                  id="mat-sku"
                  type="text"
                  name="sku"
                  required
                  value={formData.sku || ""}
                  onChange={handleChange}
                  placeholder="Ví dụ: VT-STEEL-01..."
                  className="input"
                />
              </div>
              <div>
                <label htmlFor="mat-name" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Tên vật tư *
                </label>
                <input
                  id="mat-name"
                  type="text"
                  name="name"
                  required
                  value={formData.name || ""}
                  onChange={handleChange}
                  placeholder="Ví dụ: Thép cuộn Ø8..."
                  className="input"
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
              <div>
                <label htmlFor="mat-unit" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Đơn vị tính *
                </label>
                <input
                  id="mat-unit"
                  type="text"
                  name="unit"
                  required
                  value={formData.unit || ""}
                  onChange={handleChange}
                  placeholder="Ví dụ: kg, cuộn, cây, mét..."
                  className="input"
                />
              </div>
              <div>
                <label htmlFor="mat-note" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Ghi chú (tùy chọn)
                </label>
                <input
                  id="mat-note"
                  type="text"
                  name="note"
                  value={formData.note || ""}
                  onChange={handleChange}
                  placeholder="Ví dụ: Quy cách tiêu chuẩn ASTM..."
                  className="input"
                />
              </div>
            </div>
          </>
        )}

        {/* Resource: Customers */}
        {resource === "customers" && (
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
        )}

        {/* Resource: Contacts */}
        {resource === "contacts" && (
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
                    placeholder={loadingCustomers ? "Đang tải khách hàng..." : "Nhập hoặc chọn khách hàng..."}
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
                  placeholder="Nhập người phụ trách (nếu có)..."
                  className="input"
                />
              </div>
            </div>
          </>
        )}

        {/* HR: Employee creation contract */}
        {isEmployeeResource && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
              <div>
                <label htmlFor="employee-code" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Mã nhân viên *
                </label>
                <input id="employee-code" type="text" name="employeeCode" required value={formData.employeeCode || ""} onChange={handleChange} placeholder="Ví dụ: NV-001" className="input" />
              </div>
              <div>
                <label htmlFor="employee-full-name" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Họ và tên *
                </label>
                <input id="employee-full-name" type="text" name="fullName" required value={formData.fullName || ""} onChange={handleChange} placeholder="Nguyễn Văn A" className="input" />
              </div>
              <div>
                <label htmlFor="employee-email" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Email công việc
                </label>
                <input id="employee-email" type="email" name="workEmail" value={formData.workEmail || ""} onChange={handleChange} placeholder="email@congty.vn" className="input" />
              </div>
              <div>
                <label htmlFor="employee-phone" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Số điện thoại
                </label>
                <input id="employee-phone" type="tel" name="workPhone" value={formData.workPhone || ""} onChange={handleChange} placeholder="090..." className="input" />
              </div>
              <div>
                <label htmlFor="employee-department" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Phòng ban
                </label>
                <input id="employee-department" type="text" name="departmentRef" value={formData.departmentRef || ""} onChange={handleChange} placeholder="Ví dụ: Kế toán" className="input" />
              </div>
              <div>
                <label htmlFor="employee-position" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Chức vụ
                </label>
                <input id="employee-position" type="text" name="positionRef" value={formData.positionRef || ""} onChange={handleChange} placeholder="Ví dụ: Nhân viên" className="input" />
              </div>
              <div>
                <label htmlFor="employee-status" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Trạng thái
                </label>
                <select id="employee-status" name="employmentStatus" value={formData.employmentStatus || "active"} onChange={handleChange} className="select" style={{ width: "100%", height: 38 }}>
                  <option value="active">Đang làm việc</option>
                  <option value="on_leave">Tạm nghỉ</option>
                  <option value="suspended">Tạm dừng</option>
                  <option value="terminated">Đã nghỉ việc</option>
                </select>
              </div>
              <div>
                <label htmlFor="employee-effective-from" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Hiệu lực từ *
                </label>
                <input id="employee-effective-from" type="datetime-local" name="effectiveFrom" required value={formData.effectiveFrom || ""} onChange={handleChange} className="input" />
              </div>
              <div>
                <label htmlFor="employee-effective-to" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                  Hiệu lực đến
                </label>
                <input id="employee-effective-to" type="datetime-local" name="effectiveTo" value={formData.effectiveTo || ""} onChange={handleChange} className="input" />
              </div>
            </div>
            <p style={{ margin: 0, fontSize: 12, color: "var(--ws-muted)" }}>
              Có thể liên kết tài khoản và người duyệt sau khi tạo hồ sơ trong màn hình chi tiết nhân viên.
            </p>
          </>
        )}

        {/* Fallback for other resources */}
        {resource !== "requests" &&
          resource !== "materials" &&
          resource !== "customers" &&
          resource !== "contacts" &&
          resource !== "opportunities" &&
          !isEmployeeResource && (
            <div>
              <label htmlFor="misc-name" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ws-muted)", marginBottom: 4 }}>
                Thông tin bản ghi *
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
            disabled={isSubmitting || readOnlyPreview}
            aria-disabled={readOnlyPreview ? "true" : undefined}
            className="button primary"
          >
            {isSubmitting ? "Đang gửi..." : isRequestResource ? "Lưu bản nháp" : "Lưu dữ liệu"}
          </button>
        </div>
      </form>
    </div>
  );
}
