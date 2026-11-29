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
import Link from "next/link";
import type { DataSource } from "@/lib/app-runtime/types";

export interface RecordDetailViewProps {
  appId: string;
  pageId: string;
  recordId: string;
  resource: string;
  featureId?: string;
  dataSource: DataSource;
  onBack?: () => void;
  currentMembershipId?: string;
  userRoles?: string[];
}

const STAGE_LABELS: Record<string, string> = {
  new: "Mới",
  qualified: "Đã xác định",
  proposal: "Đề xuất",
  won: "Thắng",
};

const STAGE_ORDER = ["new", "qualified", "proposal", "won"] as const;

const REQUEST_STATUS_CONFIG: Record<string, { label: string; className: string }> = {
  draft: { label: "Nháp", className: "draft" },
  submitted: { label: "Chờ duyệt", className: "draft" },
  approved: { label: "Đã duyệt", className: "published" },
  rejected: { label: "Từ chối", className: "draft" },
};

function formatDateVi(val: unknown): string {
  if (!val) return "—";
  try {
    const d = new Date(String(val));
    if (Number.isNaN(d.getTime())) return String(val);
    const day = String(d.getDate()).padStart(2, "0");
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const year = d.getFullYear();
    const hours = String(d.getHours()).padStart(2, "0");
    const minutes = String(d.getMinutes()).padStart(2, "0");
    return `${day}/${month}/${year} ${hours}:${minutes}`;
  } catch {
    return String(val);
  }
}

function renderMembershipText(id: unknown, currentId?: string): string {
  if (!id) return "—";
  const str = String(id);
  if (currentId && str === currentId) return "Bạn";
  return str.length > 8 ? `${str.slice(0, 8)}...` : str;
}

