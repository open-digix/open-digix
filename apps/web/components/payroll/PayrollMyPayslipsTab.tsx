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
                    {slip.startDate} → {slip.endDate}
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
          <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--ws-muted)" }}>
            Kỳ: {activeSlip.startDate} → {activeSlip.endDate} · Duyệt lúc:{" "}
            {new Date(activeSlip.approvedAt).toLocaleString("vi-VN")}
          </p>
          <table className="data-table" style={{ width: "100%" }}>
            <thead>
              <tr>
                <th>Thành phần</th>
                <th>Loại</th>
                <th>Số tiền</th>
              </tr>
            </thead>
            <tbody>
              {activeSlip.components.map((c) => (
                <tr key={c.code}>
                  <td>
                    {c.name}
                  </td>
                  <td>{formatComponentKindVi(c.kind)}</td>
                  <td>{formatVndAmount(c.amount)}</td>
                </tr>
              ))}
              <tr>
                <td colSpan={2}>
                  <strong>Tổng thu nhập</strong>
                </td>
                <td>
                  <strong>{formatVndAmount(activeSlip.gross)}</strong>
                </td>
              </tr>
              <tr>
                <td colSpan={2}>
                  <strong>Tổng khấu trừ</strong>
                </td>
                <td>
                  <strong>{formatVndAmount(activeSlip.deductions)}</strong>
                </td>
              </tr>
              <tr>
                <td colSpan={2}>
                  <strong>Thực lĩnh</strong>
                </td>
                <td>
                  <strong>{formatVndAmount(activeSlip.net)}</strong>
                </td>
              </tr>
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
