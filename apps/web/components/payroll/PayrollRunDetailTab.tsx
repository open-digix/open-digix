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

import { canPayroll } from "../../lib/payroll/access";
import React, { useEffect, useMemo, useState } from "react";
import {
  approvePayrollRunAction,
  getInputBatchAction,
  rejectPayrollRunAction,
  submitPayrollRunAction,
} from "../../lib/payroll/actions";
import {
  formatBlockedReasonVi,
  formatRunStatusVi,
  formatVndAmount,
  generateUuid,
  PAYROLL_DEMO_NOTICE,
} from "../../lib/payroll/format";
import { inputLabel } from "../../lib/payroll/labels";
import WorkspaceLoadingSkeleton from "../workspace/WorkspaceLoadingSkeleton";
import styles from "./PayrollWorkspace.module.css";
import type {
  PayrollAccess,
  PayrollInputBatchDetail,
  PayrollRuleSet,
  PayrollRun,
  PayrollRunDetail,
} from "../../lib/payroll/types";

interface PayrollRunDetailTabProps {
  appId: string;
  runDetail: PayrollRunDetail | null;
  loading: boolean;
  periodRuns: PayrollRun[];
  ruleSets?: PayrollRuleSet[];
  onRefreshRun: (runId: string) => Promise<void>;
  onRefreshPeriod: () => Promise<void>;
  /** Quyền của người đang đăng nhập; chỉ dùng để ẩn/hiện nút. */
  access?: PayrollAccess | null;
}

