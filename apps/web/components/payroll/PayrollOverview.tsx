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

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { canPayroll } from "../../lib/payroll/access";
import { buildPayrollOverviewSummary } from "../../lib/payroll/overview";
import {
  formatIsoDateVi,
  formatRunStatusVi,
  formatSourceTypeVi,
  formatVndAmount,
} from "../../lib/payroll/format";
import type {
  PayrollAccess,
  PayrollPayslip,
  PayrollPeriod,
  PayrollPeriodDetail,
  PayrollRuleSet,
} from "../../lib/payroll/types";
import WorkspaceLoadingSkeleton from "../workspace/WorkspaceLoadingSkeleton";
import PayrollCreatePeriodForm from "./PayrollCreatePeriodForm";
import styles from "./PayrollWorkspace.module.css";

interface PayrollOverviewProps {
  appId: string;
  hasAttendanceFeature?: boolean;
  access: PayrollAccess | null;
  periods: PayrollPeriod[];
  selectedPeriodId: string | null;
  periodDetail: PayrollPeriodDetail | null;
  ruleSets: PayrollRuleSet[];
  payslips: PayrollPayslip[];
  loading: boolean;
  onSelectPeriod: (periodId: string) => void;
  onReload: () => Promise<void>;
  onCreatedPeriod: (periodId: string) => Promise<void>;
}

