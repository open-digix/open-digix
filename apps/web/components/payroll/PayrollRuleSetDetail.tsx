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

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { canPayroll } from "../../lib/payroll/access";
import {
  approveRuleSetAction,
  getPayrollAccessAction,
  getRuleSetAction,
  rejectRuleSetAction,
} from "../../lib/payroll/actions";
import ConfirmDialog from "../common/ConfirmDialog";
import {
  formatComponentKindVi,
  formatRoundingVi,
  generateUuid,
  PAYROLL_DEMO_NOTICE,
} from "../../lib/payroll/format";
import {
  formulaToLabels,
  inputLabel,
  ruleSetLabel,
  ruleSetLabelMap,
} from "../../lib/payroll/labels";
import type { PayrollAccess, PayrollRuleSet } from "../../lib/payroll/types";

export interface PayrollRuleSetDetailProps {
  appId: string;
  ruleSetId: string;
}

function formatDateTimeVi(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function PayrollRuleSetDetail({
  appId,
  ruleSetId,
}: PayrollRuleSetDetailProps) {
  const [ruleSet, setRuleSet] = useState<PayrollRuleSet | null>(null);
  const [access, setAccess] = useState<PayrollAccess | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);
  const [showRejectDialog, setShowRejectDialog] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [rsRes, accRes] = await Promise.all([
          getRuleSetAction(appId, ruleSetId),
          getPayrollAccessAction(appId),
        ]);
        if (!active) return;
        if (accRes.ok) {
          setAccess(accRes.data);
        }
        if (rsRes.ok) {
          setRuleSet(rsRes.data);
        } else {
          setErrorMsg(rsRes.message);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [appId, ruleSetId]);

  const canApprove =
    ruleSet !== null &&
    ruleSet.status === "draft" &&
    canPayroll(access, "rules.approve") &&
    ruleSet.createdByMembershipId !== access?.membershipId;

  const handleApprove = async () => {
    if (!ruleSet || approving) return;
    setFeedback(null);
    setApproving(true);
    try {
      const res = await approveRuleSetAction(appId, ruleSet.id, generateUuid());
      if (!res.ok) {
        setFeedback({ kind: "error", text: res.message });
        return;
      }
      setRuleSet(res.data);
      setFeedback({
        kind: "success",
        text: `Đã duyệt bộ quy tắc ${ruleSetLabel(res.data)}.`,
      });
    } finally {
      setApproving(false);
    }
  };

  const handleRejectConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleSet || rejecting) return;
    const reason = rejectReason.trim() || "Không đạt yêu cầu";
    setFeedback(null);
    setRejecting(true);
    try {
      const res = await rejectRuleSetAction(
        appId,
        ruleSet.id,
        reason,
        generateUuid(),
      );
      if (!res.ok) {
        setFeedback({ kind: "error", text: res.message });
        return;
      }
      setRuleSet(res.data);
      setShowRejectDialog(false);
      setRejectReason("");
      setFeedback({
        kind: "success",
        text: `Đã từ chối bộ quy tắc ${ruleSetLabel(res.data)}.`,
      });
    } finally {
      setRejecting(false);
    }
  };

  const backHref = `/app/${appId}/tien-luong?tab=rule_sets`;

  if (loading) {
    return (
      <div className="page" style={{ padding: 24 }}>
        <div className="panel" style={{ padding: 32, textAlign: "center" }}>
          <p style={{ margin: 0, color: "var(--ws-muted)" }}>
            Đang tải chi tiết bộ quy tắc...
          </p>
        </div>
      </div>
    );
  }

  if (errorMsg || !ruleSet) {
    return (
      <div className="page" style={{ padding: 24 }}>
        <div className="panel" style={{ padding: 28, display: "grid", gap: 12 }}>
          <h1 style={{ margin: 0, fontSize: 18 }}>Không mở được bộ quy tắc</h1>
          <p style={{ margin: 0, color: "var(--ws-muted)" }}>
            {errorMsg || "Không tìm thấy bộ quy tắc yêu cầu."}
          </p>
          <div>
            <Link href={backHref} className="button secondary">
              ← Quay lại Bộ quy tắc
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const labels = ruleSetLabelMap(ruleSet);

  return (
    <div className="page" style={{ padding: 24, display: "grid", gap: 16 }}>
      <div
        className="info-banner"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <span>{PAYROLL_DEMO_NOTICE}</span>
        <Link
          href={backHref}
          className="button secondary"
          data-testid="btn-back-to-rulesets"
        >
          ← Quay lại Bộ quy tắc
        </Link>
      </div>

      {feedback && (
        <div
          role="alert"
          className="info-banner"
          style={{
            borderColor:
              feedback.kind === "success"
                ? "var(--ws-success)"
                : "var(--ws-danger)",
          }}
        >
          {feedback.text}
        </div>
      )}

      {/* Thông tin chung */}
      <section className="panel" style={{ padding: 20, display: "grid", gap: 14 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div>
            <h1 style={{ margin: "0 0 6px", fontSize: 20 }}>{ruleSet.name}</h1>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <span style={{ fontSize: 13, color: "var(--ws-muted)" }}>
                Phiên bản {ruleSet.revision}
              </span>
              <span
                className={`app-badge ${
                  ruleSet.status === "approved"
                    ? "published"
                    : ruleSet.status === "rejected"
                      ? "failed"
                      : "draft"
                }`}
              >
                {ruleSet.status === "approved"
                  ? "Đã duyệt"
                  : ruleSet.status === "rejected"
                    ? "Đã từ chối"
                    : "Bản nháp"}
              </span>
            </div>
          </div>

          {canApprove && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="button primary"
                disabled={approving || rejecting}
                onClick={() => void handleApprove()}
                data-testid="btn-approve-ruleset-detail"
              >
                {approving ? "Đang duyệt..." : "Duyệt bộ quy tắc"}
              </button>
              <button
                type="button"
                className="button secondary"
                style={{ color: "var(--ws-danger)" }}
                disabled={approving || rejecting}
                onClick={() => {
                  setRejectReason("");
                  setShowRejectDialog(true);
                }}
                data-testid="btn-reject-ruleset-detail"
              >
                Từ chối
              </button>
            </div>
          )}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: 12,
            paddingTop: 10,
            borderTop: "1px solid var(--ws-line)",
            fontSize: 13,
          }}
        >
          <div>
            <div style={{ color: "var(--ws-muted)", fontSize: 12 }}>Ngày tạo</div>
            <div>{formatDateTimeVi(ruleSet.createdAt)}</div>
          </div>
          <div>
            <div style={{ color: "var(--ws-muted)", fontSize: 12 }}>Ngày duyệt</div>
            <div>{formatDateTimeVi(ruleSet.approvedAt)}</div>
          </div>
          <div>
            <div style={{ color: "var(--ws-muted)", fontSize: 12 }}>Số khoản lương</div>
            <div>{ruleSet.components.length} khoản</div>
          </div>
        </div>
      </section>

      {/* Dữ liệu đầu vào */}
      <section className="panel" style={{ padding: 20, display: "grid", gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: 16 }}>
          Dữ liệu đầu vào cần nhập ({ruleSet.inputs.length})
        </h2>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {ruleSet.inputs.map((code) => (
            <span
              key={code}
              className="app-badge draft"
              style={{ fontSize: 12, padding: "4px 10px" }}
            >
              {inputLabel(code)}
            </span>
          ))}
        </div>
      </section>

      {/* Chi tiết các khoản lương */}
      <section className="panel" style={{ padding: 20, display: "grid", gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 16 }}>
          Các khoản trên phiếu lương ({ruleSet.components.length})
        </h2>
        <div style={{ overflowX: "auto" }}>
          <table className="data-table" style={{ width: "100%" }}>
            <thead>
              <tr>
                <th style={{ whiteSpace: "nowrap" }}>STT</th>
                <th>Tên khoản lương</th>
                <th style={{ whiteSpace: "nowrap" }}>Loại</th>
                <th>Cách tính (công thức)</th>
                <th style={{ whiteSpace: "nowrap" }}>Làm tròn</th>
              </tr>
            </thead>
            <tbody>
              {ruleSet.components.map((c, idx) => (
                <tr key={c.code}>
                  <td style={{ whiteSpace: "nowrap" }}>{idx + 1}</td>
                  <td>
                    <strong>{c.name}</strong>
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {formatComponentKindVi(c.kind)}
                  </td>
                  <td>{formulaToLabels(c.formula, labels)}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {formatRoundingVi(c.rounding)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmDialog
        isOpen={showRejectDialog}
        onClose={() => {
          if (!rejecting) setShowRejectDialog(false);
        }}
        title="Từ chối bộ quy tắc"
        description={`Nhập lý do từ chối bộ quy tắc ${ruleSetLabel(ruleSet)}.`}
      >
        <form onSubmit={(e) => void handleRejectConfirm(e)} style={{ display: "grid", gap: 12, marginTop: 12 }}>
          <input
            className="input"
            type="text"
            placeholder="Lý do từ chối (ví dụ: Sai tỷ lệ phụ cấp)"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            data-testid="input-reject-ruleset-reason"
          />
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button
              type="button"
              className="button secondary"
              onClick={() => setShowRejectDialog(false)}
              disabled={rejecting}
            >
              Hủy
            </button>
            <button
              type="submit"
              className="button primary"
              style={{ backgroundColor: "var(--ws-danger)", borderColor: "var(--ws-danger)" }}
              disabled={rejecting}
              data-testid="btn-confirm-reject-ruleset"
            >
              {rejecting ? "Đang từ chối..." : "Xác nhận từ chối"}
            </button>
          </div>
        </form>
      </ConfirmDialog>
    </div>
  );
}