export default function PayrollRunDetailTab({
  appId,
  runDetail,
  loading,
  periodRuns,
  ruleSets = [],
  onRefreshRun,
  onRefreshPeriod,
  access,
}: PayrollRunDetailTabProps) {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error" | "conflict";
    text: string;
  } | null>(null);
  const [batchLinesByEmpId, setBatchLinesByEmpId] = useState<
    Map<string, PayrollInputBatchDetail["lines"][number]>
  >(() => new Map());

  const hasMissingInputLine = Boolean(
    runDetail?.lines.some(
      (l) => l.status === "blocked" && l.errorCode === "MISSING_INPUT",
    ),
  );
  const canReadInputs = canPayroll(access, "inputs.read");

  useEffect(() => {
    let active = true;
    if (!runDetail || !hasMissingInputLine || !canReadInputs) {
      return;
    }
    void getInputBatchAction(appId, runDetail.periodId, runDetail.inputBatchId)
      .then((res) => {
        if (!active || !res.ok) return;
        const map = new Map<string, PayrollInputBatchDetail["lines"][number]>();
        for (const item of res.data.lines) {
          map.set(item.employeeRecordId, item);
        }
        setBatchLinesByEmpId(map);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [appId, runDetail, hasMissingInputLine, canReadInputs]);

  const activeRuleSet = useMemo(
    () => ruleSets.find((r) => r.id === runDetail?.ruleSetId) ?? null,
    [ruleSets, runDetail?.ruleSetId],
  );

  const formatLineBlockedReason = (
    employeeRecordId: string,
    errorCode: string | null,
  ): string => {
    if (errorCode === "MISSING_INPUT" && activeRuleSet) {
      const batchLine = batchLinesByEmpId.get(employeeRecordId);
      if (batchLine) {
        const missing = activeRuleSet.inputs.filter((code) => {
          const val = batchLine.values?.[code];
          return val === undefined || val === null || String(val).trim() === "";
        });
        if (missing.length > 0) {
          return `Thiếu ${missing.map(inputLabel).join(", ")}`;
        }
      }
    }
    return formatBlockedReasonVi(errorCode);
  };

  const componentColumns = useMemo(() => {
    if (!runDetail) return [];
    const seen = new Map<string, string>();
    for (const line of runDetail.lines) {
      for (const comp of line.components || []) {
        if (!seen.has(comp.code)) {
          seen.set(comp.code, comp.name || comp.code);
        }
      }
    }
    return Array.from(seen.entries()).map(([code, name]) => ({ code, name }));
  }, [runDetail]);

  const supersedingRunNo = useMemo(() => {
    if (!runDetail || runDetail.status !== "superseded") return null;
    const newer = periodRuns
      .filter((r) => r.runNo > runDetail.runNo)
      .sort((a, b) => a.runNo - b.runNo);
    return newer[0]?.runNo ?? runDetail.runNo + 1;
  }, [runDetail, periodRuns]);

  if (loading) {
    return <WorkspaceLoadingSkeleton label="Đang tải chi tiết lần tính" fullPage={false} variant="table" rows={4} />;
  }

  if (!runDetail) {
    return (
      <div className="panel" style={{ padding: 24 }}>
        <p style={{ margin: 0, color: "var(--ws-muted)" }}>
          Chọn một lần tính ở tab Kỳ lương để xem bảng tính chi tiết.
        </p>
      </div>
    );
  }

  const hasBlocked = runDetail.blockedCount > 0;
  // Người lập hoặc người gửi không được tự duyệt: ẩn nút với họ.
  const isOwnRun = Boolean(
    access &&
      runDetail &&
      (runDetail.createdByMembershipId === access.membershipId ||
        runDetail.submittedByMembershipId === access.membershipId),
  );

  const handleSubmit = async () => {
    if (busyAction || hasBlocked) return;
    setFeedback(null);
    setBusyAction("submit");
    try {
      const res = await submitPayrollRunAction(
        appId,
        runDetail.id,
        runDetail.version,
        generateUuid(),
      );
      if (!res.ok) {
        setFeedback({
          kind: res.code === "VERSION_CONFLICT" ? "conflict" : "error",
          text: res.message,
        });
        return;
      }
      setFeedback({
        kind: "success",
        text: `Đã gửi duyệt lần tính #${runDetail.runNo}.`,
      });
      await onRefreshRun(runDetail.id);
      await onRefreshPeriod();
    } finally {
      setBusyAction(null);
    }
  };

  const handleApprove = async () => {
    if (busyAction) return;
    setFeedback(null);
    setBusyAction("approve");
    try {
      const res = await approvePayrollRunAction(
        appId,
        runDetail.id,
        runDetail.version,
        generateUuid(),
      );
      if (!res.ok) {
        setFeedback({
          kind: res.code === "VERSION_CONFLICT" ? "conflict" : "error",
          text: res.message,
        });
        return;
      }
      setFeedback({
        kind: "success",
        text: `Đã duyệt lần tính #${runDetail.runNo}. Kỳ lương đã chuyển sang Đã chốt.`,
      });
      await onRefreshRun(runDetail.id);
      await onRefreshPeriod();
    } finally {
      setBusyAction(null);
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyAction) return;
    const trimmed = rejectReason.trim();
    if (!trimmed) {
      setFeedback({ kind: "error", text: "Vui lòng nhập lý do từ chối." });
      return;
    }
    setFeedback(null);
    setBusyAction("reject");
    try {
      const res = await rejectPayrollRunAction(
        appId,
        runDetail.id,
        runDetail.version,
        trimmed,
        generateUuid(),
      );
      if (!res.ok) {
        setFeedback({
          kind: res.code === "VERSION_CONFLICT" ? "conflict" : "error",
          text: res.message,
        });
        return;
      }
      setRejectOpen(false);
      setRejectReason("");
      setFeedback({
        kind: "success",
        text: `Đã từ chối lần tính #${runDetail.runNo}.`,
      });
      await onRefreshRun(runDetail.id);
      await onRefreshPeriod();
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="info-banner" data-testid="payroll-demo-notice">
        {PAYROLL_DEMO_NOTICE}
      </div>

      {runDetail.status === "superseded" && supersedingRunNo !== null && (
        <div className="info-banner" data-testid="payroll-superseded-notice">
          Đã bị thay bởi lần tính #{supersedingRunNo}
        </div>
      )}

      {feedback && (
        <div
          role="alert"
          className="info-banner"
          style={{
            borderColor:
              feedback.kind === "success"
                ? "var(--ws-success)"
                : "var(--ws-danger)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
          }}
        >
          <span>{feedback.text}</span>
          {feedback.kind === "conflict" && (
            <button
              type="button"
              className="button secondary"
              onClick={() => {
                setFeedback(null);
                void onRefreshRun(runDetail.id);
                void onRefreshPeriod();
              }}
            >
              Tải lại
            </button>
          )}
        </div>
      )}

      <section className="panel" style={{ padding: 20 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            flexWrap: "wrap",
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div>
            <div className={styles.runTitleRow}>
              <h2 className={styles.runTitle}>Lần tính #{runDetail.runNo}</h2>
              <span
                className={styles.runStatus}
                data-status={runDetail.status}
                role="status"
                aria-label={`Trạng thái: ${formatRunStatusVi(runDetail.status)}`}
              >
                {runDetail.status === "approved" && (
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="m4 10 4 4 8-8" stroke="currentColor" strokeWidth="2"
                      strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
                {formatRunStatusVi(runDetail.status)}
              </span>
            </div>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--ws-muted)" }}>
              Tổng thu nhập: <strong>{formatVndAmount(runDetail.totalGross)}</strong> ·{" "}
              Khấu trừ: <strong>{formatVndAmount(runDetail.totalDeductions)}</strong> ·{" "}
              Thực lĩnh: <strong>{formatVndAmount(runDetail.totalNet)}</strong>
            </p>
            {runDetail.decisionReason && (
              <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--ws-danger)" }}>
                Lý do từ chối: {runDetail.decisionReason}
              </p>
            )}
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <span
              className={`app-badge ${hasBlocked ? "failed" : "published"}`}
              style={{
                fontSize: 12,
                padding: "4px 10px",
                ...(hasBlocked
                  ? {
                      background: "var(--ws-bg-danger-soft, transparent)",
                      color: "var(--ws-danger)",
                      border: "1px solid var(--ws-danger)",
                    }
                  : {}),
              }}
              data-testid="payroll-run-error-count"
            >
              Lỗi: {runDetail.blockedCount}
            </span>
            {runDetail.status === "draft" && canPayroll(access, "runs.submit") && (
              <button
                type="button"
                className="button primary"
                disabled={hasBlocked || busyAction !== null}
                onClick={() => void handleSubmit()}
                data-testid="btn-submit-run"
              >
                {busyAction === "submit" ? "Đang gửi..." : "Gửi duyệt"}
              </button>
            )}

            {runDetail.status === "submitted" && isOwnRun && (
              <span style={{ fontSize: 12, color: "var(--ws-muted)" }}>
                Đang chờ người khác duyệt.
              </span>
            )}
            {runDetail.status === "submitted" && !isOwnRun && (
              <>
                {canPayroll(access, "runs.approve") && (
                  <button
                    type="button"
                    className="button primary"
                    disabled={busyAction !== null}
                    onClick={() => void handleApprove()}
                    data-testid="btn-approve-run"
                  >
                    {busyAction === "approve" ? "Đang duyệt..." : "Duyệt"}
                  </button>
                )}
                {canPayroll(access, "runs.reject") && (
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busyAction !== null}
                    onClick={() => setRejectOpen((v) => !v)}
                    data-testid="btn-reject-run"
                  >
                    Từ chối
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {runDetail.status === "draft" && hasBlocked && (
          <div
            className="info-banner"
            style={{ borderColor: "var(--ws-warning)", marginBottom: 14 }}
            data-testid="blocked-submit-explanation"
          >
            Không thể gửi duyệt khi còn {runDetail.blockedCount} dòng bị chặn. Hãy
            bổ sung dữ liệu đầu vào và tính lại.
          </div>
        )}

        {rejectOpen && runDetail.status === "submitted" && (
          <form
            onSubmit={handleReject}
            style={{
              display: "grid",
              gap: 8,
              padding: 12,
              borderRadius: 8,
              border: "1px solid var(--ws-border)",
              marginBottom: 14,
            }}
          >
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
              <span>Lý do từ chối *</span>
              <textarea
                className="input"
                rows={2}
                required
                placeholder="Nhập lý do từ chối lần tính..."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
            </label>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="submit"
                className="button primary"
                disabled={busyAction !== null}
              >
                {busyAction === "reject" ? "Đang gửi..." : "Xác nhận từ chối"}
              </button>
              <button
                type="button"
                className="button secondary"
                onClick={() => setRejectOpen(false)}
              >
                Hủy
              </button>
            </div>
          </form>
        )}

        {/* Bảng nhân viên × thành phần */}
        <div style={{ overflowX: "auto" }}>
          <table className="data-table" style={{ width: "100%" }}>
            <thead>
              <tr>
                <th>Mã NV</th>
                <th>Họ tên</th>
                <th>Trạng thái</th>
                {componentColumns.map((col) => (
                  <th key={col.code}>{col.name}</th>
                ))}
                <th>Tổng thu nhập</th>
                <th>Khấu trừ</th>
                <th>Thực lĩnh</th>
              </tr>
            </thead>
            <tbody>
              {runDetail.lines.map((line) => {
                const blocked = line.status === "blocked";
                const compMap = new Map(
                  (line.components || []).map((c) => [c.code, c]),
                );
                return (
                  <tr
                    key={line.employeeRecordId}
                    data-testid={`payroll-line-${line.employeeCode}`}
                  >
                    <td>
                      <strong>{line.employeeCode}</strong>
                    </td>
                    <td>{line.fullName}</td>
                    <td>
                      {blocked ? (
                        <span
                          style={{ color: "var(--ws-danger)", fontWeight: 600 }}
                        >
                          {formatLineBlockedReason(
                            line.employeeRecordId,
                            line.errorCode,
                          )}
                        </span>
                      ) : (
                        <span className="app-badge published">Hợp lệ</span>
                      )}
                    </td>
                    {componentColumns.map((col) => {
                      const val = compMap.get(col.code);
                      return (
                        <td key={col.code}>
                          {blocked ? "—" : formatVndAmount(val?.amount)}
                        </td>
                      );
                    })}
                    <td>{blocked ? "—" : formatVndAmount(line.gross)}</td>
                    <td>{blocked ? "—" : formatVndAmount(line.deductions)}</td>
                    <td>
                      <strong>{blocked ? "—" : formatVndAmount(line.net)}</strong>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
