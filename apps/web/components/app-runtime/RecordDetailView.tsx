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

import React, { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import type { AppRole, DataSource } from "@/lib/app-runtime/types";
import { hasPermission } from "@/lib/app-runtime/permissions";
import {
  STAGE_LABELS,
  EMPLOYEE_STATUS_LABELS,
  EMPLOYEE_ACCOUNT_LINK_LABELS,
  REQUEST_STATUS_CONFIG,
  formatDateVi,
  renderMembershipText,
  getNextStage,
  formatHistoryResultVi,
  formatHistoryActionVi,
  formatRuntimeIdentifier,
  COLUMN_LABELS,
} from "@/lib/app-runtime/display";
import ContextAssistantCard from "./components/ContextAssistantCard";
import { listEmployeeApproversAction, listEmployeeRolesAction } from "@/lib/employees/actions";
import { employeeErrorVi } from "@/lib/employees/errors";
import { notifyEmployeeRecordsChanged } from "@/lib/employees/records-changed";
import { ROLE_LABELS } from "@/lib/tenant/types";
import { resetTenantMemberPasswordAction } from "@/lib/tenant-members/actions";

export interface RecordDetailViewProps {
  appId: string;
  pageId: string;
  recordId: string;
  resource: string;
  featureId?: string;
  dataSource: DataSource;
  onBack?: () => void;
  currentRole?: AppRole;
  currentMembershipId?: string;
  userRoles?: string[];
  aiEnabled?: boolean;
  receiptsPagePath?: string;
}

type EmployeeEditForm = {
  employeeCode: string;
  fullName: string;
  workEmail: string;
  workPhone: string;
  departmentRef: string;
  positionRef: string;
  approverMembershipId: string;
  employmentStatus: string;
  effectiveFrom: string;
  effectiveTo: string;
};

type EmployeeProvisionForm = {
  username: string;
  roleCode: string;
  email: string;
};

const TECHNICAL_DETAIL_KEYS = new Set([
  "id",
  "tenantId",
  "tenant_id",
  "applicationId",
  "application_id",
  "applicationVersionId",
  "application_version_id",
  "taskId",
  "roleCode",
  "sourceAppId",
  "employeeId",
]);

function toDateTimeLocal(value: unknown): string {
  if (!value) return "";
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return "";
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

function toIsoOrNull(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export default function RecordDetailView({
  appId,
  pageId,
  recordId,
  resource,
  featureId,
  dataSource,
  onBack,
  currentRole,
  currentMembershipId,
  userRoles,
  aiEnabled = true,
  receiptsPagePath,
}: RecordDetailViewProps) {
  const [record, setRecord] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isExiting, setIsExiting] = useState(false);
  const router = useRouter();

  const backHref = `/app/${appId}/${pageId}`;
  const handleBack = useCallback(() => {
    if (isExiting) return;
    setIsExiting(true);
    setTimeout(() => {
      if (onBack) {
        onBack();
      } else {
        router.push(backHref);
      }
    }, 150);
  }, [isExiting, onBack, router, backHref]);

  // CRM: Contacts state for customer detail
  const [contacts, setContacts] = useState<Record<string, unknown>[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [showAddContact, setShowAddContact] = useState(false);
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [submittingContact, setSubmittingContact] = useState(false);
  const [contactFeedback, setContactFeedback] = useState<string | null>(null);

  // CRM: Advance action state for opportunity detail
  const [advancing, setAdvancing] = useState(false);
  const [advanceConflict, setAdvanceConflict] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // ERP: Materials lookup map
  const [materialsMap, setMaterialsMap] = useState<
    Record<string, { sku: string; name: string; unit: string }>
  >({});

  // ERP: Request action states (submit, approve, reject, receive)
  const [isProcessingAction, setIsProcessingAction] = useState(false);
  const [showApproveModal, setShowApproveModal] = useState(false);
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [linkedReceipt, setLinkedReceipt] = useState<{
    id: string;
    createdAt?: unknown;
    receivedByMembershipId?: unknown;
  } | null>(null);

  // ERP: Material edit note state
  const [showEditNote, setShowEditNote] = useState(false);
  const [noteContent, setNoteContent] = useState("");
  const [submittingNote, setSubmittingNote] = useState(false);

  // HR: Employee edit state
  const [showEditEmployee, setShowEditEmployee] = useState(false);
  const [employeeForm, setEmployeeForm] = useState<EmployeeEditForm | null>(null);
  const [submittingEmployee, setSubmittingEmployee] = useState(false);
  const [showProvisionEmployee, setShowProvisionEmployee] = useState(false);
  const [showLinkEmployee, setShowLinkEmployee] = useState(false);
  const [linkMembershipId, setLinkMembershipId] = useState("");
  const [linkingEmployee, setLinkingEmployee] = useState(false);
  const [employeeProvisionForm, setEmployeeProvisionForm] = useState<EmployeeProvisionForm | null>(null);
  const [provisioningEmployee, setProvisioningEmployee] = useState(false);
  const [employeeRoles, setEmployeeRoles] = useState<{ code: string; name: string }[]>([]);
  const [employeeApprovers, setEmployeeApprovers] = useState<{ membershipId: string; name: string | null; email: string | null }[]>([]);
  const [employeeLookupError, setEmployeeLookupError] = useState<string | null>(null);
  const [provisionedCredentials, setProvisionedCredentials] = useState<{
    username: string;
    temporaryPassword: string;
  } | null>(null);
  const [copiedCredentials, setCopiedCredentials] = useState(false);
  const [resettingEmployeePassword, setResettingEmployeePassword] = useState(false);
  const [confirmEmployeePasswordReset, setConfirmEmployeePasswordReset] = useState(false);
  const [showDeleteEmployee, setShowDeleteEmployee] = useState(false);
  const [employeeDeleteReason, setEmployeeDeleteReason] = useState("");
  const [deletingEmployee, setDeletingEmployee] = useState(false);
  const [employeeDeleteError, setEmployeeDeleteError] = useState<string | null>(null);

  // ERP: History timeline state
  const [auditHistory, setAuditHistory] = useState<Record<string, unknown>[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // HR: Employee assignment and account-link history
  const [employeeHistory, setEmployeeHistory] = useState<{
    assignments: Record<string, unknown>[];
    membershipLinks: Record<string, unknown>[];
  }>({ assignments: [], membershipLinks: [] });
  const [loadingEmployeeHistory, setLoadingEmployeeHistory] = useState(false);

  const isRequestResource =
    resource === "requests" ||
    resource === "purchase-requests" ||
    resource === "purchase_requests";
  const isEmployeeResource =
    resource === "employees" || featureId === "hr.employees";

  const fetchRecord = useCallback(async () => {
    setLoading(true);
    setErrorStatus(null);
    setErrorMessage(null);
    setAdvanceConflict(null);

    try {
      const data = await dataSource.get(resource, recordId, { featureId });
      if (!data) {
        setErrorStatus(404);
        setErrorMessage("Không tìm thấy bản ghi hoặc bản ghi đã bị xóa.");
        setRecord(null);
      } else {
        setRecord(data);
        if (data.note !== undefined && typeof data.note === "string") {
          setNoteContent(data.note);
        }
      }
    } catch (err: unknown) {
      const status = (err as { status?: number }).status ?? 500;
      setErrorStatus(status);
      setErrorMessage(
        status === 403
          ? "Bạn không có quyền xem bản ghi này."
          : isEmployeeResource
          ? employeeErrorVi((err as { code?: string }).code, "Không thể tải chi tiết nhân viên.")
          : err instanceof Error
          ? err.message
          : "Lỗi tải chi tiết bản ghi."
      );
    } finally {
      setLoading(false);
    }
  }, [dataSource, resource, recordId, featureId, isEmployeeResource]);

  const fetchContacts = useCallback(async () => {
    if (resource !== "customers") return;
    setLoadingContacts(true);
    try {
      const res = await dataSource.list("contacts", {
        parentId: recordId,
        limit: 50,
      });
      setContacts(res.items || []);
    } catch {
      setContacts([]);
    } finally {
      setLoadingContacts(false);
    }
  }, [dataSource, resource, recordId]);

  const fetchHistory = useCallback(async () => {
    if (!isRequestResource) return;
    setLoadingHistory(true);
    try {
      const res = await dataSource.runAction("requests", "history", { id: recordId });
      const resData = res.data as
        | { items?: Record<string, unknown>[] }
        | Record<string, unknown>[]
        | undefined;
      if (Array.isArray(resData)) {
        setAuditHistory(resData);
      } else if (resData && Array.isArray(resData.items)) {
        setAuditHistory(resData.items);
      }
    } catch {
      setAuditHistory([]);
    } finally {
      setLoadingHistory(false);
    }
  }, [dataSource, isRequestResource, recordId]);

  useEffect(() => {
    let isMounted = true;
    dataSource
      .get(resource, recordId, { featureId })
      .then((data) => {
        if (!isMounted) return;
        if (!data) {
          setErrorStatus(404);
          setErrorMessage("Không tìm thấy bản ghi hoặc bản ghi đã bị xóa.");
          setRecord(null);
        } else {
          setRecord(data);
          if (data.note !== undefined && typeof data.note === "string") {
            setNoteContent(data.note);
          }
        }
      })
      .catch((err: unknown) => {
        if (!isMounted) return;
        const status = (err as { status?: number }).status ?? 500;
        setErrorStatus(status);
        setErrorMessage(
          status === 403
            ? "Bạn không có quyền xem bản ghi này."
            : isEmployeeResource
            ? employeeErrorVi((err as { code?: string }).code, "Không thể tải chi tiết nhân viên.")
            : err instanceof Error
            ? err.message
            : "Lỗi tải chi tiết bản ghi."
        );
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [dataSource, resource, recordId, featureId, isEmployeeResource]);

  useEffect(() => {
    let isMounted = true;
    if (resource === "customers" && record) {
      dataSource
        .list("contacts", {
          parentId: recordId,
          limit: 50,
        })
        .then((res) => {
          if (isMounted) setContacts(res.items || []);
        })
        .catch(() => {
          if (isMounted) setContacts([]);
        })
        .finally(() => {
          if (isMounted) setLoadingContacts(false);
        });
    }
    return () => {
      isMounted = false;
    };
  }, [resource, record, dataSource, recordId]);

  useEffect(() => {
    let isMounted = true;
    if (isRequestResource || resource === "receipts") {
      dataSource
        .list("materials", { limit: 100 })
        .then((res) => {
          if (!isMounted) return;
          const map: Record<string, { sku: string; name: string; unit: string }> = {};
          for (const item of res.items || []) {
            if (item.id) {
              map[String(item.id)] = {
                sku: String(item.sku || ""),
                name: String(item.name || ""),
                unit: String(item.unit || ""),
              };
            }
          }
          setMaterialsMap(map);
        })
        .catch(() => {});
    }
    return () => {
      isMounted = false;
    };
  }, [dataSource, isRequestResource, resource]);

  useEffect(() => {
    let isMounted = true;
    if (isRequestResource && record) {
      dataSource
        .runAction("requests", "history", { id: recordId })
        .then((res) => {
          if (!isMounted) return;
          const resData = res.data as
            | { items?: Record<string, unknown>[] }
            | Record<string, unknown>[]
            | undefined;
          if (Array.isArray(resData)) {
            setAuditHistory(resData);
          } else if (resData && Array.isArray(resData.items)) {
            setAuditHistory(resData.items);
          }
        })
        .catch(() => {
          if (isMounted) setAuditHistory([]);
        })
        .finally(() => {
          if (isMounted) setLoadingHistory(false);
        });
    }
    return () => {
      isMounted = false;
    };
  }, [dataSource, isRequestResource, record, recordId]);

  const loadLinkedReceipt = useCallback(async () => {
    try {
      const res = await dataSource.list("receipts", { limit: 100 });
      const matched = (res.items || []).find(
        (item) =>
          String(item.requestId ?? item.purchaseRequestId ?? "") === recordId,
      );
      if (matched && matched.id) {
        setLinkedReceipt({
          id: String(matched.id),
          createdAt: matched.createdAt ?? matched.receivedAt,
          receivedByMembershipId:
            matched.receivedByMembershipId ?? matched.createdByMembershipId,
        });
      } else {
        setLinkedReceipt(null);
      }
    } catch {
      // Ignore if current role lacks receipts.read permission
    }
  }, [dataSource, recordId]);

  useEffect(() => {
    let isMounted = true;
    const status = String(record?.status || "").toLowerCase();
    if (isRequestResource && record && status === "approved") {
      dataSource
        .list("receipts", { limit: 100 })
        .then((res) => {
          if (!isMounted) return;
          const matched = (res.items || []).find(
            (item) =>
              String(item.requestId ?? item.purchaseRequestId ?? "") ===
              recordId,
          );
          if (matched && matched.id) {
            setLinkedReceipt({
              id: String(matched.id),
              createdAt: matched.createdAt ?? matched.receivedAt,
              receivedByMembershipId:
                matched.receivedByMembershipId ??
                matched.createdByMembershipId,
            });
          } else {
            setLinkedReceipt(null);
          }
        })
        .catch(() => {
          // Ignore if current role lacks receipts.read permission
        });
    }
    return () => {
      isMounted = false;
    };
  }, [dataSource, isRequestResource, record, recordId]);

  useEffect(() => {
    let isMounted = true;
    if (isEmployeeResource && record) {
      Promise.resolve(
        undefined,
      )
        .then(() => {
          if (!isMounted) return null;
          setLoadingEmployeeHistory(true);
          return dataSource.runAction(
            "employees",
            "history",
            { id: recordId },
            { featureId: "hr.employees" },
          );
        })
        .then((res) => {
          if (!isMounted || !res) return;
          const data = res.data as
            | {
                assignments?: Record<string, unknown>[];
                membershipLinks?: Record<string, unknown>[];
              }
            | undefined;
          setEmployeeHistory({
            assignments: Array.isArray(data?.assignments)
              ? data.assignments
              : [],
            membershipLinks: Array.isArray(data?.membershipLinks)
              ? data.membershipLinks
              : [],
          });
        })
        .catch(() => {
          if (isMounted) {
            setEmployeeHistory({ assignments: [], membershipLinks: [] });
          }
        })
        .finally(() => {
          if (isMounted) setLoadingEmployeeHistory(false);
        });
    } else {
      Promise.resolve().then(() => {
        if (!isMounted) return;
        setEmployeeHistory({ assignments: [], membershipLinks: [] });
        setLoadingEmployeeHistory(false);
      });
    }
    return () => {
      isMounted = false;
    };
  }, [dataSource, isEmployeeResource, record, recordId]);

  // CRM: Advance opportunity handler
  const handleAdvance = async () => {
    if (!record || advancing) return;
    const currentStage = String(record.stage || "new");
    const workflow = record.workflow as { canAdvance?: boolean; blockedReasons?: string[] } | undefined;
    if (currentStage === "won" || workflow?.canAdvance === false || Boolean(workflow?.blockedReasons?.length) ||
      !hasPermission(currentRole, { featureId: "crm.opportunities", resource: "opportunities", action: "advance" })) return;

    const currentVersion = Number(record.lock_version ?? record.lockVersion ?? 1);
    setAdvancing(true);
    setAdvanceConflict(null);
    setActionSuccess(null);

    const idempotencyKey =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `adv-${Date.now()}`;

    try {
    const res = await dataSource.runAction(
      "opportunities",
      "advance",
      {
        id: recordId,
        expectedStage: currentStage,
        expectedVersion: currentVersion,
      },
      {
        idempotencyKey,
        expectedStage: currentStage,
        expectedVersion: currentVersion,
      }
    );

    if (res.success) {
      setActionSuccess("Đã chuyển giai đoạn thành công.");
      await fetchRecord();
    } else {
      if (res.status === 409 || res.code === "VERSION_CONFLICT") {
        setAdvanceConflict(
          res.message ||
            "Dữ liệu đã thay đổi trên hệ thống (xung đột phiên bản). Vui lòng tải lại dữ liệu mới nhất."
        );
      } else {
        setErrorMessage(res.message || "Không thể chuyển giai đoạn.");
      }
    }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Không thể chuyển giai đoạn.");
    } finally {
      setAdvancing(false);
    }
  };

  // CRM: Create contact handler
  const handleCreateContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || submittingContact) return;

    setSubmittingContact(true);
    setContactFeedback(null);

    const idempotencyKey =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `ct-${Date.now()}`;

    const res = await dataSource.submit(
      "contacts",
      "create",
      {
        name: contactName.trim(),
        email: contactEmail.trim() || undefined,
      },
      {
        parentId: recordId,
        idempotencyKey,
      }
    );

    setSubmittingContact(false);

    if (res.success) {
      setContactName("");
      setContactEmail("");
      setShowAddContact(false);
      setContactFeedback("Đã thêm người liên hệ thành công.");
      await fetchContacts();
    } else {
      setContactFeedback(res.message || "Lỗi khi tạo người liên hệ.");
    }
  };

  // ERP: Request actions (submit, approve, reject, receive)
  const handleRequestAction = async (actionType: "submit" | "approve" | "reject" | "receive") => {
    if (!record || isProcessingAction) return;

    const currentVersion = Number(record.lock_version ?? record.lockVersion ?? 1);
    setIsProcessingAction(true);
    setAdvanceConflict(null);
    setActionSuccess(null);
    setErrorMessage(null);

    const idempotencyKey =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `req-${actionType}-${Date.now()}`;

    try {
      if (actionType === "receive") {
        const res = await dataSource.submit(
          "receipts",
          "create",
          {
            requestId: recordId,
            expectedVersion: currentVersion,
          },
          { idempotencyKey }
        );

        if (res.success) {
          setActionSuccess("Đã tạo phiếu nhập kho và cập nhật số lượng tồn kho thành công.");
          const createdReceipt = res.data as Record<string, unknown> | undefined;
          if (createdReceipt && createdReceipt.id) {
            setLinkedReceipt({
              id: String(createdReceipt.id),
              createdAt:
                createdReceipt.createdAt ??
                createdReceipt.receivedAt ??
                new Date().toISOString(),
              receivedByMembershipId:
                createdReceipt.receivedByMembershipId ?? currentMembershipId,
            });
          } else {
            await loadLinkedReceipt();
          }
          await fetchRecord();
        } else {
          if (res.code === "RECEIPT_ALREADY_EXISTS") {
            setAdvanceConflict(
              res.message || "Yêu cầu này đã được nhập kho.",
            );
            await loadLinkedReceipt();
          } else if (res.status === 409 || res.code === "VERSION_CONFLICT") {
            setAdvanceConflict(
              res.message ||
                "Dữ liệu đã thay đổi trên hệ thống (xung đột phiên bản). Vui lòng tải lại dữ liệu mới nhất."
            );
          } else {
            setErrorMessage(res.message || "Không thể thực hiện nhập kho.");
          }
        }
      } else {
        const payload: Record<string, unknown> = {
          id: recordId,
          expectedVersion: currentVersion,
        };
        if (actionType === "reject") {
          if (!rejectReason.trim()) {
            setRejectError("Vui lòng nhập lý do từ chối yêu cầu.");
            setIsProcessingAction(false);
            return;
          }
          payload.reason = rejectReason.trim();
        }

        const res = await dataSource.runAction("requests", actionType, payload, {
          idempotencyKey,
          expectedVersion: currentVersion,
          reason: actionType === "reject" ? rejectReason.trim() : undefined,
        });

        if (res.success) {
          const actionLabels: Record<string, string> = {
            submit: "Đã gửi duyệt yêu cầu mua thành công.",
            approve: "Đã phê duyệt yêu cầu mua thành công.",
            reject: "Đã từ chối yêu cầu mua.",
          };
          setActionSuccess(actionLabels[actionType] || "Đã cập nhật trạng thái yêu cầu.");
          setShowApproveModal(false);
          setShowRejectForm(false);
          setRejectReason("");
          setRejectError(null);
          await fetchRecord();
          await fetchHistory();
        } else {
          setShowApproveModal(false);
          if (res.status === 409 || res.code === "VERSION_CONFLICT") {
            setAdvanceConflict(
              res.message ||
                "Dữ liệu đã thay đổi trên hệ thống (xung đột phiên bản). Vui lòng tải lại dữ liệu mới nhất."
            );
          } else {
            setErrorMessage(res.message || "Không thể thực hiện thao tác trên yêu cầu.");
          }
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Lỗi không xác định khi thực hiện thao tác.";
      setErrorMessage(msg);
    } finally {
      setIsProcessingAction(false);
    }
  };

  // ERP: Material update note handler
  const handleUpdateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!record || submittingNote) return;

    const currentVersion = Number(record.lock_version ?? record.lockVersion ?? 1);
    setSubmittingNote(true);
    setAdvanceConflict(null);
    setActionSuccess(null);
    setErrorMessage(null);

    const idempotencyKey =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `note-${Date.now()}`;

    try {
      const res = await dataSource.runAction(
        "materials",
        "update_note",
        {
          id: recordId,
          note: noteContent,
          expectedVersion: currentVersion,
        },
        {
          idempotencyKey,
          expectedVersion: currentVersion,
        }
      );

      if (res.success) {
        setActionSuccess("Đã cập nhật ghi chú vật tư thành công.");
        setShowEditNote(false);
        await fetchRecord();
      } else {
        if (res.status === 409 || res.code === "VERSION_CONFLICT") {
          setAdvanceConflict(
            res.message ||
              "Dữ liệu đã thay đổi trên hệ thống (xung đột phiên bản). Vui lòng tải lại dữ liệu mới nhất."
          );
        } else {
          setErrorMessage(res.message || "Không thể cập nhật ghi chú vật tư.");
        }
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "Lỗi cập nhật ghi chú.");
    } finally {
      setSubmittingNote(false);
    }
  };

  const openEmployeeEditor = async () => {
    if (!record) return;
    setEmployeeLookupError(null);
    const approvers = await listEmployeeApproversAction(appId);
    if (approvers.ok) setEmployeeApprovers(approvers.memberships);
    else setEmployeeLookupError(approvers.error);
    setEmployeeForm({
      employeeCode: String(record.employeeCode || record.employee_code || ""),
      fullName: String(record.fullName || record.full_name || ""),
      workEmail: String(record.workEmail || record.work_email || ""),
      workPhone: String(record.workPhone || record.work_phone || ""),
      departmentRef: String(record.departmentRef || record.department_ref || ""),
      positionRef: String(record.positionRef || record.position_ref || ""),
      approverMembershipId: String(record.approverMembershipId || record.approver_membership_id || ""),
      employmentStatus: String(record.employmentStatus || record.employment_status || "active"),
      effectiveFrom: toDateTimeLocal(record.effectiveFrom || record.effective_from),
      effectiveTo: toDateTimeLocal(record.effectiveTo || record.effective_to),
    });
    setShowEditEmployee(true);
    setErrorMessage(null);
    setActionSuccess(null);
  };

  const handleUpdateEmployee = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!employeeForm || !record || submittingEmployee) return;

    const expectedVersion = Number(record.lockVersion ?? record.lock_version);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
      setEmployeeDeleteError("Không xác định được phiên bản nhân viên. Vui lòng tải lại bản ghi.");
      return;
    }
    setSubmittingEmployee(true);
    setAdvanceConflict(null);
    setActionSuccess(null);
    setErrorMessage(null);

    const idempotencyKey =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `employee-update-${Date.now()}`;

    try {
      const res = await dataSource.runAction(
        "employees",
        "update",
        {
          id: recordId,
          employeeCode: employeeForm.employeeCode.trim(),
          fullName: employeeForm.fullName.trim(),
          workEmail: employeeForm.workEmail.trim() || null,
          workPhone: employeeForm.workPhone.trim() || null,
          departmentRef: employeeForm.departmentRef.trim() || null,
          positionRef: employeeForm.positionRef.trim() || null,
          approverMembershipId: employeeForm.approverMembershipId.trim() || null,
          employmentStatus: employeeForm.employmentStatus,
          effectiveFrom: new Date(employeeForm.effectiveFrom).toISOString(),
          effectiveTo: toIsoOrNull(employeeForm.effectiveTo),
          expectedVersion,
        },
        { idempotencyKey, expectedVersion, featureId: "hr.employees" }
      );

      if (res.success) {
        setShowEditEmployee(false);
        setEmployeeForm(null);
        setActionSuccess("Đã cập nhật thông tin nhân viên thành công.");
        await fetchRecord();
      } else if (res.status === 409 || res.code === "VERSION_CONFLICT") {
        setAdvanceConflict(
          employeeErrorVi(res.code, "Dữ liệu nhân viên đã thay đổi. Vui lòng tải lại bản ghi trước khi cập nhật.")
        );
      } else {
        setErrorMessage(employeeErrorVi(res.code, "Không thể cập nhật thông tin nhân viên."));
      }
    } catch (err: unknown) {
      setErrorMessage(employeeErrorVi((err as { code?: string }).code, "Không thể cập nhật thông tin nhân viên."));
    } finally {
      setSubmittingEmployee(false);
    }
  };

  const openEmployeeProvision = async () => {
    if (!record) return;
    setEmployeeLookupError(null);
    setEmployeeRoles([]);
    const roles = await listEmployeeRolesAction(appId);
    if (roles.ok) setEmployeeRoles(roles.roles);
    else setEmployeeLookupError(roles.error);
    const employeeCode = String(record.employeeCode || record.employee_code || "employee")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^[^a-z]+/, "")
      .slice(0, 64);
    setEmployeeProvisionForm({
      username: employeeCode || "employee",
      roleCode: "",
      email: String(record.workEmail || record.work_email || "").trim(),
    });
    setShowProvisionEmployee(true);
    setProvisionedCredentials(null);
    setErrorMessage(null);
    setActionSuccess(null);
  };

  const openEmployeeLink = async () => {
    if (!record) return;
    setEmployeeLookupError(null);
    setLinkMembershipId("");
    const members = await listEmployeeApproversAction(appId);
    if (members.ok) setEmployeeApprovers(members.memberships);
    else setEmployeeLookupError("Không thể tải danh sách thành viên của doanh nghiệp.");
    setShowLinkEmployee(true);
    setShowProvisionEmployee(false);
    setErrorMessage(null);
    setActionSuccess(null);
  };

  const handleLinkEmployee = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!record || !linkMembershipId || linkingEmployee) return;
    const expectedVersion = Number(record.lockVersion ?? record.lock_version ?? 1);
    setLinkingEmployee(true);
    setAdvanceConflict(null);
    setActionSuccess(null);
    setErrorMessage(null);
    const idempotencyKey =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `employee-link-${Date.now()}`;
    try {
      const res = await dataSource.runAction(
        "employees",
        "link-account",
        { id: recordId, membershipId: linkMembershipId, expectedVersion },
        { idempotencyKey, expectedVersion, featureId: "hr.employees" },
      );
      if (res.success) {
        setShowLinkEmployee(false);
        setLinkMembershipId("");
        setActionSuccess("Đã gắn tài khoản có sẵn vào hồ sơ nhân viên.");
        await fetchRecord();
      } else if (res.status === 409 || res.code === "VERSION_CONFLICT") {
        setAdvanceConflict(
          employeeErrorVi(res.code, "Dữ liệu nhân viên đã thay đổi. Vui lòng tải lại bản ghi trước khi gắn tài khoản."),
        );
      } else {
        setErrorMessage(employeeErrorVi(res.code, "Không thể gắn tài khoản cho nhân viên."));
      }
    } catch (err: unknown) {
      setErrorMessage(employeeErrorVi((err as { code?: string }).code, "Không thể gắn tài khoản cho nhân viên."));
    } finally {
      setLinkingEmployee(false);
    }
  };

  const handleProvisionEmployee = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!employeeProvisionForm || !record || provisioningEmployee) return;
    if (!employeeRoles.some((role) => role.code === employeeProvisionForm.roleCode)) {
      setErrorMessage(employeeErrorVi("APP_ROLE_NOT_FOUND"));
      return;
    }

    const expectedVersion = Number(record.lockVersion ?? record.lock_version ?? 1);
    setProvisioningEmployee(true);
    setAdvanceConflict(null);
    setActionSuccess(null);
    setErrorMessage(null);

    const idempotencyKey =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `employee-provision-${Date.now()}`;

    try {
      const res = await dataSource.runAction(
        "employees",
        "provision-account",
        {
          id: recordId,
          username: employeeProvisionForm.username.trim(),
          roleCode: employeeProvisionForm.roleCode.trim(),
          email: employeeProvisionForm.email.trim() || undefined,
          expectedVersion,
        },
        { idempotencyKey, expectedVersion, featureId: "hr.employees" },
      );

      if (res.success) {
        const data = (res.data || {}) as Record<string, unknown>;
        const temporaryPassword = String(data.temporaryPassword || "");
        setShowProvisionEmployee(false);
        setEmployeeProvisionForm(null);
        setProvisionedCredentials({
          username: String(data.username || employeeProvisionForm.username),
          temporaryPassword,
        });
        setCopiedCredentials(false);
        setActionSuccess("Đã tạo tài khoản và liên kết hồ sơ nhân viên.");
        await fetchRecord();
      } else if (res.status === 409 || res.code === "VERSION_CONFLICT") {
        setAdvanceConflict(
          employeeErrorVi(res.code, "Dữ liệu nhân viên đã thay đổi. Vui lòng tải lại bản ghi trước khi tạo tài khoản."),
        );
      } else {
        setErrorMessage(employeeErrorVi(res.code, "Không thể tạo tài khoản cho nhân viên."));
      }
    } catch (err: unknown) {
      setErrorMessage(employeeErrorVi((err as { code?: string }).code, "Không thể tạo tài khoản cho nhân viên."));
    } finally {
      setProvisioningEmployee(false);
    }
  };

  const handleResetEmployeePassword = async () => {
    const membershipId = String(record?.accountMembershipId || record?.account_membership_id || "");
    if (!userRoles?.includes("tenant_admin") || !membershipId || resettingEmployeePassword) return;
    setResettingEmployeePassword(true);
    setConfirmEmployeePasswordReset(false);
    setErrorMessage(null);
    setActionSuccess(null);
    try {
      const result = await resetTenantMemberPasswordAction(membershipId);
      if (!result.ok || !result.data) {
        setErrorMessage(result.error || "Không thể cấp lại mật khẩu tạm cho nhân viên.");
        return;
      }
      setProvisionedCredentials({ username: "", temporaryPassword: result.data.temporaryPassword });
      setCopiedCredentials(false);
      setActionSuccess("Đã cấp lại mật khẩu tạm cho tài khoản nhân viên.");
    } catch {
      setErrorMessage("Không thể cấp lại mật khẩu tạm cho nhân viên.");
    } finally {
      setResettingEmployeePassword(false);
    }
  };

  const handleCopyEmployeeCredentials = async () => {
    const temporaryPassword = provisionedCredentials?.temporaryPassword;
    if (!temporaryPassword) return;
    const username = provisionedCredentials?.username?.trim();
    const text = [
      username ? `Tên đăng nhập: ${username}` : "",
      `Mật khẩu tạm: ${temporaryPassword}`,
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCredentials(true);
    } catch {
      setCopiedCredentials(false);
    }
  };

  // HR: Soft-delete employee. The row is kept server-side (soft delete);
  // the table is refreshed through the employee records event so the list
  // drops it without reloading the page.
  const handleDeleteEmployee = async () => {
    if (!record || deletingEmployee) return;
    const reason = employeeDeleteReason.trim();
    if (!reason) {
      setEmployeeDeleteError("Vui lòng nhập lý do xóa nhân viên.");
      return;
    }

    const expectedVersion = Number(record.lockVersion ?? record.lock_version ?? 1);
    setDeletingEmployee(true);
    setAdvanceConflict(null);
    setActionSuccess(null);
    setErrorMessage(null);
    setEmployeeDeleteError(null);

    const idempotencyKey =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `employee-delete-${Date.now()}`;

    try {
      const res = await dataSource.runAction(
        "employees",
        "soft_delete",
        { id: recordId, reason, expectedVersion },
        { idempotencyKey, expectedVersion, featureId: "hr.employees" },
      );

      if (res.success) {
        setShowDeleteEmployee(false);
        setEmployeeDeleteReason("");
        setActionSuccess("Đã xóa nhân viên.");
        notifyEmployeeRecordsChanged({ appId });
        handleBack();
      } else if (res.status === 409 || res.code === "VERSION_CONFLICT") {
        setAdvanceConflict(
          employeeErrorVi(res.code, "Dữ liệu nhân viên đã thay đổi. Vui lòng tải lại bản ghi trước khi xóa."),
        );
      } else {
        setEmployeeDeleteError(employeeErrorVi(res.code, "Không thể xóa nhân viên."));
      }
    } catch (err: unknown) {
      setEmployeeDeleteError(employeeErrorVi((err as { code?: string }).code, "Không thể xóa nhân viên."));
    } finally {
      setDeletingEmployee(false);
    }
  };

  // 1. Loading Skeleton State
  if (loading) {
    return (
      <div className="panel" style={{ padding: 24 }} data-testid="detail-loading-skeleton">
        <div style={{ marginBottom: 16 }}>
          <div className="skeleton" style={{ width: 140, height: 16, marginBottom: 12, borderRadius: 4 }} />
          <div className="skeleton" style={{ width: "60%", height: 28, marginBottom: 8, borderRadius: 6 }} />
          <div className="skeleton" style={{ width: 220, height: 14, borderRadius: 4 }} />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16, marginTop: 24 }}>
          <div className="skeleton" style={{ height: 72, borderRadius: 8 }} />
          <div className="skeleton" style={{ height: 72, borderRadius: 8 }} />
          <div className="skeleton" style={{ height: 72, borderRadius: 8 }} />
        </div>
      </div>
    );
  }

  // 2. 404 Not Found State
  if (errorStatus === 404) {
    return (
      <div className="panel" style={{ padding: 36, textAlign: "center" }} data-testid="detail-not-found">
        <div className="info-banner" style={{ marginBottom: 16 }} role="alert">
          <strong>Không tìm thấy bản ghi</strong>
        </div>
        <p style={{ color: "var(--ws-muted)", marginBottom: 20, fontSize: 14 }}>
          Không tìm thấy bản ghi này hoặc bản ghi đã bị xóa.
        </p>
        <button type="button" onClick={handleBack} className="button secondary">
          ← Quay lại danh sách
        </button>
      </div>
    );
  }

  // 3. 403 Forbidden State
  if (errorStatus === 403) {
    return (
      <div className="panel" style={{ padding: 36, textAlign: "center" }} data-testid="detail-forbidden">
        <div className="info-banner" style={{ marginBottom: 16, borderColor: "var(--ws-danger)" }} role="alert">
          <strong style={{ color: "var(--ws-danger)" }}>Không có quyền truy cập</strong>
        </div>
        <p style={{ color: "var(--ws-muted)", marginBottom: 20, fontSize: 14 }}>
          {errorMessage || "Bạn không có quyền xem thông tin chi tiết của bản ghi này."}
        </p>
        <button type="button" onClick={handleBack} className="button secondary">
          ← Quay lại danh sách
        </button>
      </div>
    );
  }
  if (!record) {
    return <div className="panel" role="alert">{errorMessage || "Không thể tải bản ghi."}</div>;
  }

  // Record field extractors
  const recordName = isEmployeeResource
    ? String(record.fullName || record.full_name || record.employeeCode || record.employee_code || recordId)
    : String(
        record.name ||
        record.title ||
        record.businessRecordId ||
        record.business_record_id ||
        record.sku ||
        record.customerCode ||
        record.code ||
        recordId
      );
  const codeVal = isEmployeeResource
    ? String(record.employeeCode || record.employee_code || record.id || recordId)
    : String(
        record.customer_code ||
        record.customerCode ||
        record.businessRecordId ||
        record.business_record_id ||
        record.sku ||
        record.code ||
        record.id ||
        recordId
      );
  const currentStage = String(record.stage || "");
  const requestStatus = String(record.status || "").toLowerCase();
  const lockVersion = record.lock_version ?? record.lockVersion;
  const historyList = Array.isArray(record.history) ? (record.history as Record<string, unknown>[]) : [];
  const linesList = Array.isArray(record.lines) ? (record.lines as Record<string, unknown>[]) : [];

  // Requester & Approver IDs
  const requesterId = String(
    record.requesterMembershipId ||
    record.requester_membership_id ||
    record.requester ||
    record.createdByMembershipId ||
    record.created_by_membership_id ||
    ""
  );
  const approverId = String(record.approverMembershipId || record.approver_membership_id || "");
  const isRequesterUser = Boolean(
    requesterId === "Bạn" ||
      (currentMembershipId &&
        requesterId &&
        requesterId.toLowerCase() === currentMembershipId.toLowerCase()) ||
      (dataSource.isMock && requesterId === "membership-dung")
  );

  // Role permissions from app config (runtime API và xem trước)
  const hasSubmitPerm = hasPermission(currentRole, {
    featureId: "erp.purchase_requests",
    resource: "requests",
    action: "submit",
  });
  const hasApprovePerm = hasPermission(currentRole, {
    featureId: "erp.purchase_requests",
    resource: "requests",
    action: "approve",
  });
  const hasRejectPerm = hasPermission(currentRole, {
    featureId: "erp.purchase_requests",
    resource: "requests",
    action: "reject",
  });
  const hasReceivePerm = hasPermission(currentRole, {
    featureId: "erp.inventory",
    resource: "receipts",
    action: "receive",
  });
  const hasEmployeeUpdatePerm = hasPermission(currentRole, {
    featureId: "hr.employees",
    resource: "employees",
    action: "update",
  });
  const hasEmployeeLinkPerm = hasPermission(currentRole, {
    featureId: "hr.employees",
    resource: "employees",
    action: "link_account",
  });
  const hasEmployeeDeletePerm = hasPermission(currentRole, {
    featureId: "hr.employees",
    resource: "employees",
    action: "delete",
  });
  // Runtime B11 không trả app roles nên currentRole có thể là role ảo chỉ gồm
  // các quyền của component đang hiển thị. Tenant admin vẫn cần thấy luồng
  // quản trị tài khoản; backend sẽ kiểm tra lại app permission khi submit.
  // The provisioning endpoint requires the canonical tenant role. App roles
  // such as "admin" or "owner" must not make the button appear when the API
  // would reject the request with ROLE_REQUIRED.
  const isTenantAdmin = userRoles?.includes("tenant_admin") === true;
  const canProvisionEmployee = isTenantAdmin && (hasEmployeeLinkPerm || !currentRole);
  // Gắn tài khoản có sẵn không tạo user Keycloak nên không cần Quản trị doanh nghiệp;
  // backend kiểm quyền link_account và thành viên còn hoạt động.
  const canLinkExistingEmployee = hasEmployeeLinkPerm || (isTenantAdmin && !currentRole);
  const employeeAccountLinked = Boolean(
    record?.accountLinked ??
      record?.accountMembershipId ??
      record?.account_membership_id,
  );

  // CRM Next stage calculation
  const isWon = currentStage === "won";
  const nextStage = getNextStage(currentStage);
  const workflow = record.workflow as { canAdvance?: boolean; workflowVersion?: number; nextStage?: string; blockedReasons?: string[] } | undefined;
  const canAdvance = Boolean(nextStage) && workflow?.canAdvance !== false &&
    !workflow?.blockedReasons?.length &&
    hasPermission(currentRole, { featureId: "crm.opportunities", resource: "opportunities", action: "advance" });

  return (
    <div
      className={`record-detail-view ${isExiting ? "record-detail-slide-out" : "record-detail-slide-in"}`}
      data-testid="record-detail-view"
    >
      {/* Header bar */}
      <div className="panel" style={{ padding: "16px 20px", marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ marginBottom: 6 }}>
              <button
                type="button"
                onClick={handleBack}
                className="button secondary"
                style={{ padding: "4px 10px", fontSize: 12, height: "auto" }}
              >
                ← Quay lại danh sách
              </button>
            </div>
            <h3 style={{ margin: "4px 0 2px", fontSize: 18, fontWeight: 700, color: "var(--ws-text)" }}>
              {recordName}
            </h3>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
              <span className="badge" style={{ fontSize: 11, background: "var(--ws-bg-soft)", color: "var(--ws-accent)" }}>
                Mã {codeVal}
              </span>
              {currentStage && (
                <span className={`app-badge ${isWon ? "published" : "draft"}`}>
                  Giai đoạn {STAGE_LABELS[currentStage] || currentStage}
                </span>
              )}
              {isRequestResource && requestStatus && (
                <span className={`app-badge ${REQUEST_STATUS_CONFIG[requestStatus]?.className || "draft"}`}>
                  Trạng thái {REQUEST_STATUS_CONFIG[requestStatus]?.label || requestStatus}
                </span>
              )}
              {lockVersion !== undefined && (
                <span className="badge" style={{ fontSize: 11 }}>
                  Phiên bản bản ghi v{String(lockVersion)}
                </span>
              )}
            </div>
          </div>

          {/* Action Button: Advance stage for opportunities */}
           {resource === "opportunities" && canAdvance && (
            <div>
              <button
                type="button"
                disabled={advancing}
                onClick={handleAdvance}
                className="button primary"
                style={{ height: 38 }}
              >
                {advancing
                  ? "Đang chuyển..."
                  : isWon
                  ? "Đã ở giai đoạn cuối"
                  : `Chuyển sang ${STAGE_LABELS[nextStage || ""] || nextStage}`}
              </button>
            </div>
          )}

          {/* Action Buttons: Workflow for Purchase Requests */}
          {isRequestResource && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              {requestStatus === "draft" && hasSubmitPerm && isRequesterUser && (
                <button
                  type="button"
                  disabled={isProcessingAction}
                  onClick={() => handleRequestAction("submit")}
                  className="button primary"
                  style={{ height: 38 }}
                >
                  {isProcessingAction ? "Đang gửi..." : "Gửi duyệt yêu cầu"}
                </button>
              )}

              {requestStatus === "submitted" && (
                <>
                  {isRequesterUser ? (
                    <div
                      style={{
                        padding: "6px 12px",
                        fontSize: 12,
                        borderRadius: 6,
                        background: "var(--ws-bg-surface-2)",
                        color: "var(--ws-muted)",
                        border: "1px solid var(--ws-border)",
                      }}
                      data-testid="self-approval-notice"
                    >
                      Yêu cầu đang chờ duyệt. Người tạo không thể tự duyệt yêu cầu của mình.
                    </div>
                  ) : (
                    <>
                      {hasApprovePerm && (
                        <button
                          type="button"
                          disabled={isProcessingAction}
                          onClick={() => setShowApproveModal(true)}
                          className="button primary"
                          style={{ height: 38 }}
                          data-testid="btn-approve-request"
                        >
                          {isProcessingAction ? "Đang duyệt..." : "Phê duyệt"}
                        </button>
                      )}
                      {hasRejectPerm && (
                        <button
                          type="button"
                          disabled={isProcessingAction}
                          onClick={() => {
                            setShowRejectForm(true);
                            setRejectError(null);
                          }}
                          className="button secondary"
                          style={{
                            height: 38,
                            color: "var(--ws-danger)",
                            borderColor: "var(--ws-border-danger-soft, var(--ws-border))",
                          }}
                          data-testid="btn-reject-request"
                        >
                          Từ chối
                        </button>
                      )}
                    </>
                  )}
                </>
              )}

              {requestStatus === "approved" && linkedReceipt && (
                <div
                  data-testid="purchase-request-received-status"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 8,
                    padding: "6px 12px",
                    borderRadius: 8,
                    border: "1px solid var(--ws-border)",
                    background: "var(--ws-surface)",
                    fontSize: 13,
                  }}
                >
                  <span
                    className="badge"
                    style={{
                      background: "var(--ws-success)",
                      color: "#ffffff",
                      fontWeight: 600,
                    }}
                  >
                    Đã nhập kho
                  </span>
                  {Boolean(linkedReceipt.createdAt) && (
                    <span style={{ color: "var(--ws-muted)" }}>
                      Ngày nhập: {formatDateVi(linkedReceipt.createdAt)}
                    </span>
                  )}
                  {Boolean(linkedReceipt.receivedByMembershipId) && (
                    <span style={{ color: "var(--ws-muted)" }}>
                      · Người nhập:{" "}
                      {renderMembershipText(
                        linkedReceipt.receivedByMembershipId,
                        currentMembershipId,
                      )}
                    </span>
                  )}
                  <a
                    href={`/app/${appId}/${receiptsPagePath || "receipts"}/${linkedReceipt.id}?resource=receipts`}
                    style={{
                      color: "var(--ws-accent)",
                      fontWeight: 600,
                      textDecoration: "underline",
                    }}
                    data-testid="link-view-receipt"
                  >
                    Xem phiếu nhập kho
                  </a>
                </div>
              )}

              {requestStatus === "approved" && hasReceivePerm && !linkedReceipt && (
                <button
                  type="button"
                  disabled={isProcessingAction}
                  onClick={() => handleRequestAction("receive")}
                  className="button primary"
                  style={{ height: 38 }}
                  data-testid="btn-receive-inventory"
                >
                  {isProcessingAction ? "Đang nhập kho..." : "Nhập kho vật tư"}
                </button>
              )}
            </div>
          )}

          {/* Action Button: Edit note for Material */}
          {resource === "materials" && (
            <div>
              <button
                type="button"
                onClick={() => setShowEditNote(!showEditNote)}
                className="button secondary"
                style={{ height: 38 }}
              >
                {showEditNote ? "Hủy sửa" : "Sửa ghi chú"}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Approve Confirmation Modal */}
      {isRequestResource && showApproveModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="approve-request-modal-title"
          data-testid="approve-confirm-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isProcessingAction) {
              setShowApproveModal(false);
            }
          }}
        >
          <div className="modal">
            <div className="modal-head">
              <div>
                <h2 id="approve-request-modal-title">Xác nhận phê duyệt</h2>
                <p>Yêu cầu sẽ chuyển sang trạng thái Đã duyệt</p>
              </div>
              <button
                type="button"
                className="modal-close"
                aria-label="Đóng hộp thoại"
                disabled={isProcessingAction}
                onClick={() => setShowApproveModal(false)}
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <p style={{ margin: 0, fontSize: 14, color: "var(--ws-text)", lineHeight: 1.6 }}>
                Phê duyệt yêu cầu <strong>{codeVal}</strong>?
              </p>
            </div>
            <div className="modal-actions">
              <button
                type="button"
                disabled={isProcessingAction}
                onClick={() => setShowApproveModal(false)}
                className="button secondary"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isProcessingAction}
                onClick={() => handleRequestAction("approve")}
                className="button primary"
                data-testid="btn-confirm-approve"
              >
                {isProcessingAction ? "Đang duyệt..." : "Xác nhận phê duyệt"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rejection Reason Modal */}
      {isRequestResource && showRejectForm && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-request-modal-title"
          data-testid="reject-request-form"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isProcessingAction) {
              setShowRejectForm(false);
              setRejectReason("");
              setRejectError(null);
            }
          }}
        >
          <div className="modal">
            <div className="modal-head">
              <div>
                <h2 id="reject-request-modal-title" style={{ color: "var(--ws-danger)" }}>
                  Từ chối yêu cầu mua
                </h2>
                <p>Nhập lý do từ chối cho yêu cầu {codeVal}</p>
              </div>
              <button
                type="button"
                className="modal-close"
                aria-label="Đóng hộp thoại"
                disabled={isProcessingAction}
                onClick={() => {
                  setShowRejectForm(false);
                  setRejectReason("");
                  setRejectError(null);
                }}
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <label
                htmlFor="reject-reason-input"
                style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 6, color: "var(--ws-text)" }}
              >
                Lý do từ chối *
              </label>
              <textarea
                id="reject-reason-input"
                value={rejectReason}
                onChange={(e) => {
                  setRejectReason(e.target.value);
                  if (rejectError) setRejectError(null);
                }}
                placeholder="Ví dụ: Vượt ngân sách dự kiến của phòng ban..."
                rows={3}
                aria-invalid={Boolean(rejectError)}
                className="input"
                style={{
                  width: "100%",
                  marginBottom: 8,
                  padding: 8,
                  resize: "vertical",
                  borderColor: rejectError ? "var(--ws-danger)" : undefined,
                }}
              />
              {rejectError && (
                <p role="alert" style={{ margin: "0 0 4px", fontSize: 12, color: "var(--ws-danger)" }} data-testid="reject-reason-error">
                  {rejectError}
                </p>
              )}
            </div>
            <div className="modal-actions">
              <button
                type="button"
                disabled={isProcessingAction}
                onClick={() => {
                  setShowRejectForm(false);
                  setRejectReason("");
                  setRejectError(null);
                }}
                className="button secondary"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isProcessingAction}
                onClick={() => handleRequestAction("reject")}
                className="button primary"
                style={{ background: "var(--ws-danger)", borderColor: "var(--ws-danger)" }}
                data-testid="btn-confirm-reject"
              >
                {isProcessingAction ? "Đang xử lý..." : "Xác nhận từ chối"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rejection Reason Banner for Rejected Request */}
      {isRequestResource && requestStatus === "rejected" && Boolean(record.rejectionReason || record.rejection_reason) && (
        <div
          role="alert"
          className="info-banner"
          style={{
            marginBottom: 20,
            borderColor: "var(--ws-danger)",
            background: "var(--ws-bg-danger-soft)",
          }}
          data-testid="rejection-reason-banner"
        >
          <div>
            <strong style={{ color: "var(--ws-danger)" }}>Lý do từ chối</strong>{" "}
            <span>{String(record.rejectionReason || record.rejection_reason)}</span>
          </div>
        </div>
      )}

      {/* 409 Conflict Banner */}
      {advanceConflict && (
        <div
          role="alert"
          className="info-banner"
          style={{
            marginBottom: 20,
            borderColor: "var(--ws-warning)",
            background: "var(--ws-bg-warning-soft)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
          }}
          data-testid="advance-conflict-banner"
        >
          <div>
            <strong style={{ color: "var(--ws-warning)" }}>Xung đột dữ liệu</strong> {advanceConflict}
          </div>
          <button
            type="button"
            onClick={fetchRecord}
            className="button primary"
            style={{ padding: "6px 14px", height: "auto", fontSize: 13 }}
          >
            Tải lại dữ liệu mới nhất
          </button>
        </div>
      )}

      {/* General feedback message */}
      {actionSuccess && (
        <div role="status" className="info-banner" style={{ marginBottom: 20 }} data-testid="detail-success-banner">
          {actionSuccess}
        </div>
      )}

      {/* General error message */}
      {errorMessage && !advanceConflict && (
        <div role="alert" className="info-banner" style={{ marginBottom: 20, borderColor: "var(--ws-danger)" }}>
          <span style={{ color: "var(--ws-danger)" }}>{errorMessage}</span>
        </div>
      )}

      {/* HPDI [H] & [P] Summary Grid for ERP & CRM */}
      {(isRequestResource ||
        resource === "materials" ||
        resource === "receipts" ||
        resource === "customers" ||
        resource === "opportunities") && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))",
            gap: 16,
            marginBottom: 20,
          }}
        >
          <section className="panel" style={{ padding: 18 }} data-testid="record-hpdi-h">
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
              <span
                className="badge"
                style={{
                  background: "var(--ws-bg-soft)",
                  color: "var(--ws-accent)",
                  border: "1px solid var(--ws-border)",
                  fontWeight: 700,
                  fontSize: 11,
                }}
              >
                H · Con người
              </span>
              <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Trách nhiệm & Vai trò</h4>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
              <div>
                <span style={{ color: "var(--ws-muted)" }}>Vai trò của tôi: </span>
                <strong>{(currentRole?.id && ROLE_LABELS[currentRole.id]) || "Thành viên"}</strong>
              </div>
              {isRequestResource && (
                <>
                  <div>
                    <span style={{ color: "var(--ws-muted)" }}>Người đề xuất: </span>
                    <strong>{renderMembershipText(requesterId, currentMembershipId)}</strong>
                  </div>
                  <div>
                    <span style={{ color: "var(--ws-muted)" }}>Người phê duyệt: </span>
                    <strong>{renderMembershipText(approverId, currentMembershipId)}</strong>
                  </div>
                </>
              )}
              {resource === "opportunities" && (
                <div>
                  <span style={{ color: "var(--ws-muted)" }}>Người phụ trách: </span>
                  <strong>
                    {renderMembershipText(
                      (record.assignee_membership_id || record.created_by_membership_id) as string | undefined,
                      currentMembershipId
                    )}
                  </strong>
                </div>
              )}
            </div>
          </section>

          <section className="panel" style={{ padding: 18 }} data-testid="record-hpdi-p">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span
                  className="badge"
                  style={{
                    background: "var(--ws-bg-soft)",
                    color: "var(--ws-teal)",
                    border: "1px solid var(--ws-border)",
                    fontWeight: 700,
                    fontSize: 11,
                  }}
                >
                  Quy trình
                </span>
                <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Quy trình & Kiểm soát điều kiện</h4>
              </div>
              <span style={{ fontSize: 11, color: "var(--ws-muted)" }}>
                {isRequestResource ? "Quy trình mua hàng" : resource === "opportunities"
                  ? `Quy trình v${String(workflow?.workflowVersion ?? "—")}` : "Bản ghi dữ liệu"}
              </span>
            </div>
            {isRequestResource ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                <div>
                  Bước hiện tại:{" "}
                  <strong>{REQUEST_STATUS_CONFIG[requestStatus]?.label || requestStatus}</strong>
                </div>
                <div style={{ fontSize: 12, color: "var(--ws-muted)" }}>
                  Luồng chuẩn: Nháp → Chờ duyệt → Đã duyệt → Nhập kho (chặn tự duyệt đơn tự tạo).
                </div>
              </div>
            ) : resource === "opportunities" ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                <div>
                  Giai đoạn: <strong>{STAGE_LABELS[currentStage] || currentStage}</strong>
                   {workflow?.nextStage || nextStage
                     ? ` → Bước kế: ${STAGE_LABELS[workflow?.nextStage || nextStage || ""] || workflow?.nextStage || nextStage}`
                     : " (Giai đoạn cuối)"}
                </div>
                {Array.isArray((record.workflow as { blockedReasons?: unknown[] } | undefined)?.blockedReasons) &&
                ((record.workflow as { blockedReasons: string[] }).blockedReasons.length > 0) ? (
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: "var(--ws-warning)" }}>
                    {(record.workflow as { blockedReasons: string[] }).blockedReasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                ) : (
                  <div style={{ fontSize: 12, color: "var(--ws-muted)" }}>
                    Đủ điều kiện chuyển giai đoạn theo quy trình v1.
                  </div>
                )}
              </div>
            ) : (
              <div style={{ fontSize: 12, color: "var(--ws-muted)" }}>
                Bản ghi dữ liệu gốc tuân thủ kiểm soát quyền & truy vết phiên bản ứng dụng.
              </div>
            )}
          </section>
        </div>
      )}

      {/* Main Info Card */}
      <div className="panel" style={{ padding: 20, marginBottom: 20 }} data-testid="record-hpdi-d">
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
          <span
            className="badge"
            style={{
              background: "var(--ws-bg-soft)",
              color: "var(--ws-teal)",
              border: "1px solid var(--ws-border)",
              fontWeight: 700,
              fontSize: 11,
            }}
          >
            D · Dữ liệu
          </span>
          <h4 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Thông tin chi tiết</h4>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16 }}>
          {isEmployeeResource ? (
            <>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Mã nhân viên
                </label>
                <strong style={{ fontSize: 14 }}>{codeVal}</strong>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Họ và tên
                </label>
                <strong style={{ fontSize: 14 }}>{String(record.fullName || record.full_name || "—")}</strong>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Email công việc
                </label>
                <span style={{ fontSize: 14 }}>{String(record.workEmail || record.work_email || "—")}</span>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Số điện thoại
                </label>
                <span style={{ fontSize: 14 }}>{String(record.workPhone || record.work_phone || "—")}</span>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Phòng ban
                </label>
                <span style={{ fontSize: 14 }}>{formatRuntimeIdentifier(record.departmentRef || record.department_ref, "Chưa cập nhật")}</span>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Chức vụ
                </label>
                <span style={{ fontSize: 14 }}>{formatRuntimeIdentifier(record.positionRef || record.position_ref, "Chưa cập nhật")}</span>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Trạng thái
                </label>
                <span className={`app-badge ${record.employmentStatus === "active" ? "published" : "draft"}`}>
                  {EMPLOYEE_STATUS_LABELS[String(record.employmentStatus || record.employment_status || "")] || "—"}
                </span>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Tài khoản đăng nhập
                </label>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span className={`app-badge ${(record.accountLinked ?? Boolean(record.accountMembershipId || record.account_membership_id)) ? "published" : "draft"}`}>
                    {(record.accountLinked ?? Boolean(record.accountMembershipId || record.account_membership_id)) ? "Đã liên kết" : "Chưa liên kết"}
                  </span>
                  {canLinkExistingEmployee && !employeeAccountLinked && (
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() => void openEmployeeLink()}
                      style={{ padding: "4px 10px", fontSize: 12, height: "auto" }}
                      data-testid="btn-link-existing-account"
                    >
                      Gắn tài khoản có sẵn
                    </button>
                  )}
                  {canProvisionEmployee && !employeeAccountLinked ? (
                    <button
                      type="button"
                      className="button secondary"
                      onClick={openEmployeeProvision}
                      style={{ padding: "4px 10px", fontSize: 12, height: "auto" }}
                    >
                      Tạo tài khoản
                    </button>
                  ) : !employeeAccountLinked && !canLinkExistingEmployee ? (
                    <span
                      data-testid="employee-provision-permission-hint"
                      style={{ color: "var(--ws-muted)", fontSize: 12 }}
                    >
                      Cần quyền liên kết tài khoản của ứng dụng và vai trò Quản trị doanh nghiệp.
                    </span>
                  ) : null}
                </div>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Hiệu lực từ
                </label>
                <span style={{ fontSize: 14 }}>{formatDateVi(record.effectiveFrom || record.effective_from)}</span>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Hiệu lực đến
                </label>
                <span style={{ fontSize: 14 }}>{formatDateVi(record.effectiveTo || record.effective_to)}</span>
              </div>
            </>
          ) : resource === "customers" ? (
            <>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Mã khách hàng
                </label>
                <strong style={{ fontSize: 14 }}>{codeVal}</strong>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Tên doanh nghiệp
                </label>
                <strong style={{ fontSize: 14 }}>{recordName}</strong>
              </div>
              {record.created_at && (
                <div>
                  <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                    Ngày tạo
                  </label>
                  <span style={{ fontSize: 14 }}>{formatDateVi(record.created_at)}</span>
                </div>
              )}
            </>
          ) : resource === "opportunities" ? (
            <>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Tên cơ hội
                </label>
                <strong style={{ fontSize: 14 }}>{recordName}</strong>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Mã khách hàng
                </label>
                <span style={{ fontSize: 14 }}>{formatRuntimeIdentifier(record.customer_id || record.customerId, "Chưa liên kết")}</span>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Giai đoạn hiện tại
                </label>
                <span className={`app-badge ${isWon ? "published" : "draft"}`}>
                  {STAGE_LABELS[currentStage] || currentStage}
                </span>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Phiên bản
                </label>
                <span style={{ fontSize: 14 }}>v{String(lockVersion ?? 1)}</span>
              </div>
              {record.created_at && (
                <div>
                  <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                    Ngày tạo
                  </label>
                  <span style={{ fontSize: 14 }}>{formatDateVi(record.created_at)}</span>
                </div>
              )}
            </>
          ) : isRequestResource ? (
            <>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Mã chứng từ
                </label>
                <strong style={{ fontSize: 14 }}>
                  {formatRuntimeIdentifier(record.businessRecordId || record.business_record_id || record.id, "Chứng từ")}
                </strong>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Người đề xuất
                </label>
                <span style={{ fontSize: 14, fontWeight: isRequesterUser ? 700 : 500 }}>
                  {renderMembershipText(requesterId, currentMembershipId)}
                </span>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Người phê duyệt
                </label>
                <span style={{ fontSize: 14 }}>
                  {renderMembershipText(approverId, currentMembershipId)}
                </span>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Trạng thái
                </label>
                <span className={`app-badge ${REQUEST_STATUS_CONFIG[requestStatus]?.className || "draft"}`}>
                  {REQUEST_STATUS_CONFIG[requestStatus]?.label || requestStatus}
                </span>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Phiên bản
                </label>
                <span style={{ fontSize: 14 }}>v{String(lockVersion ?? 1)}</span>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Ngày tạo
                </label>
                <span style={{ fontSize: 14 }}>{formatDateVi(record.createdAt || record.created_at || record.date)}</span>
              </div>
              {record.submittedAt && (
                <div>
                  <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                    Ngày gửi duyệt
                  </label>
                  <span style={{ fontSize: 14 }}>{formatDateVi(record.submittedAt)}</span>
                </div>
              )}
              {record.decidedAt && (
                <div>
                  <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                    Ngày quyết định
                  </label>
                  <span style={{ fontSize: 14 }}>{formatDateVi(record.decidedAt)}</span>
                </div>
              )}
            </>
          ) : resource === "materials" ? (
            <>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Mã SKU
                </label>
                <strong style={{ fontSize: 14 }}>{String(record.sku || "—")}</strong>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Tên vật tư
                </label>
                <strong style={{ fontSize: 14 }}>{String(record.name || "—")}</strong>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Đơn vị tính
                </label>
                <span style={{ fontSize: 14 }}>{String(record.unit || "—")}</span>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Người tạo
                </label>
                <span style={{ fontSize: 14 }}>
                  {renderMembershipText(record.createdByMembershipId, currentMembershipId)}
                </span>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Phiên bản
                </label>
                <span style={{ fontSize: 14 }}>v{String(lockVersion ?? 1)}</span>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Ngày tạo
                </label>
                <span style={{ fontSize: 14 }}>{formatDateVi(record.createdAt)}</span>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Ngày cập nhật
                </label>
                <span style={{ fontSize: 14 }}>{formatDateVi(record.updatedAt)}</span>
              </div>
            </>
          ) : resource === "receipts" ? (
            <>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Mã phiếu nhập kho
                </label>
                <strong style={{ fontSize: 14 }}>{formatRuntimeIdentifier(record.id, "Phiếu nhập kho")}</strong>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Mã yêu cầu mua
                </label>
                <span style={{ fontSize: 14 }}>
                  {formatRuntimeIdentifier(record.purchaseRequestId || record.purchase_request_id, "Yêu cầu mua")}
                </span>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Người duyệt yêu cầu
                </label>
                <span style={{ fontSize: 14 }}>
                  {renderMembershipText(record.approvedByMembershipId, currentMembershipId)}
                </span>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Người nhập kho
                </label>
                <span style={{ fontSize: 14 }}>
                  {renderMembershipText(record.receivedByMembershipId, currentMembershipId)}
                </span>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Ngày nhập kho
                </label>
                <span style={{ fontSize: 14 }}>{formatDateVi(record.createdAt)}</span>
              </div>
            </>
          ) : (
            Object.entries(record)
              .filter(([k]) => k !== "history" && k !== "lines" && !TECHNICAL_DETAIL_KEYS.has(k))
              .slice(0, 8)
              .map(([key, val]) => (
                <div key={key}>
                  <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                    {COLUMN_LABELS[key] || "Thông tin"}
                  </label>
                  <span style={{ fontSize: 14 }}>
                    {typeof val === "object" && val !== null
                      ? String((val as Record<string, unknown>).name || (val as Record<string, unknown>).title || "—")
                      : formatRuntimeIdentifier(val)}
                  </span>
                </div>
              ))
          )}
        </div>
      </div>

      {isEmployeeResource && (
        <details
          className="panel"
          style={{ padding: 20, marginBottom: 20 }}
          data-testid="employee-technical-details"
        >
          <summary style={{ cursor: "pointer", fontWeight: 600 }}>
            Chi tiết kỹ thuật
          </summary>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
              gap: 12,
              marginTop: 16,
            }}
          >
            <div>
              <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                Mã hồ sơ hệ thống
              </label>
              <span style={{ fontSize: 13, wordBreak: "break-all" }}>{String(record.id || "—")}</span>
            </div>
            <div>
              <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                Mã doanh nghiệp
              </label>
              <span style={{ fontSize: 13, wordBreak: "break-all" }}>{String(record.tenantId || record.tenant_id || "—")}</span>
            </div>
            <div>
              <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                Mã ứng dụng
              </label>
              <span style={{ fontSize: 13, wordBreak: "break-all" }}>{String(record.applicationId || record.application_id || "—")}</span>
            </div>
            <div>
              <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                Phiên bản nguồn
              </label>
              <span style={{ fontSize: 13, wordBreak: "break-all" }}>{String(record.applicationVersionId || record.application_version_id || "—")}</span>
            </div>
          </div>
        </details>
      )}

      {isEmployeeResource && (
        <div
          className="panel"
          style={{ padding: 20, marginBottom: 20 }}
          data-testid="employee-history-panel"
        >
          <h4 style={{ margin: "0 0 14px", fontSize: 15, fontWeight: 600 }}>
            Lịch sử hồ sơ & tài khoản
          </h4>
          {loadingEmployeeHistory ? (
            <p style={{ color: "var(--ws-muted)" }}>Đang tải lịch sử...</p>
          ) : (
            <div style={{ display: "grid", gap: 18 }}>
              <div>
                <strong style={{ display: "block", marginBottom: 8 }}>
                  Phân công hiệu lực ({employeeHistory.assignments.length})
                </strong>
                {employeeHistory.assignments.length === 0 ? (
                  <p style={{ color: "var(--ws-muted)", margin: 0 }}>
                    Chưa có lịch sử phân công.
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Đơn vị</th>
                          <th>Chức vụ</th>
                          <th>Hiệu lực từ</th>
                          <th>Hiệu lực đến</th>
                        </tr>
                      </thead>
                      <tbody>
                        {employeeHistory.assignments.map((assignment, index) => (
                          <tr key={String(assignment.id || index)}>
                            <td>{formatRuntimeIdentifier(assignment.departmentRef, "Chưa cập nhật")}</td>
                            <td>{formatRuntimeIdentifier(assignment.positionRef, "Chưa cập nhật")}</td>
                            <td>{formatDateVi(assignment.effectiveFrom)}</td>
                            <td>{formatDateVi(assignment.effectiveTo)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              <div>
                <strong style={{ display: "block", marginBottom: 8 }}>
                  Liên kết tài khoản ({employeeHistory.membershipLinks.length})
                </strong>
                {employeeHistory.membershipLinks.length === 0 ? (
                  <p style={{ color: "var(--ws-muted)", margin: 0 }}>
                    Hồ sơ chưa liên kết tài khoản đăng nhập.
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Trạng thái</th>
                          <th>Ngày liên kết</th>
                          <th>Ngày thu hồi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {employeeHistory.membershipLinks.map((link, index) => (
                          <tr key={String(link.id || index)}>
                            <td>{EMPLOYEE_ACCOUNT_LINK_LABELS[String(link.status || "")] || "—"}</td>
                            <td>{formatDateVi(link.linkedAt)}</td>
                            <td>{formatDateVi(link.revokedAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Material Note Section (if Material) */}
      {resource === "materials" && (
        <div className="panel" style={{ padding: 20, marginBottom: 20 }} data-testid="material-note-panel">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <h4 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Ghi chú vật tư</h4>
            {!showEditNote && (
              <button
                type="button"
                onClick={() => setShowEditNote(true)}
                className="button secondary"
                style={{ padding: "4px 10px", fontSize: 12, height: "auto" }}
              >
                Chỉnh sửa
              </button>
            )}
          </div>

          {showEditNote ? (
            <form onSubmit={handleUpdateNote}>
              <textarea
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                placeholder="Nhập ghi chú cho vật tư..."
                rows={3}
                className="input"
                style={{ width: "100%", marginBottom: 12, padding: 8, resize: "vertical" }}
              />
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowEditNote(false);
                    setNoteContent(String(record.note || ""));
                  }}
                  className="button secondary"
                >
                  Hủy
                </button>
                <button type="submit" disabled={submittingNote} className="button primary">
                  {submittingNote ? "Đang lưu..." : "Lưu ghi chú"}
                </button>
              </div>
            </form>
          ) : (
            <p style={{ margin: 0, fontSize: 14, color: record.note ? "var(--ws-text)" : "var(--ws-muted)" }}>
              {String(record.note || "Chưa có ghi chú nào.")}
            </p>
          )}
        </div>
      )}

      {/* HR: Employee edit form */}
      {isEmployeeResource && hasEmployeeUpdatePerm && (
        <div className="panel" style={{ padding: 20, marginBottom: 20 }} data-testid="employee-edit-panel">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 12 }}>
            <div>
              <h4 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Thông tin nhân viên</h4>
              <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--ws-muted)" }}>
                Cập nhật có kiểm tra phiên bản để tránh ghi đè dữ liệu mới.
              </p>
            </div>
            {!showEditEmployee && (
              <button
                type="button"
                onClick={openEmployeeEditor}
                className="button secondary"
                style={{ padding: "4px 10px", fontSize: 12, height: "auto" }}
              >
                Chỉnh sửa
              </button>
            )}
          </div>

          {showEditEmployee && employeeForm && (
            <form onSubmit={handleUpdateEmployee}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
                {([
                  ["employeeCode", "Mã nhân viên", true],
                  ["fullName", "Họ và tên", true],
                  ["workEmail", "Email công việc", false],
                  ["workPhone", "Số điện thoại", false],
                  ["departmentRef", "Phòng ban", false],
                  ["positionRef", "Chức danh", false],
                ] as const).map(([field, label, required]) => (
                  <label key={field} style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    {label}
                    <input
                      className="input"
                      required={required}
                      value={employeeForm[field]}
                      onChange={(event) =>
                        setEmployeeForm((current) =>
                          current ? { ...current, [field]: event.target.value } : current
                        )
                      }
                    />
                  </label>
                ))}
                <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  Người duyệt
                  <select className="input" value={employeeForm.approverMembershipId} onChange={(event) => setEmployeeForm((current) => current ? { ...current, approverMembershipId: event.target.value } : current)} disabled={!!employeeLookupError}>
                    <option value="">Chưa chọn người duyệt</option>
                    {employeeApprovers.filter((member) => member.membershipId !== (record.accountMembershipId || record.account_membership_id)).map((member) => (
                      <option key={member.membershipId} value={member.membershipId}>{[member.name, member.email].filter(Boolean).join(" · ")}</option>
                    ))}
                  </select>
                </label>
                <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  Trạng thái
                  <select
                    className="input"
                    value={employeeForm.employmentStatus}
                    onChange={(event) =>
                      setEmployeeForm((current) =>
                        current ? { ...current, employmentStatus: event.target.value } : current
                      )
                    }
                  >
                    <option value="active">Đang làm việc</option>
                    <option value="on_leave">Nghỉ phép</option>
                    <option value="suspended">Tạm ngưng</option>
                    <option value="terminated">Đã nghỉ việc</option>
                  </select>
                </label>
                <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  Hiệu lực từ
                  <input
                    className="input"
                    type="datetime-local"
                    required
                    value={employeeForm.effectiveFrom}
                    onChange={(event) =>
                      setEmployeeForm((current) =>
                        current ? { ...current, effectiveFrom: event.target.value } : current
                      )
                    }
                  />
                </label>
                <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  Hiệu lực đến
                  <input
                    className="input"
                    type="datetime-local"
                    value={employeeForm.effectiveTo}
                    onChange={(event) =>
                      setEmployeeForm((current) =>
                        current ? { ...current, effectiveTo: event.target.value } : current
                      )
                    }
                  />
                </label>
              </div>
              <p data-testid="employee-account-status">Tài khoản: {employeeAccountLinked ? "Đã liên kết" : "Chưa liên kết"}</p>
              {employeeLookupError && <p role="alert">{employeeLookupError}</p>}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => {
                    setShowEditEmployee(false);
                    setEmployeeForm(null);
                  }}
                  disabled={submittingEmployee}
                >
                  Hủy
                </button>
                <button type="submit" className="button primary" disabled={submittingEmployee || !!employeeLookupError}>
                  {submittingEmployee ? "Đang lưu..." : "Lưu thay đổi"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {isEmployeeResource && hasEmployeeDeletePerm && (
        <div className="panel" style={{ padding: 20, marginBottom: 20 }} data-testid="employee-delete-panel">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 12 }}>
            <div>
              <h4 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Xóa nhân viên</h4>
              <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--ws-muted)" }}>
                Hồ sơ được xóa mềm: nhân viên biến mất khỏi danh sách nhưng dữ liệu vẫn có thể khôi phục.
              </p>
            </div>
            {!showDeleteEmployee && (
              <button
                type="button"
                onClick={() => {
                  setShowDeleteEmployee(true);
                  setEmployeeDeleteReason("");
                  setEmployeeDeleteError(null);
                }}
                className="button secondary"
                style={{ padding: "4px 10px", fontSize: 12, height: "auto" }}
              >
                Xóa nhân viên
              </button>
            )}
          </div>
          {showDeleteEmployee && (
            <div style={{ display: "grid", gap: 12 }}>
              <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 600 }}>
                Lý do xóa *
                <input
                  className="input"
                  value={employeeDeleteReason}
                  onChange={(event) => setEmployeeDeleteReason(event.target.value)}
                  placeholder="Ví dụ: nhân viên đã nghỉ việc"
                  disabled={deletingEmployee}
                />
              </label>
              {employeeDeleteError && <p role="alert" style={{ margin: 0 }}>{employeeDeleteError}</p>}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => {
                    setShowDeleteEmployee(false);
                    setEmployeeDeleteReason("");
                    setEmployeeDeleteError(null);
                  }}
                  disabled={deletingEmployee}
                >
                  Hủy
                </button>
                <button
                  type="button"
                  className="button primary"
                  onClick={handleDeleteEmployee}
                  disabled={deletingEmployee}
                >
                  {deletingEmployee ? "Đang xóa..." : "Xác nhận xóa"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {isEmployeeResource && (employeeAccountLinked || provisionedCredentials) && (
        <div
          className="panel"
          style={{ padding: 20, marginBottom: 20, border: "1px solid var(--ws-teal)" }}
          data-testid="employee-account-password-panel"
        >
          <h4 style={{ margin: "0 0 8px", fontSize: 15, fontWeight: 600 }}>
            Mật khẩu tạm của tài khoản
          </h4>
          <p style={{ margin: "0 0 12px", color: "var(--ws-muted)", fontSize: 13 }}>
            Mật khẩu tạm chỉ hiển thị khi vừa cấp. Sau khi tải lại trang, quản trị viên có thể cấp mật khẩu tạm mới.
          </p>
          {provisionedCredentials?.temporaryPassword ? (
            <div data-testid="employee-provisioned-credentials" style={{ display: "grid", gap: 8, fontSize: 14 }}>
              {provisionedCredentials.username && <div><strong>Tên đăng nhập:</strong> {provisionedCredentials.username}</div>}
              <div><strong>Mật khẩu tạm:</strong> <code>{provisionedCredentials.temporaryPassword}</code></div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="button secondary"
                  style={{ padding: "4px 10px", fontSize: 12, height: "auto" }}
                  onClick={() => void handleCopyEmployeeCredentials()}
                  data-testid="btn-copy-employee-credentials"
                >
                  {copiedCredentials ? "Đã sao chép" : "Sao chép"}
                </button>
                <p style={{ margin: 0, color: "var(--ws-muted)" }}>Hãy sao chép và gửi bảo mật cho nhân viên.</p>
              </div>
            </div>
          ) : (
            <p style={{ margin: "0 0 12px", color: "var(--ws-muted)", fontSize: 13 }}>Không thể xem lại mật khẩu tạm đã cấp trước đó.</p>
          )}
          {isTenantAdmin && employeeAccountLinked && Boolean(record?.accountMembershipId || record?.account_membership_id) && (record?.accountMembershipId || record?.account_membership_id) !== currentMembershipId && (
            <div style={{ marginTop: 12 }}>
              {confirmEmployeePasswordReset ? (
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <span>Mật khẩu hiện tại sẽ không còn hiệu lực. Xác nhận cấp mật khẩu tạm mới?</span>
                  <button type="button" className="button primary" onClick={handleResetEmployeePassword} disabled={resettingEmployeePassword}>{resettingEmployeePassword ? "Đang cấp..." : "Xác nhận"}</button>
                  <button type="button" className="button secondary" onClick={() => setConfirmEmployeePasswordReset(false)} disabled={resettingEmployeePassword}>Hủy</button>
                </div>
              ) : (
                <button type="button" className="button secondary" onClick={() => setConfirmEmployeePasswordReset(true)}>Cấp lại mật khẩu tạm</button>
              )}
            </div>
          )}
        </div>
      )}

      {isEmployeeResource && canLinkExistingEmployee && !employeeAccountLinked && showLinkEmployee && (
        <div className="panel" style={{ padding: 20, marginBottom: 20 }} data-testid="employee-link-panel">
          <h4 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Gắn tài khoản có sẵn</h4>
          <p style={{ margin: "4px 0 12px", fontSize: 12, color: "var(--ws-muted)" }}>
            Chọn một thành viên đang hoạt động của doanh nghiệp để liên kết với hồ sơ này. Không tạo tài khoản mới; vai trò trong ứng dụng gán riêng ở Builder.
          </p>
          <form onSubmit={handleLinkEmployee}>
            <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 600, maxWidth: 420 }}>
              Thành viên *
              <select
                className="input"
                required
                value={linkMembershipId}
                onChange={(event) => setLinkMembershipId(event.target.value)}
                disabled={!!employeeLookupError || linkingEmployee}
              >
                <option value="">Chọn thành viên</option>
                {employeeApprovers.map((member) => (
                  <option key={member.membershipId} value={member.membershipId}>
                    {member.name || member.email || "Thành viên chưa có tên"}
                    {member.name && member.email ? ` · ${member.email}` : ""}
                  </option>
                ))}
              </select>
            </label>
            {employeeLookupError && <p role="alert">{employeeLookupError}</p>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
              <button type="button" className="button secondary" onClick={() => setShowLinkEmployee(false)} disabled={linkingEmployee}>Hủy</button>
              <button type="submit" className="button primary" disabled={linkingEmployee || !linkMembershipId || !!employeeLookupError}>
                {linkingEmployee ? "Đang gắn..." : "Gắn tài khoản"}
              </button>
            </div>
          </form>
        </div>
      )}

      {isEmployeeResource && canProvisionEmployee && !employeeAccountLinked && (
        <div className="panel" style={{ padding: 20, marginBottom: 20 }} data-testid="employee-provision-panel">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 12 }}>
            <div>
              <h4 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Tài khoản đăng nhập</h4>
              <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--ws-muted)" }}>
                Tạo tài khoản Keycloak, gán vai trò ứng dụng và liên kết với hồ sơ này trong một bước.
              </p>
            </div>
          </div>
          {showProvisionEmployee && employeeProvisionForm && (
            <form onSubmit={handleProvisionEmployee}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
                <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  Tên đăng nhập *
                  <input className="input" required value={employeeProvisionForm.username} onChange={(event) => setEmployeeProvisionForm((current) => current ? { ...current, username: event.target.value } : current)} />
                </label>
                <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  Vai trò ứng dụng *
                  <select className="input" required value={employeeProvisionForm.roleCode} onChange={(event) => setEmployeeProvisionForm((current) => current ? { ...current, roleCode: event.target.value } : current)} disabled={!!employeeLookupError}>
                    <option value="">Chọn vai trò</option>
                    {employeeRoles.map((role) => <option key={role.code} value={role.code}>{ROLE_LABELS[role.code] ?? role.name}</option>)}
                  </select>
                </label>
                <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  Email công việc
                  <input className="input" type="email" value={employeeProvisionForm.email} onChange={(event) => setEmployeeProvisionForm((current) => current ? { ...current, email: event.target.value } : current)} />
                </label>
              </div>
              {employeeLookupError && <p role="alert">{employeeLookupError}</p>}
              <p style={{ margin: "12px 0 0", color: "var(--ws-muted)", fontSize: 12 }}>
                Backend vẫn kiểm tra tenant admin, quyền liên kết, phiên bản hồ sơ và vai trò tồn tại.
              </p>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
                <button type="button" className="button secondary" onClick={() => { setShowProvisionEmployee(false); setEmployeeProvisionForm(null); }} disabled={provisioningEmployee}>Hủy</button>
                <button type="submit" className="button primary" disabled={provisioningEmployee || !!employeeLookupError || employeeRoles.length === 0}>{provisioningEmployee ? "Đang tạo..." : "Tạo và liên kết"}</button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Materials Lines Table (if Request or Receipt) */}
      {(isRequestResource || resource === "receipts") && linesList.length > 0 && (
        <div className="panel" style={{ padding: 20, marginBottom: 20 }} data-testid="request-lines-panel">
          <h4 style={{ margin: "0 0 14px", fontSize: 15, fontWeight: 600 }}>
            Danh mục dòng vật tư ({linesList.length})
          </h4>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mã SKU</th>
                  <th>Tên vật tư</th>
                  <th>Số lượng</th>
                  <th>Đơn vị tính</th>
                </tr>
              </thead>
              <tbody>
                {linesList.map((line, idx) => {
                  const matId = String(line.materialId || line.material_id || "");
                  const matInfo = materialsMap[matId];
                  return (
                    <tr key={String(line.id || idx)}>
                      <td>
                        <strong>{matInfo?.sku || String(line.sku || formatRuntimeIdentifier(matId, "Vật tư chưa xác định"))}</strong>
                      </td>
                      <td>{matInfo?.name || String(line.name || line.title || "—")}</td>
                      <td style={{ fontWeight: 600 }}>{Number(line.quantity || 0).toLocaleString("vi-VN")}</td>
                      <td>{matInfo?.unit || String(line.unit || "—")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Audit History Timeline (if Request) */}
      {isRequestResource && (
        <div className="panel" style={{ padding: 20, marginBottom: 20 }} data-testid="request-history-panel">
          <h4 style={{ margin: "0 0 14px", fontSize: 15, fontWeight: 600 }}>
            Lịch sử thao tác & nhật ký ({auditHistory.length || historyList.length})
          </h4>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Hành động</th>
                  <th>Người thực hiện</th>
                  <th>Kết quả</th>
                </tr>
              </thead>
              <tbody>
                {loadingHistory ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: "center", padding: 24, color: "var(--ws-muted)" }}>
                      Đang tải lịch sử...
                    </td>
                  </tr>
                ) : auditHistory.length === 0 && historyList.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: "center", padding: 24, color: "var(--ws-muted)" }}>
                      Chưa có lịch sử thao tác nào được ghi nhận.
                    </td>
                  </tr>
                ) : (
                  (auditHistory.length > 0 ? auditHistory : historyList).map((entry, idx) => {
                    const actionLabel = formatHistoryActionVi(entry.action);
                    const actor = renderMembershipText(entry.actorMembershipId, currentMembershipId);
                    const resultDisplay = formatHistoryResultVi(entry.result);
                    return (
                      <tr key={idx}>
                        <td>{formatDateVi(entry.occurredAt || entry.created_at)}</td>
                        <td>
                          <span className="badge" style={{ fontSize: 11 }}>
                            {actionLabel}
                          </span>
                        </td>
                        <td>{actor}</td>
                        <td>
                          <span
                            className={`app-badge ${resultDisplay.className}`}
                          >
                            {resultDisplay.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-Section 1: Contacts (if Customer) */}
      {resource === "customers" && (
        <div className="panel" style={{ padding: 20, marginBottom: 20 }} data-testid="customer-contacts-panel">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <h4 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Người liên hệ ({contacts.length})</h4>
            <button
              type="button"
              onClick={() => setShowAddContact(!showAddContact)}
              className="button secondary"
              style={{ padding: "4px 10px", fontSize: 12, height: "auto" }}
            >
              {showAddContact ? "Hủy" : "+ Thêm liên hệ"}
            </button>
          </div>

          {contactFeedback && (
            <div role="status" className="info-banner" style={{ marginBottom: 14 }}>
              {contactFeedback}
            </div>
          )}

          {/* Form add contact */}
          {showAddContact && (
            <form
              onSubmit={handleCreateContact}
              style={{
                background: "var(--ws-bg-surface-2)",
                padding: 16,
                borderRadius: 8,
                marginBottom: 16,
                border: "1px solid var(--ws-border)",
              }}
            >
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginBottom: 12 }}>
                <div>
                  <label htmlFor="ct-name" style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                    Họ và tên *
                  </label>
                  <input
                    id="ct-name"
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Nguyễn Văn A..."
                    className="input"
                  />
                </div>
                <div>
                  <label htmlFor="ct-email" style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                    Email
                  </label>
                  <input
                    id="ct-email"
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="email@example.com..."
                    className="input"
                  />
                </div>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" onClick={() => setShowAddContact(false)} className="button secondary">
                  Hủy
                </button>
                <button type="submit" disabled={submittingContact} className="button primary">
                  {submittingContact ? "Đang lưu..." : "Lưu người liên hệ"}
                </button>
              </div>
            </form>
          )}

          {/* Table contacts */}
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tên người liên hệ</th>
                  <th>Email</th>
                  <th>Ngày tạo</th>
                </tr>
              </thead>
              <tbody>
                {loadingContacts ? (
                  <tr>
                    <td colSpan={3} style={{ textAlign: "center", padding: 24, color: "var(--ws-muted)" }}>
                      Đang tải danh sách liên hệ...
                    </td>
                  </tr>
                ) : contacts.length === 0 ? (
                  <tr>
                    <td colSpan={3} style={{ textAlign: "center", padding: 24, color: "var(--ws-muted)" }}>
                      Chưa có người liên hệ nào. Bấm &quot;+ Thêm liên hệ&quot; để tạo mới.
                    </td>
                  </tr>
                ) : (
                  contacts.map((ct, idx) => (
                    <tr key={String(ct.id || idx)}>
                      <td>
                        <strong>{String(ct.name || "—")}</strong>
                      </td>
                      <td>{String(ct.email || "—")}</td>
                      <td>{formatDateVi(ct.created_at || ct.createdAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-Section 2: Stage Events History (if Opportunity) */}
      {resource === "opportunities" && (
        <div className="panel" style={{ padding: 20 }} data-testid="opportunity-history-panel">
          <h4 style={{ margin: "0 0 14px", fontSize: 15, fontWeight: 600 }}>Lịch sử chuyển giai đoạn ({historyList.length})</h4>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Giai đoạn trước</th>
                  <th>Giai đoạn sau</th>
                  <th>Phiên bản</th>
                  <th>Thời gian</th>
                </tr>
              </thead>
              <tbody>
                {historyList.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: "center", padding: 24, color: "var(--ws-muted)" }}>
                      Chưa có lịch sử chuyển giai đoạn nào.
                    </td>
                  </tr>
                ) : (
                  historyList.map((evt, idx) => (
                    <tr key={idx}>
                      <td>
                        <span className="app-badge draft">
                          {STAGE_LABELS[String(evt.from_stage)] || String(evt.from_stage)}
                        </span>
                      </td>
                      <td>
                        <span className={`app-badge ${evt.to_stage === "won" ? "published" : "draft"}`}>
                          {STAGE_LABELS[String(evt.to_stage)] || String(evt.to_stage)}
                        </span>
                      </td>
                      <td>v{String(evt.opportunity_lock_version || 1)}</td>
                      <td>{formatDateVi(evt.created_at)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* HPDI [I] Context Assistant for ERP & CRM record detail */}
      {(isRequestResource ||
        resource === "materials" ||
        resource === "receipts" ||
        resource === "customers" ||
        resource === "opportunities") && (
        <div style={{ marginTop: 20 }}>
          <ContextAssistantCard
            appId={appId}
            featureId={featureId}
            resource={resource}
            recordId={recordId}
            roleId={currentRole?.id}
            aiEnabled={aiEnabled}
            isMock={dataSource.isMock}
            label="Trợ lý ngữ cảnh bản ghi"
            testId="record-hpdi-i"
          />
        </div>
      )}
    </div>
  );
}
