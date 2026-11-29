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
}

const STAGE_LABELS: Record<string, string> = {
  new: "Mới",
  qualified: "Đã xác định",
  proposal: "Đề xuất",
  won: "Thắng",
};

const STAGE_ORDER = ["new", "qualified", "proposal", "won"] as const;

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

export default function RecordDetailView({
  appId,
  pageId,
  recordId,
  resource,
  featureId,
  dataSource,
  onBack,
}: RecordDetailViewProps) {
  const [record, setRecord] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Contacts state for customer detail
  const [contacts, setContacts] = useState<Record<string, unknown>[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [showAddContact, setShowAddContact] = useState(false);
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [submittingContact, setSubmittingContact] = useState(false);
  const [contactFeedback, setContactFeedback] = useState<string | null>(null);

  // Advance action state for opportunity detail
  const [advancing, setAdvancing] = useState(false);
  const [advanceConflict, setAdvanceConflict] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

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
      // Mock mode or error fallback
      setContacts([]);
    } finally {
      setLoadingContacts(false);
    }
  }, [dataSource, resource, recordId]);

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

  // Back link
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
        <Link href={backHref} className="button secondary">
          ← Quay lại danh sách
        </Link>
      </div>
    );
  }

  // Record field extractors
  const recordName = String(record.name || record.title || record.customerCode || record.code || recordId);
  const codeVal = String(record.customer_code || record.customerCode || record.code || record.id || recordId);
  const currentStage = String(record.stage || "");
  const lockVersion = record.lock_version ?? record.lockVersion;
  const historyList = Array.isArray(record.history) ? (record.history as Record<string, unknown>[]) : [];

  // Next stage calculation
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
        </div>
      </div>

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
          ) : (
            Object.entries(record)
              .filter(([k]) => k !== "history")
              .slice(0, 6)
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