export default function RecordDetailView({
  appId,
  pageId,
  recordId,
  resource,
  featureId,
  dataSource,
  onBack,
  currentMembershipId,
}: RecordDetailViewProps) {
  const [record, setRecord] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState<string | null>(null);

  // ERP: Material edit note state
  const [showEditNote, setShowEditNote] = useState(false);
  const [noteContent, setNoteContent] = useState("");
  const [submittingNote, setSubmittingNote] = useState(false);

  // ERP: History timeline state
  const [auditHistory, setAuditHistory] = useState<Record<string, unknown>[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const isRequestResource =
    resource === "requests" ||
    resource === "purchase-requests" ||
    resource === "purchase_requests";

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
          : err instanceof Error
          ? err.message
          : "Lỗi tải chi tiết bản ghi."
      );
    } finally {
      setLoading(false);
    }
  }, [dataSource, resource, recordId, featureId]);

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
  }, [dataSource, resource, recordId, featureId]);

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

  // CRM: Advance opportunity handler
  const handleAdvance = async () => {
    if (!record || advancing) return;
    const currentStage = String(record.stage || "new");
    if (currentStage === "won") return;

    const currentVersion = Number(record.lock_version ?? record.lockVersion ?? 1);
    setAdvancing(true);
    setAdvanceConflict(null);
    setActionSuccess(null);

    const idempotencyKey =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `adv-${Date.now()}`;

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

    setAdvancing(false);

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
          await fetchRecord();
        } else {
          if (res.status === 409 || res.code === "VERSION_CONFLICT") {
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
          setShowRejectForm(false);
          setRejectReason("");
          setRejectError(null);
          await fetchRecord();
          await fetchHistory();
        } else {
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

  const backHref = `/app/${appId}/${pageId}`;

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
  if (errorStatus === 404 || !record) {
    return (
      <div className="panel" style={{ padding: 36, textAlign: "center" }} data-testid="detail-not-found">
        <div className="info-banner" style={{ marginBottom: 16 }} role="alert">
          <strong>Không tìm thấy bản ghi</strong>
        </div>
        <p style={{ color: "var(--ws-muted)", marginBottom: 20, fontSize: 14 }}>
          Bản ghi với mã <code style={{ fontWeight: 600 }}>{recordId}</code> không tồn tại hoặc đã bị xóa.
        </p>
        {onBack ? (
          <button type="button" onClick={onBack} className="button secondary">
            ← Quay lại danh sách
          </button>
        ) : (
          <Link href={backHref} className="button secondary">
            ← Quay lại danh sách
          </Link>
        )}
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
        {onBack ? (
          <button type="button" onClick={onBack} className="button secondary">
            ← Quay lại danh sách
          </button>
        ) : (
          <Link href={backHref} className="button secondary">
            ← Quay lại danh sách
          </Link>
        )}
      </div>
    );
  }

  // Record field extractors
  const recordName = String(
    record.name ||
    record.title ||
    record.businessRecordId ||
    record.business_record_id ||
    record.sku ||
    record.customerCode ||
    record.code ||
    recordId
  );
  const codeVal = String(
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
  const requesterId = String(record.requesterMembershipId || record.requester_membership_id || "");
  const approverId = String(record.approverMembershipId || record.approver_membership_id || "");
  const isRequesterUser = Boolean(currentMembershipId && requesterId && requesterId === currentMembershipId);

  // CRM Next stage calculation
  const stageIndex = STAGE_ORDER.indexOf(currentStage as typeof STAGE_ORDER[number]);
  const isWon = currentStage === "won";
  const nextStage = stageIndex >= 0 && stageIndex < STAGE_ORDER.length - 1 ? STAGE_ORDER[stageIndex + 1] : null;

  return (
    <div className="record-detail-view" data-testid="record-detail-view">
      {/* Header bar */}
      <div className="panel" style={{ padding: "16px 20px", marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ marginBottom: 6 }}>
              {onBack ? (
                <button
                  type="button"
                  onClick={onBack}
                  className="button secondary"
                  style={{ padding: "4px 10px", fontSize: 12, height: "auto" }}
                >
                  ← Quay lại danh sách
                </button>
              ) : (
                <Link
                  href={backHref}
                  className="button secondary"
                  style={{ padding: "4px 10px", fontSize: 12, height: "auto" }}
                >
                  ← Quay lại danh sách
                </Link>
              )}
            </div>
            <h3 style={{ margin: "4px 0 2px", fontSize: 18, fontWeight: 700, color: "var(--ws-text)" }}>
              {recordName}
            </h3>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
              <span className="badge" style={{ fontSize: 11, background: "var(--ws-bg-soft)", color: "var(--ws-accent)" }}>
                Mã: {codeVal}
              </span>
              {currentStage && (
                <span className={`app-badge ${isWon ? "published" : "draft"}`}>
                  Giai đoạn: {STAGE_LABELS[currentStage] || currentStage}
                </span>
              )}
              {isRequestResource && requestStatus && (
                <span className={`app-badge ${REQUEST_STATUS_CONFIG[requestStatus]?.className || "draft"}`}>
                  Trạng thái: {REQUEST_STATUS_CONFIG[requestStatus]?.label || requestStatus}
                </span>
              )}
              {lockVersion !== undefined && (
                <span className="badge" style={{ fontSize: 11 }}>
                  Phiên bản: v{String(lockVersion)}
                </span>
              )}
            </div>
          </div>

          {/* Action Button: Advance stage for opportunities */}
          {resource === "opportunities" && (
            <div>
              <button
                type="button"
                disabled={isWon || advancing}
                onClick={handleAdvance}
                className="button primary"
                style={{ height: 38 }}
              >
                {advancing
                  ? "Đang chuyển..."
                  : isWon
                  ? "Đã đạt: Thắng"
                  : `Chuyển giai đoạn (${STAGE_LABELS[nextStage || ""] || nextStage})`}
              </button>
            </div>
          )}

          {/* Action Buttons: Workflow for Purchase Requests */}
          {isRequestResource && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              {requestStatus === "draft" && (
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
                      <button
                        type="button"
                        disabled={isProcessingAction}
                        onClick={() => handleRequestAction("approve")}
                        className="button primary"
                        style={{ height: 38 }}
                      >
                        {isProcessingAction ? "Đang duyệt..." : "Phê duyệt"}
                      </button>
                      <button
                        type="button"
                        disabled={isProcessingAction}
                        onClick={() => {
                          setShowRejectForm(!showRejectForm);
                          setRejectError(null);
                        }}
                        className="button secondary"
                        style={{
                          height: 38,
                          color: "var(--ws-danger)",
                          borderColor: "var(--ws-border-danger-soft, var(--ws-border))",
                        }}
                      >
                        {showRejectForm ? "Đóng form từ chối" : "Từ chối"}
                      </button>
                    </>
                  )}
                </>
              )}

              {requestStatus === "approved" && (
                <button
                  type="button"
                  disabled={isProcessingAction}
                  onClick={() => handleRequestAction("receive")}
                  className="button primary"
                  style={{ height: 38 }}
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

      {/* Rejection Form Box */}
      {isRequestResource && showRejectForm && (
        <div
          className="panel"
          style={{
            padding: 16,
            marginBottom: 20,
            border: "1px solid var(--ws-border-danger-soft, var(--ws-danger))",
            background: "var(--ws-bg-surface-2)",
          }}
          data-testid="reject-request-form"
        >
          <h5 style={{ margin: "0 0 8px", fontSize: 14, fontWeight: 600, color: "var(--ws-danger)" }}>
            Nhập lý do từ chối yêu cầu mua
          </h5>
          <p style={{ margin: "0 0 12px", fontSize: 12, color: "var(--ws-muted)" }}>
            Lý do từ chối là bắt buộc để người đề xuất nắm được thông tin điều chỉnh.
          </p>
          <textarea
            value={rejectReason}
            onChange={(e) => {
              setRejectReason(e.target.value);
              if (rejectError) setRejectError(null);
            }}
            placeholder="Ví dụ: Vượt ngân sách dự kiến của phòng ban..."
            rows={3}
            className="input"
            style={{ width: "100%", marginBottom: 8, padding: 8, resize: "vertical" }}
          />
          {rejectError && (
            <p style={{ margin: "0 0 10px", fontSize: 12, color: "var(--ws-danger)" }}>
              {rejectError}
            </p>
          )}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button
              type="button"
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
            >
              {isProcessingAction ? "Đang xử lý..." : "Xác nhận từ chối"}
            </button>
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
            <strong style={{ color: "var(--ws-danger)" }}>Lý do từ chối:</strong>{" "}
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
            <strong style={{ color: "var(--ws-warning)" }}>Xung đột dữ liệu:</strong> {advanceConflict}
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

      {/* Main Info Card */}
      <div className="panel" style={{ padding: 20, marginBottom: 20 }}>
        <h4 style={{ margin: "0 0 16px", fontSize: 15, fontWeight: 600 }}>Thông tin chi tiết</h4>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16 }}>
          {resource === "customers" ? (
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
                <span style={{ fontSize: 14 }}>{String(record.customer_id || record.customerId || "—")}</span>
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
                  Mã chứng từ (Business Record ID)
                </label>
                <strong style={{ fontSize: 14 }}>
                  {String(record.businessRecordId || record.business_record_id || record.id)}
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
                <span style={{ fontSize: 14 }}>{formatDateVi(record.createdAt || record.created_at)}</span>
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
                <strong style={{ fontSize: 14 }}>{String(record.id || "—")}</strong>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                  Mã yêu cầu mua
                </label>
                <span style={{ fontSize: 14 }}>
                  {String(record.purchaseRequestId || record.purchase_request_id || "—")}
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
              .filter(([k]) => k !== "history" && k !== "lines")
              .slice(0, 8)
              .map(([key, val]) => (
                <div key={key}>
                  <label style={{ display: "block", fontSize: 12, color: "var(--ws-muted)", marginBottom: 2 }}>
                    {key}
                  </label>
                  <span style={{ fontSize: 14 }}>{String(val ?? "—")}</span>
                </div>
              ))
          )}
        </div>
      </div>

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
                        <strong>{matInfo?.sku || String(line.sku || matId.slice(0, 8))}</strong>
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
                    const actionName = String(entry.action || "");
                    const actor = renderMembershipText(entry.actorMembershipId, currentMembershipId);
                    return (
                      <tr key={idx}>
                        <td>{formatDateVi(entry.occurredAt || entry.created_at)}</td>
                        <td>
                          <span className="badge" style={{ fontSize: 11 }}>
                            {actionName || "Thao tác"}
                          </span>
                        </td>
                        <td>{actor}</td>
                        <td>
                          <span
                            className={`app-badge ${entry.result === "success" ? "published" : "draft"}`}
                          >
                            {String(entry.result || "Thành công")}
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
                      <td>{formatDateVi(ct.created_at)}</td>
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
    </div>
  );
}
