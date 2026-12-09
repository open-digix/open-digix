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

import { formatVndAmount } from "../../../lib/payroll/format";
import { formatResourceLabel } from "../../../lib/app-config/feature-labels";
import React, { useCallback, useEffect, useRef, useState, useMemo } from "react";
import Link from "next/link";
import type { NormalizedComponent, DataSource } from "@/lib/app-runtime/types";
import { employeeErrorVi } from "@/lib/employees/errors";
import { formatHttpErrorVi } from "@/lib/api/errors";
import { subscribeEmployeeRecordsChanged } from "@/lib/employees/records-changed";
import {
  COLUMN_LABELS,
  EMPLOYEE_STATUS_LABELS,
  formatDateVi,
  renderMembershipText,
  getMaterialsSummary,
  formatRuntimeIdentifier,
  formatRuntimeRecordTitle,
  formatRuntimeRoleVi,
  formatRuntimeStatusVi,
} from "@/lib/app-runtime/display";

export interface TableComponentProps {
  component: NormalizedComponent;
  dataSource: DataSource;
  onActionCompleted?: () => void;
  appId?: string;
  pageId?: string;
  readOnlyPreview?: boolean;
  currentMembershipId?: string;
  userRoles?: string[];
}

const PAYROLL_STATUS_LABELS: Record<string, string> = {
  open: "Đang mở",
  closed: "Đã chốt",
  draft: "Bản nháp",
  approved: "Đã duyệt",
};

