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

import React, { useEffect, useRef, useState } from "react";
import {
  formatComponentKindVi,
  formatIsoDateVi,
  formatVndAmount,
} from "../../lib/payroll/format";
import type { PayrollPayslip } from "../../lib/payroll/types";

interface PayrollMyPayslipsTabProps {
  payslips: PayrollPayslip[];
  loading: boolean;
  error: string | null;
  onReload: () => Promise<void>;
}

export default function PayrollMyPayslipsTab({
  payslips,
  loading,
  error,
  onReload,
}: PayrollMyPayslipsTabProps) {
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const detailRef = useRef<HTMLElement | null>(null);

  // Mở phiếu thì cuộn tới phần chi tiết (trên điện thoại phần này nằm dưới bảng).
  useEffect(() => {
    if (selectedRunId) detailRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }, [selectedRunId]);

  if (loading) {
    return (
      <div className="panel" style={{ padding: 24 }}>
        <p style={{ margin: 0, color: "var(--ws-muted)" }}>
          Đang tải phiếu lương của bạn...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="panel" style={{ padding: 24 }}>
        <div className="info-banner" role="alert" style={{ borderColor: "var(--ws-danger)" }}>
          {error}
        </div>
        <button
          type="button"
          className="button secondary"
          style={{ marginTop: 12 }}
          onClick={() => void onReload()}
        >
          Tải lại
        </button>
      </div>
    );
  }

  if (payslips.length === 0) {
    return (
      <div className="panel" style={{ padding: 24 }} data-testid="empty-payslips">
        <p style={{ margin: 0, color: "var(--ws-muted)" }}>
          Chưa có phiếu lương đã duyệt
        </p>
      </div>
    );
  }

  const activeSlip = payslips.find((p) => p.runId === selectedRunId) ?? null;

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <section className="panel" style={{ padding: 20 }}>
        <h2 style={{ margin: "0 0 12px", fontSize: 16 }}>
          Phiếu lương đã duyệt của tôi ({payslips.length})
        </h2>
        <div style={{ overflowX: "auto" }}>
          <table className="data-table" style={{ width: "100%" }}>
            <thead>
              <tr>
                <th>Kỳ lương</th>
                <th>Thời gian</th>
                <th>Lần tính</th>
                <th>Tổng thu nhập</th>
                <th>Khấu trừ</th>
                <th>Thực lĩnh</th>
                <th>Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {payslips.map((slip) => (
                <tr key={`${slip.periodId}-${slip.runId}`}>
                  <td>
                    <strong>{slip.periodCode}</strong> — {slip.periodName}
                  </td>
                  <td>
                    {formatIsoDateVi(slip.startDate)} → {formatIsoDateVi(slip.endDate)}
                  </td>
                  <td>#{slip.runNo}</td>
                  <td>{formatVndAmount(slip.gross)}</td>
                  <td>{formatVndAmount(slip.deductions)}</td>
                  <td>
                    <strong>{formatVndAmount(slip.net)}</strong>
                  </td>
                  <td>
                    <button
                      type="button"
                      className={`button ${activeSlip?.runId === slip.runId ? "secondary" : "primary"}`}
                      aria-expanded={activeSlip?.runId === slip.runId}
                      data-testid={`btn-view-payslip-${slip.runId}`}
                      onClick={() =>
                        setSelectedRunId((prev) => (prev === slip.runId ? null : slip.runId))
                      }
                    >
                      {activeSlip?.runId === slip.runId ? "Đóng phiếu" : "Xem phiếu"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {activeSlip && (
        <section
          ref={detailRef}
          className="panel"
          style={{ padding: 20, overflowX: "auto" }}
          data-testid="payslip-detail"
        >
          <h3 style={{ margin: "0 0 8px", fontSize: 15 }}>
            Chi tiết phiếu lương — {activeSlip.periodCode} ({activeSlip.fullName} ·{" "}
            {activeSlip.employeeCode})
          </h3>
          <p style={{ margin: "0 0 14px", fontSize: 13, color: "var(--ws-muted)" }}>
            Kỳ: {formatIsoDateVi(activeSlip.startDate)} →{" "}
            {formatIsoDateVi(activeSlip.endDate)} · Duyệt lúc:{" "}
            {new Date(activeSlip.approvedAt).toLocaleString("vi-VN", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: 12,
              marginBottom: 16,
            }}
          >
            <div
              style={{
                padding: "10px 14px",
                borderRadius: 8,
                border: "1px solid var(--ws-border)",
              }}
            >
              <div style={{ fontSize: 12, color: "var(--ws-muted)" }}>Tổng thu nhập</div>
              <div
                style={{
                  fontSize: 16,
                  fontWeight: 700,
                  marginTop: 4,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {formatVndAmount(activeSlip.gross)}
              </div>
            </div>
            <div
              style={{
                padding: "10px 14px",
                borderRadius: 8,
                border: "1px solid var(--ws-border)",
              }}
            >
              <div style={{ fontSize: 12, color: "var(--ws-muted)" }}>Tổng khấu trừ</div>
              <div
                style={{
                  fontSize: 16,
                  fontWeight: 700,
                  marginTop: 4,
                  color: "var(--ws-danger)",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {formatVndAmount(activeSlip.deductions)}
              </div>
            </div>
            <div
              style={{
                padding: "10px 14px",
                borderRadius: 8,
                border: "1px solid var(--ws-success)",
                background: "var(--ws-bg-success-soft, transparent)",
              }}
            >
              <div style={{ fontSize: 12, color: "var(--ws-muted)" }}>Thực lĩnh</div>
              <div
                style={{
                  fontSize: 17,
                  fontWeight: 700,
                  marginTop: 4,
                  color: "var(--ws-success)",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {formatVndAmount(activeSlip.net)}
              </div>
            </div>
          </div>

          <table className="data-table" style={{ width: "100%" }}>
            <thead>
              <tr>
                <th>Thành phần</th>
                <th style={{ textAlign: "center", whiteSpace: "nowrap", width: 140 }}>
                  Loại
                </th>
                <th style={{ textAlign: "right", whiteSpace: "nowrap", width: 180 }}>
                  Số tiền
                </th>
              </tr>
            </thead>
            <tbody>
              {activeSlip.components.map((c) => {
                const isDeduction = c.kind === "deduction";
                const isEarning = c.kind === "earning";
                return (
                  <tr key={c.code}>
                    <td style={{ verticalAlign: "middle" }}>{c.name}</td>
                    <td style={{ textAlign: "center", verticalAlign: "middle", whiteSpace: "nowrap" }}>
                      <span
                        className={`app-badge ${isEarning ? "published" : "draft"}`}
                        style={
                          isDeduction
                            ? {
                                background: "var(--ws-bg-danger-soft, transparent)",
                                color: "var(--ws-danger)",
                                border: "1px solid var(--ws-danger)",
                              }
                            : undefined
                        }
                      >
                        {formatComponentKindVi(c.kind)}
                      </span>
                    </td>
                    <td
                      style={{
                        textAlign: "right",
                        verticalAlign: "middle",
                        whiteSpace: "nowrap",
                        fontVariantNumeric: "tabular-nums",
                        fontWeight: 600,
                        color: isDeduction ? "var(--ws-danger)" : undefined,
                      }}
                    >
                      {isDeduction ? "− " : ""}
                      {formatVndAmount(c.amount)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2} style={{ borderTop: "2px solid var(--ws-border)", paddingTop: 12 }}>
                  <strong>Thực lĩnh</strong>
                </td>
                <td
                  style={{
                    borderTop: "2px solid var(--ws-border)",
                    paddingTop: 12,
                    textAlign: "right",
                    whiteSpace: "nowrap",
                    fontVariantNumeric: "tabular-nums",
                    fontSize: 15,
                    color: "var(--ws-success)",
                  }}
                >
                  <strong>{formatVndAmount(activeSlip.net)}</strong>
                </td>
              </tr>
            </tfoot>
          </table>
        </section>
      )}
    </div>
  );
}