export default function PayrollOverview({
  appId,
  hasAttendanceFeature = false,
  access,
  periods,
  selectedPeriodId,
  periodDetail,
  ruleSets,
  payslips,
  loading,
  onSelectPeriod,
  onReload,
  onCreatedPeriod,
}: PayrollOverviewProps) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [notice, setNotice] = useState<{
    kind: "success" | "error" | "conflict";
    text: string;
  } | null>(null);

  const canCreatePeriod = canPayroll(access, "periods.create");

  const summary = useMemo(
    () =>
      buildPayrollOverviewSummary({
        appId,
        access,
        ruleSets,
        periods,
        selectedPeriodId,
        periodDetail,
        payslips,
      }),
    [
      appId,
      access,
      ruleSets,
      periods,
      selectedPeriodId,
      periodDetail,
      payslips,
    ],
  );

  const selectedPeriod = summary.period.selected;

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <p className={styles.policy}>
        Kiểm soát áp dụng: không tự duyệt bộ quy tắc hoặc lần tính lương do chính mình tạo; chỉ
        tính lương với bộ quy tắc đã duyệt; kỳ lương tự động khóa sau khi có lần tính được duyệt
        {hasAttendanceFeature
          ? "; công lấy từ kỳ công đã xác nhận làm đầu vào."
          : "."}
      </p>

      <div className={styles.toolbar}>
        {summary.canViewPeriods && periods.length > 0 && (
          <label className={styles.periodField}>
            <span>Kỳ lương</span>
            <select
              className="input"
              aria-label="Kỳ lương đang xem"
              value={selectedPeriod?.id ?? ""}
              onChange={(e) => onSelectPeriod(e.target.value)}
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.code}) — {p.status === "closed" ? "Đã chốt" : "Đang mở"}
                </option>
              ))}
            </select>
          </label>
        )}

        <button
          type="button"
          className="button secondary"
          onClick={() => void onReload()}
          disabled={loading}
        >
          Tải lại
        </button>

        {canCreatePeriod && (
          <button
            type="button"
            className="button primary"
            onClick={() => setShowCreateForm((v) => !v)}
            data-testid="overview-toggle-create-period"
          >
            {showCreateForm ? "Đóng biểu mẫu" : "Tạo kỳ lương"}
          </button>
        )}
      </div>

      {showCreateForm && canCreatePeriod && (
        <PayrollCreatePeriodForm
          appId={appId}
          onNotice={setNotice}
          onCreated={async (periodId) => {
            setShowCreateForm(false);
            await onCreatedPeriod(periodId);
          }}
        />
      )}

      {notice && (
        <p
          role="status"
          className={styles.notice}
          style={{
            color:
              notice.kind === "success"
                ? "var(--ws-success)"
                : "var(--ws-danger)",
          }}
        >
          {notice.text}
        </p>
      )}

      {loading && (
        <WorkspaceLoadingSkeleton
          label="Đang cập nhật dữ liệu tiền lương"
          fullPage={false}
          variant="table"
          rows={2}
        />
      )}

      {access !== null && !summary.hasAnyCard ? (
        <div className="panel" style={{ padding: 20 }} role="status">
          Bạn chưa được cấp quyền nào trong Tiền lương. Hãy liên hệ quản trị ứng dụng.
        </div>
      ) : (
        <div className={styles.grid}>
          {summary.canViewRules && (
            <section className={`panel ${styles.card}`} aria-label="Bộ quy tắc">
              <div className={styles.cardBody}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>Bộ quy tắc</h2>
                </div>
                <p style={{ margin: 0 }}>
                  <strong>{summary.rules.approvedCount}</strong> đã duyệt ·{" "}
                  <strong>{summary.rules.draftCount}</strong> chờ duyệt ·{" "}
                  <strong>{summary.rules.rejectedCount}</strong> bị từ chối
                </p>
                <p className={styles.cardMuted}>
                  {summary.rules.activeRuleSet
                    ? `Đang dùng: ${summary.rules.activeRuleSet.name} (phiên bản ${summary.rules.activeRuleSet.revision})`
                    : "Chưa có bộ quy tắc nào được duyệt."}
                </p>
              </div>
              <div className={styles.cardActions}>
                <Link className="button secondary" href={summary.rules.href}>
                  Mở
                </Link>
              </div>
            </section>
          )}

          {summary.canViewPeriods && (
            <section className={`panel ${styles.card}`} aria-label="Kỳ lương">
              <div className={styles.cardBody}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>Kỳ lương</h2>
                </div>
                {selectedPeriod ? (
                  <>
                    <p style={{ margin: 0 }}>
                      <strong>{selectedPeriod.name}</strong>
                      {selectedPeriod.code ? ` (${selectedPeriod.code})` : ""} ·{" "}
                      <span>
                        {selectedPeriod.status === "closed" ? "Đã chốt" : "Đang mở"}
                      </span>
                    </p>
                    <p className={styles.cardMuted}>
                      {formatIsoDateVi(selectedPeriod.startDate)} →{" "}
                      {formatIsoDateVi(selectedPeriod.endDate)} ·{" "}
                      {summary.period.otherCount > 0
                        ? `${summary.period.otherCount} kỳ khác`
                        : "Chưa có kỳ khác"}
                    </p>
                  </>
                ) : (
                  <p className={styles.cardMuted}>
                    Chưa có kỳ lương nào. Tạo kỳ mới để bắt đầu tính lương.
                  </p>
                )}
              </div>
              <div className={styles.cardActions}>
                <Link className="button secondary" href={summary.period.href}>
                  Mở
                </Link>
              </div>
            </section>
          )}

          {summary.canViewInputs && (
            <section className={`panel ${styles.card}`} aria-label="Đầu vào lương">
              <div className={styles.cardBody}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>Đầu vào lương</h2>
                </div>
                {selectedPeriod ? (
                  <>
                    <p style={{ margin: 0 }}>
                      <strong>{summary.inputs.batchCount}</strong> lô đã nạp ·{" "}
                      <strong>{summary.inputs.totalLines}</strong> dòng
                    </p>
                    <p className={styles.cardMuted}>
                      {summary.inputs.latestBatch
                        ? `Gần nhất: ${formatSourceTypeVi(summary.inputs.latestBatch.sourceType)} (${summary.inputs.latestBatch.lineCount} dòng)`
                        : "Chưa có lô đầu vào cho kỳ đang chọn."}
                    </p>
                  </>
                ) : (
                  <p className={styles.cardMuted}>
                    Mở màn Nhập thủ công để nạp dữ liệu đầu vào cho kỳ lương.
                  </p>
                )}
              </div>
              <div className={styles.cardActions}>
                <Link className="button secondary" href={summary.inputs.href}>
                  Mở
                </Link>
              </div>
            </section>
          )}

          {summary.canViewRuns && (
            <section className={`panel ${styles.card}`} aria-label="Tính & duyệt">
              <div className={styles.cardBody}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>Tính &amp; duyệt</h2>
                </div>
                {summary.runs.latestRun ? (
                  <>
                    <p style={{ margin: 0 }}>
                      <strong>Lần #{summary.runs.latestRun.runNo}</strong> ·{" "}
                      {formatRunStatusVi(summary.runs.latestRun.status)}
                    </p>
                    <p className={styles.cardMuted}>
                      {summary.runs.latestRun.blockedCount > 0
                        ? `${summary.runs.latestRun.blockedCount} dòng bị chặn`
                        : "Không có dòng bị chặn"}{" "}
                      · Thực lĩnh:{" "}
                      <strong>
                        {formatVndAmount(summary.runs.latestRun.totalNet)}
                      </strong>
                    </p>
                  </>
                ) : (
                  <p className={styles.cardMuted}>
                    {summary.canViewPeriods
                      ? "Chưa có lần tính nào cho kỳ đang chọn."
                      : "Mở lần tính theo mã được chia sẻ để rà soát và duyệt."}
                  </p>
                )}
              </div>
              <div className={styles.cardActions}>
                {summary.runs.detailHref ? (
                  <>
                    <Link className="button primary" href={summary.runs.detailHref}>
                      Chi tiết lần tính
                    </Link>
                    {summary.canViewPeriods && (
                      <Link className="button secondary" href={summary.runs.href}>
                        Mở
                      </Link>
                    )}
                  </>
                ) : (
                  <Link className="button secondary" href={summary.runs.href}>
                    Mở
                  </Link>
                )}
              </div>
            </section>
          )}

          {summary.canViewPayslips && (
            <section className={`panel ${styles.card}`} aria-label="Phiếu của tôi">
              <div className={styles.cardBody}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>Phiếu của tôi</h2>
                </div>
                {summary.payslips.latest ? (
                  <>
                    <p style={{ margin: 0 }}>
                      Kỳ gần nhất:{" "}
                      <strong>
                        {summary.payslips.latest.periodName ||
                          summary.payslips.latest.periodCode}
                      </strong>
                    </p>
                    <p className={styles.cardMuted}>
                      Thực lĩnh:{" "}
                      <strong>
                        {formatVndAmount(summary.payslips.latest.net)}
                      </strong>{" "}
                      ({summary.payslips.totalCount} phiếu)
                    </p>
                  </>
                ) : (
                  <p className={styles.cardMuted}>
                    Chưa có phiếu lương nào được phát hành.
                  </p>
                )}
              </div>
              <div className={styles.cardActions}>
                <Link className="button secondary" href={summary.payslips.href}>
                  Mở
                </Link>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