export default function TableComponent({
  component,
  dataSource,
  appId,
  pageId,
  readOnlyPreview = false,
  currentMembershipId,
}: TableComponentProps) {
  const { resource, featureId, label } = component;
  const [items, setItems] = useState<Record<string, unknown>[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [importRefreshNotice, setImportRefreshNotice] = useState<string | null>(null);
  const loadRequestRef = useRef(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [now] = useState(() => Date.now());
  const [materialsMap, setMaterialsMap] = useState<Record<string, string>>({});

  const isRequestResource =
    resource === "requests" ||
    resource === "purchase-requests" ||
    resource === "purchase_requests";

  const isTaskResource =
    resource === "workflow_tasks" ||
    resource === "workflow-tasks" ||
    resource === "tasks";

  useEffect(() => {
    let isMounted = true;
    if (isRequestResource) {
      dataSource
        .list("materials", { limit: 100 })
        .then((res) => {
          if (!isMounted) return;
          const map: Record<string, string> = {};
          for (const item of res.items || []) {
            if (item.id) {
              map[String(item.id)] = String(item.name || item.sku || "");
            }
          }
          setMaterialsMap(map);
        })
        .catch(() => {});
    }
    return () => {
      isMounted = false;
    };
  }, [dataSource, isRequestResource]);

  const RESOURCE_TITLES: Record<string, string> = {
    materials: "Danh sách vật tư",
    requests: "Danh sách yêu cầu mua",
    receipts: "Danh sách phiếu nhập kho",
    stock: "Tồn kho vật tư",
    customers: "Danh sách khách hàng",
    opportunities: "Danh sách cơ hội bán hàng",
    deals: "Danh sách cơ hội bán hàng",
    contacts: "Danh sách người liên hệ",
    workflow_tasks: "Nhiệm vụ công việc cần xử lý",
    "workflow-tasks": "Nhiệm vụ công việc cần xử lý",
    tasks: "Nhiệm vụ công việc cần xử lý",
    periods: "Danh sách kỳ lương",
    rules: "Danh sách bộ quy tắc lương",
    payslips: "Phiếu lương của tôi",
  };
  const displayTitle =
    label ||
    RESOURCE_TITLES[resource] ||
    `Danh sách ${formatResourceLabel(resource).toLowerCase()}`;

  const renderStatusPill = (val: unknown) => {
    const s = String(val).toLowerCase();
    if (s === "pending" || s === "submitted") {
      return <span className="app-badge draft">Chờ duyệt</span>;
    }
    if (s === "draft") {
      return <span className="app-badge draft">Nháp</span>;
    }
    if (s === "approved") {
      return <span className="app-badge published">Đã duyệt</span>;
    }
    if (s === "rejected") {
      return (
        <span
          className="app-badge"
          style={{
            background: "var(--ws-bg-danger-soft)",
            color: "var(--ws-danger)",
            border: "1px solid var(--ws-border-danger-soft, var(--ws-border))",
          }}
        >
          Từ chối
        </span>
      );
    }
    if (s === "active") {
      return <span className="app-badge published">Hoạt động</span>;
    }
    if (s === "lead") {
      return <span className="app-badge draft">Tiềm năng</span>;
    }
    if (s === "new") {
      return <span className="app-badge draft">Mới</span>;
    }
    if (s === "qualified") {
      return <span className="app-badge draft">Đã xác định</span>;
    }
    if (s === "proposal") {
      return <span className="app-badge draft">Đề xuất</span>;
    }
    if (s === "won" || s === "closed_won") {
      return <span className="app-badge published">Thắng</span>;
    }
    if (s === "negotiation") {
      return <span className="app-badge draft">Đàm phán</span>;
    }
    if (s === "qualification") {
      return <span className="app-badge draft">Đánh giá</span>;
    }
    return <span className="app-badge draft">{formatRuntimeStatusVi(val)}</span>;
  };

  const formatDate = (val: unknown): string => {
    if (!val) return "—";
    try {
      const d = new Date(String(val));
      if (Number.isNaN(d.getTime())) return String(val);
      const day = String(d.getDate()).padStart(2, "0");
      const month = String(d.getMonth() + 1).padStart(2, "0");
      const year = d.getFullYear();
      return `${day}/${month}/${year}`;
    } catch {
      return String(val);
    }
  };

  const renderMembershipCell = (val: unknown, row?: Record<string, unknown>) => {
    const explicitName =
      row &&
      (row.requesterName ||
        row.createdByName ||
        row.requesterDisplayName ||
        row.createdByDisplayName ||
        row.actorName ||
        row.memberName);
    if (typeof explicitName === "string" && explicitName.trim()) {
      return (
        <span style={{ fontSize: 13, color: "var(--ws-text)" }}>
          {explicitName.trim()}
        </span>
      );
    }
    if (!val) return "—";
    const text = renderMembershipText(val, currentMembershipId);
    if (text === "Bạn") {
      return (
        <span
          className="badge"
          style={{
            fontWeight: 700,
            background: "var(--ws-bg-soft)",
            color: "var(--ws-accent)",
            border: "1px solid var(--ws-border)",
          }}
        >
          Bạn
        </span>
      );
    }
    return (
      <span
        title={String(val)}
        style={{ fontSize: 13, color: "var(--ws-text)" }}
      >
        {text}
      </span>
    );
  };

  const loadFirstPage = useCallback(async (): Promise<boolean> => {
    const requestId = ++loadRequestRef.current;
    const queryParams: Record<string, unknown> = {
      limit: 10,
      featureId,
    };
    if (statusFilter) {
      queryParams.status = statusFilter;
    }
    try {
      const res = await dataSource.list(resource, queryParams);
      if (requestId !== loadRequestRef.current) return false;
      setItems(res.items || []);
      setNextCursor(res.nextCursor || undefined);
      setLoadError(null);
      return true;
    } catch (err: unknown) {
      if (requestId === loadRequestRef.current) {
        const statusErr = (err as { status?: number }).status ?? 500;
        const errCode = (err as { code?: string }).code;
        setLoadError(
          statusErr === 403
            ? "Bạn không có quyền truy cập danh sách này."
            : resource === "employees"
              ? employeeErrorVi(
                  errCode,
                  formatHttpErrorVi(err, "Không thể tải danh sách nhân viên."),
                )
              : formatHttpErrorVi(err, "Lỗi tải dữ liệu từ máy chủ."),
        );
      }
      return false;
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false);
    }
  }, [dataSource, resource, featureId, statusFilter]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) return loadFirstPage();
    });
    return () => {
      active = false;
      loadRequestRef.current += 1;
    };
  }, [loadFirstPage]);

  useEffect(() => {
    const employeeResource = featureId === "hr.employees" ||
      ["employees", "employee", "employee_records", "employee-records"].includes(resource);
    if (!appId || readOnlyPreview || !employeeResource) return;
    return subscribeEmployeeRecordsChanged((detail) => {
      if (detail.appId !== appId) return;
      setLoading(true);
      setLoadError(null);
      void loadFirstPage().then((updated) => {
        if (updated) {
          setImportRefreshNotice(
            (detail.created
              ? `Đã thêm ${detail.created} nhân viên. Danh sách đã cập nhật.`
              : "Danh sách nhân viên đã cập nhật.") +
            (searchTerm || statusFilter
              ? detail.created
                ? " Bộ lọc hiện tại có thể ẩn nhân viên mới."
                : " Bộ lọc hiện tại có thể ẩn thay đổi."
              : "")
          );
        }
      });
    });
  }, [appId, readOnlyPreview, resource, featureId, loadFirstPage, searchTerm, statusFilter]);

  const handleReload = () => {
    setImportRefreshNotice(null);
    setLoading(true);
    setLoadError(null);
    void loadFirstPage();
  };

  const handleLoadMore = async () => {
    if (!nextCursor || loading) return;
    const requestId = loadRequestRef.current;
    setLoading(true);
    try {
      const queryParams: Record<string, unknown> = {
        limit: 10,
        cursor: nextCursor,
        featureId,
      };
      if (statusFilter) {
        queryParams.status = statusFilter;
      }
      const res = await dataSource.list(resource, queryParams);
      if (requestId !== loadRequestRef.current) return;
      setItems((prev) => [...prev, ...(res.items || [])]);
      setNextCursor(res.nextCursor || undefined);
    } catch (err) {
      console.error("Lỗi tải thêm:", err);
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false);
    }
  };

  // Client search and sorting
  const processedItems = useMemo(() => {
    const result = [...items];

    // For tasks: sort overdue to top
    if (isTaskResource) {
      result.sort((a, b) => {
        const dueA = a.dueAt || a.due_at;
        const dueB = b.dueAt || b.due_at;
        const isOverdueA = dueA && new Date(String(dueA)).getTime() < now;
        const isOverdueB = dueB && new Date(String(dueB)).getTime() < now;
        if (isOverdueA && !isOverdueB) return -1;
        if (!isOverdueA && isOverdueB) return 1;
        return 0;
      });
    }

    if (!searchTerm) return result;
    return result.filter((item) => {
      const str = JSON.stringify(item).toLowerCase();
      return str.includes(searchTerm.toLowerCase());
    });
  }, [items, isTaskResource, now, searchTerm]);

  // Determine columns
  const rawKeys = useMemo(
    () => (items.length > 0 ? Object.keys(items[0]) : []),
    [items]
  );
  const isPayrollResource =
    resource === "periods" || resource === "rules" || resource === "payslips";
  // Published drafts created before the employee catalog was normalized may
  // carry an alias (or no feature id) even though the API returns the
  // employee contract. Detect that shape as a safe presentation fallback.
  const isEmployeeResource =
    resource === "employees" ||
    resource === "employee" ||
    resource === "employee_records" ||
    resource === "employee-records" ||
    featureId === "hr.employees" ||
    rawKeys.includes("employeeCode") ||
    rawKeys.includes("employee_code") ||
    rawKeys.includes("fullName") ||
    rawKeys.includes("full_name");
  const hasCodeOrSku = useMemo(
    () =>
      rawKeys.includes("code") ||
      rawKeys.includes("customer_code") ||
      rawKeys.includes("sku") ||
      rawKeys.includes("businessRecordId"),
    [rawKeys]
  );

  const columns = useMemo(() => {
    if (isRequestResource) {
      return [
        "businessRecordId",
        "materialsSummary",
        "requesterMembershipId",
        "status",
        "createdAt",
      ];
    }
    if (resource === "materials") {
      if (component.zone === "side") {
        const sideCols = ["sku", "name", "unit"];
        if (rawKeys.includes("stock")) {
          sideCols.push("stock");
        }
        return sideCols.filter((c) => rawKeys.includes(c));
      }
      const matCols = ["sku", "name", "unit", "createdByMembershipId", "lockVersion"];
      const available = matCols.filter((c) => rawKeys.includes(c));
      if (available.length > 0) return available;
    }
    if (resource === "receipts") {
      const rcCols = [
        "id",
        "purchaseRequestId",
        "approvedByMembershipId",
        "receivedByMembershipId",
        "createdAt",
      ];
      const available = rcCols.filter((c) => rawKeys.includes(c));
      if (available.length > 0) return available;
    }
    if (isEmployeeResource) {
      const employeeCols = [
        "employeeCode",
        "employee_code",
        "fullName",
        "full_name",
        "workEmail",
        "work_email",
        "workPhone",
        "work_phone",
        "departmentRef",
        "department_ref",
        "positionRef",
        "position_ref",
        "employmentStatus",
        "employment_status",
        "accountLinked",
        "account_linked",
      ];
      const available = employeeCols.filter((column) => rawKeys.includes(column));
      if (available.length > 0) return available.slice(0, 6);
    }
    const payrollCols: Record<string, string[]> = {
      periods: ["code", "name", "startDate", "endDate", "status"],
      rules: ["code", "revision", "name", "status", "approvedAt"],
      payslips: ["periodCode", "periodName", "gross", "deductions", "net"],
    };
    if (payrollCols[resource]) {
      if (rawKeys.length === 0) return payrollCols[resource];
      const available = payrollCols[resource].filter((c) => rawKeys.includes(c));
      if (available.length > 0) return available;
    }
    if (isTaskResource) {
      const taskCols = [
        "taskId",
        "businessRecordId",
        "roleCode",
        "requestStatus",
        "dueAt",
      ];
      const available = taskCols.filter((c) => rawKeys.includes(c));
      if (available.length > 0) return available;
    }

    return rawKeys
      .filter((k) => {
        if (
          k === "tenant_id" ||
          k === "tenantId" ||
          k === "application_id" ||
          k === "applicationId" ||
          k === "application_version_id" ||
          k === "applicationVersionId" ||
          k === "lines" ||
          k === "history"
        ) {
          return false;
        }
        if (hasCodeOrSku && k === "id") return false;
        return true;
      })
      .slice(0, 5);
  }, [rawKeys, isRequestResource, resource, isTaskResource, hasCodeOrSku, component.zone, isEmployeeResource]);

  const getRecordDetailUrl = (row: Record<string, unknown>): string | null => {
    if (readOnlyPreview) return null;
    if (!appId || !pageId) return null;

    // Tiền lương: thao tác và chi tiết nằm ở màn riêng của app.
    if (isPayrollResource) {
      return `/app/${appId}/tien-luong`;
    }

    if (isTaskResource) {
      const targetReqId = String(row.purchaseRequestId || row.purchase_request_id || row.id || "");
      if (targetReqId) {
        return `/app/${appId}/purchase/${targetReqId}`;
      }
    }

    const recId = String(row.id || row.purchaseRequestId || row.businessRecordId || "");
    if (!recId) return null;
    return `/app/${appId}/${pageId}/${recId}`;
  };

  const renderCellContent = (col: string, val: unknown, row: Record<string, unknown>) => {
    if (col === "materialsSummary" || col === "materials" || col === "lines") {
      return getMaterialsSummary(row, materialsMap);
    }
    if ((col === "materialId" || col === "material_id") && val) {
      const matName =
        (typeof row.materialName === "string" && row.materialName) ||
        materialsMap[String(val)];
      if (matName) return matName;
    }

    if (isPayrollResource) {
      if (col === "status" && typeof val === "string") {
        return PAYROLL_STATUS_LABELS[val] ?? val;
      }
      if (col === "gross" || col === "deductions" || col === "net") {
        return formatVndAmount(typeof val === "string" ? val : null);
      }
    }

    if (isEmployeeResource) {
      if (col === "employmentStatus" || col === "employment_status") {
        const status = String(val).toLowerCase();
        return (
          <span className={`app-badge ${status === "active" ? "published" : "draft"}`}>
            {EMPLOYEE_STATUS_LABELS[status] || "—"}
          </span>
        );
      }
      if (col === "accountLinked" || col === "account_linked") {
        return (
          <span className={`app-badge ${val ? "published" : "draft"}`}>
            {val ? "Đã liên kết" : "Chưa liên kết"}
          </span>
        );
      }
      if (
        col === "effectiveFrom" ||
        col === "effective_from" ||
        col === "effectiveTo" ||
        col === "effective_to"
      ) {
        return formatDate(val);
      }
      if (col === "employeeCode" || col === "employee_code") {
        const detailUrl = getRecordDetailUrl(row);
        return detailUrl ? (
          <Link href={detailUrl} style={{ color: "var(--ws-accent)", fontWeight: 700, whiteSpace: "nowrap" }}>
            {String(val)}
          </Link>
        ) : (
          String(val)
        );
      }
    }

    if ((val === null || val === undefined) && col === "businessRecordId") {
      const fallback = formatRuntimeIdentifier(row.businessRecordId || row.id, "Chứng từ");
      const detailUrl = getRecordDetailUrl(row);
      return detailUrl ? (
        <Link href={detailUrl} style={{ color: "var(--ws-accent)", fontWeight: 700, whiteSpace: "nowrap" }}>
          {fallback}
        </Link>
      ) : (
        <span style={{ whiteSpace: "nowrap" }}>{fallback}</span>
      );
    }

    if (val === null || val === undefined) {
      if (col === "requesterMembershipId") {
        return renderMembershipCell(row.requesterMembershipId || row.requester || row.createdByMembershipId, row);
      }
      if (col === "createdAt" || col === "created_at" || col === "date") {
        return formatDate(row.createdAt || row.created_at || row.date);
      }
      return "—";
    }

    // Overdue check for tasks
    if (isTaskResource && (col === "dueAt" || col === "due_at")) {
      const isOverdue = val && new Date(String(val)).getTime() < now;
      return (
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span>{formatDate(val)}</span>
          {isOverdue && (
            <span
              className="app-badge"
              style={{
                fontSize: 10,
                padding: "2px 6px",
                background: "var(--ws-bg-danger-soft)",
                color: "var(--ws-danger)",
                border: "1px solid var(--ws-border-danger-soft, var(--ws-border))",
                fontWeight: 700,
              }}
              data-testid="badge-overdue"
            >
              Quá hạn
            </span>
          )}
        </div>
      );
    }

    if (col === "status" || col === "stage" || col === "requestStatus") {
      return renderStatusPill(val);
    }
    if (col === "approvedAt" || col === "approved_at") {
      return formatDateVi(val, true);
    }
    if (
      col === "date" ||
      col === "createdAt" ||
      col === "created_at" ||
      col === "updatedAt" ||
      col === "updated_at" ||
      col === "submittedAt" ||
      col === "decidedAt" ||
      col === "startDate" ||
      col === "start_date" ||
      col === "endDate" ||
      col === "end_date"
    ) {
      return formatDate(val);
    }
    if (col === "totalEstimated" || col === "unitPrice" || col === "value") {
      return typeof val === "number" ? val.toLocaleString("vi-VN") : String(val);
    }

    // Membership IDs
    if (
      col === "requesterMembershipId" ||
      col === "requester_membership_id" ||
      col === "approverMembershipId" ||
      col === "approver_membership_id" ||
      col === "receivedByMembershipId" ||
      col === "received_by_membership_id" ||
      col === "createdByMembershipId" ||
      col === "created_by_membership_id" ||
      col === "assigneeMembershipId" ||
      col === "assignee_membership_id"
    ) {
      return renderMembershipCell(val, row);
    }

    const detailUrl = getRecordDetailUrl(row);
    const formatDocDisplay = (rawVal: unknown): string => {
      if (col === "id" || col === "businessRecordId" || col === "business_record_id") {
        const codeCandidate = row.requestCode || row.code;
        if (typeof codeCandidate === "string" && codeCandidate.trim()) {
          return codeCandidate.trim();
        }
      }
      const str = String(rawVal);
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(str)) {
        return `#${str.slice(0, 8).toUpperCase()}`;
      }
      return str;
    };
    const isTechnicalIdentifierColumn =
      col === "taskId" ||
      col === "businessRecordId" ||
      col === "business_record_id" ||
      col === "purchaseRequestId" ||
      col === "purchase_request_id" ||
      col === "id";
    if (isTechnicalIdentifierColumn) {
      const fallback =
        col === "taskId"
          ? "Công việc cần xử lý"
          : col === "purchaseRequestId" || col === "purchase_request_id"
            ? "Yêu cầu mua"
            : col === "businessRecordId" || col === "business_record_id"
              ? "Chứng từ"
              : resource === "receipts"
                ? "Phiếu nhập kho"
                : "Bản ghi";
      const codeCandidate = row.requestCode || row.code;
      const display =
        (col === "id" || col === "businessRecordId" || col === "business_record_id") &&
        typeof codeCandidate === "string" &&
        codeCandidate.trim()
          ? codeCandidate.trim()
          : formatRuntimeIdentifier(val, fallback);
      if (detailUrl) {
        return (
          <Link
            href={detailUrl}
            title={String(val)}
            style={{ color: "var(--ws-accent)", fontWeight: 700, whiteSpace: "nowrap" }}
          >
            {display}
          </Link>
        );
      }
      return (
        <span
          aria-disabled={readOnlyPreview ? "true" : undefined}
          title={String(val)}
          style={{ color: "var(--ws-accent)", fontWeight: 700, whiteSpace: "nowrap" }}
        >
          {display}
        </span>
      );
    }
    if (col === "roleCode") {
      return formatRuntimeRoleVi(val);
    }
    if (
      col === "code" ||
      col === "customer_code" ||
      col === "customerCode" ||
      col === "sku" ||
      col === "businessRecordId" ||
      col === "business_record_id" ||
      col === "id"
    ) {
      const displayId = formatDocDisplay(val);
      if (detailUrl) {
        return (
          <Link href={detailUrl} title={String(val)} style={{ color: "var(--ws-accent)", fontWeight: 700, whiteSpace: "nowrap" }}>
            {displayId}
          </Link>
        );
      }
      return (
        <span
          aria-disabled={readOnlyPreview ? "true" : undefined}
          title={String(val)}
          style={{ color: "var(--ws-accent)", fontWeight: 700, whiteSpace: "nowrap" }}
        >
          {displayId}
        </span>
      );
    }

    if (col === "name" || col === "title") {
      const isSideZone = component.zone === "side";
      return (
        <span
          title={String(val)}
          style={{
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
            textOverflow: "ellipsis",
            wordBreak: "break-word",
            lineHeight: 1.35,
            minWidth: isSideZone ? 110 : undefined,
          }}
        >
          {detailUrl ? (
            <Link href={detailUrl} style={{ color: "var(--ws-text)", fontWeight: 600, textDecoration: "none" }}>
              {String(val)}
            </Link>
          ) : (
            String(val)
          )}
        </span>
      );
    }

    if (col === "code" || col === "customer_code" || col === "id" || col === "sku") {
      return <strong style={{ color: "var(--ws-accent)", whiteSpace: "nowrap" }}>{String(val)}</strong>;
    }
    if (typeof val === "object") {
      const obj = val as Record<string, unknown>;
      return String(obj.name || obj.title || "—");
    }
    return String(val);
  };

  const showActionColumn = Boolean(appId && pageId && component.zone !== "side" && !readOnlyPreview);
  const getColClassName = (col: string): string | undefined => {
    if (col === "sku") return "col-sku";
    if (col === "name") return "col-name";
    if (col === "unit") return "col-unit";
    if (col === "stock") return "col-stock";
    return undefined;
  };

  return (
    <div
      className={`panel${component.zone === "side" ? " side-zone-table" : ""}`}
      style={{ padding: 20 }}
      data-testid={`table-${component.id}`}
    >
      <div className="table-header-toolbar">
        <div>
          <h4 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
            {displayTitle}
          </h4>
          {isPayrollResource && appId && resource !== "payslips" && (
            <Link
              href={`/app/${appId}/tien-luong`}
              className="button primary"
              style={{ marginTop: 8, display: "inline-flex" }}
            >
              Mở màn Tiền lương
            </Link>
          )}
        </div>

        <div className="table-search-cluster">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm kiếm..."
            className="input"
          />
          <button
            type="button"
            onClick={handleReload}
            title="Tải lại dữ liệu"
            aria-label="Tải lại dữ liệu"
            className="button secondary reload-btn"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.3" />
            </svg>
          </button>
        </div>
      </div>

      {/* Requests Status Filter Tabs */}
      {isRequestResource && (
        <div
          role="tablist"
          aria-label="Lọc theo trạng thái yêu cầu"
          className="tabs"
          style={{ marginBottom: 16, borderBottom: "1px solid var(--ws-border)" }}
          data-testid="request-status-filters"
        >
          {[
            { id: "", label: "Tất cả" },
            { id: "draft", label: "Nháp" },
            { id: "submitted", label: "Chờ duyệt" },
            { id: "approved", label: "Đã duyệt" },
            { id: "rejected", label: "Từ chối" },
          ].map((tab) => {
            const isActive = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setStatusFilter(tab.id)}
                className={`tab ${isActive ? "active" : ""}`}
                style={{ fontSize: 13, padding: "6px 12px" }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {importRefreshNotice && <div role="status" className="info-banner" style={{ marginBottom: 12 }}>
        {importRefreshNotice}
      </div>}

      {/* Error state */}
      {loadError && (
        <div
          role="alert"
          className="info-banner"
          style={{ marginBottom: 16, borderColor: "var(--ws-danger)" }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <span style={{ color: "var(--ws-danger)" }}>{loadError}</span>
            <button
              type="button"
              onClick={handleReload}
              className="button secondary"
              style={{ padding: "4px 10px", height: "auto", fontSize: 12 }}
            >
              Thử lại
            </button>
          </div>
        </div>
      )}

      {/* Desktop View (>= 640px) */}
      <div className="table-wrap table-desktop-only">
        {!loading && processedItems.length === 0 && columns.length === 0 ? (
          <div
            style={{ textAlign: "center", padding: "32px 16px", color: "var(--ws-muted)" }}
            data-testid={`table-empty-${component.id}`}
          >
            <p style={{ margin: "0 0 6px", fontWeight: 600, color: "var(--ws-text)" }}>
              {loadError ? "Không thể tải dữ liệu" : "Chưa có dữ liệu"}
            </p>
            <p style={{ margin: 0, fontSize: 13 }}>
              {loadError
                ? "Vui lòng nhấn Thử lại ở thông báo phía trên."
                : isPayrollResource
                  ? resource === "payslips"
                    ? "Chưa có phiếu lương đã duyệt."
                    : "Chưa có dữ liệu. Tạo và quản lý tại màn Tiền lương."
                  : "Chưa có bản ghi nào. Bạn có thể tạo bản ghi mới từ biểu mẫu."}
            </p>
          </div>
        ) : (
        <table className="data-table">
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col} className={getColClassName(col)}>
                  {COLUMN_LABELS[col] || col}
                </th>
              ))}
              {showActionColumn && <th>Thao tác</th>}
            </tr>
          </thead>
          <tbody key={statusFilter} className={loading && items.length === 0 ? "table-loading" : "table-body-fade-in"}>
            {loading && items.length === 0 ? (
              // Skeleton Rows
              [1, 2, 3].map((n) => (
                <tr key={n}>
                  {columns.map((col) => (
                    <td key={col} className={getColClassName(col)}>
                      <div className="skeleton" style={{ height: 16, width: "80%", borderRadius: 4 }} />
                    </td>
                  ))}
                  {showActionColumn && (
                    <td>
                      <div className="skeleton" style={{ height: 16, width: 60, borderRadius: 4 }} />
                    </td>
                  )}
                </tr>
              ))
            ) : processedItems.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + (showActionColumn ? 1 : 0)}
                  style={{ textAlign: "center", padding: "32px 16px", color: "var(--ws-muted)" }}
                >
                  {loadError
                    ? "Không thể tải danh sách bản ghi."
                    : isPayrollResource
                      ? resource === "payslips"
                        ? "Chưa có phiếu lương đã duyệt."
                        : "Chưa có dữ liệu. Tạo và quản lý tại màn Tiền lương."
                      : "Chưa có bản ghi nào. Bạn có thể tạo bản ghi mới từ biểu mẫu."}
                </td>
              </tr>
            ) : (
              processedItems.map((row, idx) => {
                const detailUrl = getRecordDetailUrl(row);
                return (
                  <tr key={String(row.id || row.taskId || idx)}>
                    {columns.map((col) => (
                      <td key={col} className={getColClassName(col)}>
                        {renderCellContent(col, row[col], row)}
                      </td>
                    ))}
                    {showActionColumn && (
                      <td>
                        {detailUrl ? (
                          <Link
                            href={detailUrl}
                            className="button secondary"
                            style={{ padding: "3px 8px", fontSize: 12, height: "auto" }}
                          >
                            Chi tiết
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        )}
      </div>

      {/* Mobile Card List (< 640px) */}
      <div key={statusFilter} className={`table-mobile-cards ${loading && items.length === 0 ? "table-loading" : "table-body-fade-in"}`}>
        {loading && items.length === 0 ? (
          [1, 2, 3].map((n) => (
            <div key={n} className="mobile-card-item">
              <div className="skeleton" style={{ height: 18, width: "50%", borderRadius: 4 }} />
              <div className="skeleton" style={{ height: 14, width: "80%", borderRadius: 4 }} />
            </div>
          ))
        ) : processedItems.length === 0 ? (
          <div style={{ textAlign: "center", padding: 24, color: "var(--ws-muted)", fontSize: 13 }}>
            Chưa có bản ghi nào.
          </div>
        ) : (
          processedItems.map((row, idx) => {
            const detailUrl = getRecordDetailUrl(row);
            const code = formatRuntimeIdentifier(
              (isEmployeeResource && (row.employeeCode || row.employee_code)) ||
              row.businessRecordId ||
              row.customer_code ||
              row.customerCode ||
              row.sku ||
              row.code ||
              row.id ||
              `Mã #${idx + 1}`
            );
            const title = isRequestResource
              ? getMaterialsSummary(row, materialsMap)
              : formatRuntimeRecordTitle(row, resource);
            const statusVal = row.status || row.stage || row.requestStatus;
            const creator = isRequestResource
              ? renderMembershipText(
                  row.requesterMembershipId || row.requester || row.createdByMembershipId,
                  currentMembershipId
                )
              : null;
            const dateStr = isRequestResource
              ? formatDateVi(row.createdAt || row.created_at || row.date)
              : null;

            return (
              <div key={String(row.id || row.taskId || idx)} className="mobile-card-item">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span
                    className="mobile-card-code"
                    style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "60%" }}
                  >
                    {code}
                  </span>
                  {statusVal ? renderStatusPill(statusVal) : null}
                </div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "var(--ws-text)", marginTop: 4 }}>
                  {title}
                </div>
                {isRequestResource && (
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      fontSize: 12,
                      color: "var(--ws-muted)",
                      marginTop: 4,
                    }}
                  >
                    <span>{creator}</span>
                    <span>{dateStr}</span>
                  </div>
                )}
                {detailUrl && (
                  <div style={{ marginTop: 6, display: "flex", justifyContent: "flex-end" }}>
                    <Link
                      href={detailUrl}
                      className="button secondary"
                      style={{ padding: "4px 10px", fontSize: 12, height: "auto" }}
                    >
                      Xem chi tiết
                    </Link>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {nextCursor && (
        <div style={{ marginTop: 16, textAlign: "center" }}>
          <button
            type="button"
            onClick={handleLoadMore}
            disabled={loading}
            className="button secondary"
          >
            {loading ? "Đang tải thêm..." : "Tải thêm bản ghi"}
          </button>
        </div>
      )}
    </div>
  );
}
