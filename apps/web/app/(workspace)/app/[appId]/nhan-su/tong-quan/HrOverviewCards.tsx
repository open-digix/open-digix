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

import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { payrollHref } from "@/lib/payroll/navigation";
import { loadHrOverview } from "./HrOverviewBody";

/*
 * Thẻ HPDI của phân hệ Nhân sự, nhúng vào trang Tổng quan chung của app trộn
 * ERP/CRM + Nhân sự. Cùng kiểu với các thẻ H/D có sẵn (MyTasks, Metric) để
 * trang Tổng quan đọc liền mạch. Dữ liệu dùng chung một lần tải (loadHrOverview).
 */

const panelStyle: CSSProperties = {
  padding: 20,
  display: "flex",
  flexDirection: "column",
  gap: 12,
};
const badgeStyle: CSSProperties = {
  background: "var(--ws-bg-soft)",
  color: "var(--ws-accent)",
  border: "1px solid var(--ws-border)",
  fontWeight: 700,
  fontSize: 11,
};
const titleStyle: CSSProperties = {
  margin: 0,
  fontSize: 15,
  fontWeight: 700,
  color: "var(--ws-ink)",
};
const rowStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 10,
  padding: "10px 12px",
  borderRadius: 8,
  border: "1px solid var(--ws-border)",
  background: "var(--ws-bg-surface-2)",
  flexWrap: "wrap",
};
const mutedStyle: CSSProperties = {
  margin: 0,
  fontSize: 12,
  color: "var(--ws-muted)",
};

function CardHeader({ badge, title }: { badge: string; title: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <span className="badge" style={badgeStyle}>
        {badge}
      </span>
      <h3 style={titleStyle}>{title}</h3>
    </div>
  );
}

function Row({
  label,
  detail,
  href,
  action,
}: {
  label: ReactNode;
  detail?: ReactNode;
  href?: string;
  action?: string;
}) {
  return (
    <li style={rowStyle}>
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: "var(--ws-ink)" }}>
          {label}
        </span>
        {detail && <span style={mutedStyle}>{detail}</span>}
      </div>
      {href && action && (
        <Link
          className="button secondary"
          style={{ fontSize: 12, padding: "4px 10px", height: "auto" }}
          href={href}
        >
          {action}
        </Link>
      )}
    </li>
  );
}

const listStyle: CSSProperties = {
  listStyle: "none",
  margin: 0,
  padding: 0,
  display: "flex",
  flexDirection: "column",
  gap: 8,
};

/** H · Con người: việc nhân sự cần xử lý (đơn, kỳ công, lương chờ duyệt). */
export async function HrTasksCard({
  appId,
  skipAttendanceInbox = false,
}: {
  appId: string;
  /** Trang đã có thẻ "Hộp việc duyệt Chấm công" -> không lặp lại. */
  skipAttendanceInbox?: boolean;
}) {
  const data = await loadHrOverview(appId);
  if (!data) return null;
  const {
    inbox,
    attendancePeriods,
    canReviewAttendance,
    unconfirmedPeriods,
    canReviewPayroll,
    periods,
    pendingRuns,
    incompleteRunList,
    base,
  } = data;
  const rows: ReactNode[] = [];
  if (inbox?.ok && !skipAttendanceInbox) {
    rows.push(
      <Row
        key="inbox"
        label={`${inbox.data.length} đơn chấm công chờ duyệt`}
        detail={
          inbox.data.length
            ? "Đơn đang chờ bạn xử lý."
            : "Không có đơn chờ duyệt."
        }
        href={inbox.data.length ? `${base}/cham-cong/approvals` : undefined}
        action="Duyệt đơn"
      />,
    );
  }
  if (canReviewAttendance && attendancePeriods?.ok) {
    const first = unconfirmedPeriods[0];
    rows.push(
      <Row
        key="periods"
        label={`${unconfirmedPeriods.length} kỳ công chưa xác nhận`}
        detail="Đối soát ngoại lệ trước khi xác nhận."
        href={
          first
            ? `${base}/cham-cong/periods?period=${encodeURIComponent(first.id)}`
            : undefined
        }
        action="Đối soát"
      />,
    );
  }
  if (canReviewPayroll && periods?.ok) {
    const first = pendingRuns[0];
    rows.push(
      <Row
        key="runs"
        label={`${pendingRuns.length} lần tính lương chờ duyệt`}
        detail={
          incompleteRunList
            ? "Một số kỳ chưa tải được; danh sách có thể chưa đầy đủ."
            : "Lần tính mới nhất đã gửi của mỗi kỳ."
        }
        href={
          first
            ? payrollHref(appId, "run_detail", first.period.id, first.run.id)
            : undefined
        }
        action="Rà soát"
      />,
    );
  }
  if (rows.length === 0) return null;
  return (
    <section
      className="panel"
      style={panelStyle}
      aria-label="Việc nhân sự cần xử lý"
      data-testid="hpdi-h-hr-tasks"
    >
      <CardHeader badge="H · Con người" title="Việc nhân sự cần xử lý" />
      <ul style={listStyle}>{rows}</ul>
    </section>
  );
}

const RUN_STATUS: Record<string, string> = {
  draft: "bản nháp",
  submitted: "chờ duyệt",
  approved: "đã duyệt",
  rejected: "bị từ chối",
  superseded: "đã thay thế",
};

/** D · Dữ liệu: tình trạng và lối vào các phân hệ nhân sự được cấp. */
export async function HrModulesCard({ appId }: { appId: string }) {
  const data = await loadHrOverview(appId);
  if (!data) return null;
  const {
    employeePage,
    attendance,
    attendanceFeature,
    inbox,
    attendancePeriods,
    attendanceReady,
    payroll,
    access,
    canReadPeriods,
    canReadPayslips,
    canReadRules,
    canReadRuns,
    selectedPeriod,
    periodDetail,
    latestRun,
    base,
  } = data;
  const rows: ReactNode[] = [];
  if (employeePage) {
    rows.push(
      <Row
        key="employees"
        label="Hồ sơ nhân viên"
        href={`${base}/${employeePage.path || employeePage.id}`}
        action="Mở"
      />,
    );
  }
  if (attendance) {
    const periodsOnly =
      !attendanceFeature && !inbox?.ok && attendancePeriods?.ok;
    const parts = [
      inbox?.ok
        ? inbox.data.length
          ? `${inbox.data.length} đơn chờ duyệt`
          : "Không có đơn chờ duyệt"
        : null,
      attendanceReady
        ? `${attendanceReady} kỳ công đã xác nhận/đối soát`
        : null,
    ].filter(Boolean);
    rows.push(
      <Row
        key="attendance"
        label="Chấm công"
        detail={parts.length ? parts.join(" · ") : undefined}
        href={`${base}/${periodsOnly ? "cham-cong/periods" : "cham-cong"}`}
        action="Mở"
      />,
    );
  }
  if (
    payroll &&
    access?.ok &&
    (canReadPeriods || canReadPayslips || canReadRules || canReadRuns)
  ) {
    const parts = [
      selectedPeriod
        ? `Kỳ ${selectedPeriod.name} · ${
            selectedPeriod.status === "closed" ? "đã chốt" : "đang mở"
          }`
        : null,
      periodDetail?.ok
        ? latestRun
          ? `Lần tính #${latestRun.runNo}: ${RUN_STATUS[latestRun.status] ?? latestRun.status}`
          : "Chưa có lần tính"
        : null,
    ].filter(Boolean);
    rows.push(
      <Row
        key="payroll"
        label="Tiền lương"
        detail={parts.length ? parts.join(" · ") : undefined}
        href={payrollHref(
          appId,
          canReadPeriods
            ? "periods"
            : canReadPayslips
              ? "my_payslips"
              : canReadRules
                ? "rule_sets"
                : "run_detail",
          selectedPeriod?.id,
        )}
        action={canReadPeriods || !canReadPayslips ? "Mở" : "Phiếu của tôi"}
      />,
    );
  }
  if (rows.length === 0) return null;
  return (
    <section
      className="panel"
      style={panelStyle}
      aria-label="Nhân sự"
      data-testid="hpdi-d-hr-modules"
    >
      <CardHeader badge="D · Dữ liệu" title="Nhân sự" />
      <ul style={listStyle}>{rows}</ul>
    </section>
  );
}

/**
 * P · Quy trình: các bước quản lý tiền lương (và kỳ công nếu có Chấm công)
 * theo đúng thứ tự vận hành, mỗi bước có tình trạng thật và lối vào quản lý.
 * Chỉ hiện bước người dùng có quyền xem.
 */
export async function HrProcessCard({ appId }: { appId: string }) {
  const data = await loadHrOverview(appId);
  if (!data) return null;
  const {
    attendance,
    attendancePeriods,
    unconfirmedPeriods,
    canReviewAttendance,
    access,
    canReadRules,
    canReadPeriods,
    canReadInputs,
    canReadRuns,
    canReadPayslips,
    ruleSets,
    selectedPeriod,
    periodDetail,
    latestRun,
    base,
  } = data;
  const steps: ReactNode[] = [];
  const step = (n: number, label: string) => `${n}. ${label}`;
  let n = 0;

  if (access?.ok && canReadRules) {
    const items = ruleSets?.ok ? ruleSets.data : [];
    const approved = items.filter((item) => item.status === "approved").length;
    const drafts = items.filter((item) => item.status === "draft").length;
    steps.push(
      <Row
        key="rules"
        label={step(++n, "Bộ quy tắc lương")}
        detail={
          !ruleSets?.ok
            ? "Chưa tải được bộ quy tắc."
            : items.length === 0
              ? "Chưa có bộ quy tắc. Cần tạo và duyệt trước khi tính lương."
              : `${approved} đã duyệt${drafts ? ` · ${drafts} chờ duyệt` : ""}`
        }
        href={payrollHref(appId, "rule_sets")}
        action="Quản lý"
      />,
    );
  }
  if (attendance && attendancePeriods?.ok) {
    const total = attendancePeriods.data.length;
    steps.push(
      <Row
        key="attendance-periods"
        label={step(++n, "Kỳ công")}
        detail={
          total === 0
            ? "Chưa có kỳ công."
            : canReviewAttendance
              ? `${unconfirmedPeriods.length} kỳ chưa xác nhận / ${total} kỳ`
              : `${total} kỳ công`
        }
        href={`${base}/cham-cong/periods`}
        action="Mở"
      />,
    );
  }
  if (access?.ok && canReadPeriods) {
    steps.push(
      <Row
        key="periods"
        label={step(++n, "Kỳ lương")}
        detail={
          selectedPeriod
            ? `Kỳ ${selectedPeriod.name} · ${selectedPeriod.status === "closed" ? "đã chốt" : "đang mở"}`
            : "Chưa có kỳ lương."
        }
        href={payrollHref(appId, "periods", selectedPeriod?.id)}
        action={selectedPeriod ? "Mở" : "Tạo kỳ"}
      />,
    );
  }
  if (access?.ok && canReadInputs && selectedPeriod) {
    const batches = periodDetail?.ok ? periodDetail.data.inputBatches.length : 0;
    steps.push(
      <Row
        key="inputs"
        label={step(++n, "Đầu vào lương")}
        detail={batches ? `${batches} lô đã nạp` : "Chưa có lô đầu vào."}
        href={payrollHref(appId, "manual_input", selectedPeriod.id)}
        action="Nạp"
      />,
    );
  }
  if (access?.ok && canReadRuns && selectedPeriod) {
    steps.push(
      <Row
        key="runs"
        label={step(++n, "Tính & duyệt lương")}
        detail={
          latestRun
            ? `Lần tính #${latestRun.runNo}: ${RUN_STATUS[latestRun.status] ?? latestRun.status}${
                latestRun.blockedCount ? ` · ${latestRun.blockedCount} dòng bị chặn` : ""
              }`
            : "Chưa có lần tính."
        }
        href={payrollHref(appId, "run_detail", selectedPeriod.id, latestRun?.id)}
        action="Mở"
      />,
    );
  }
  // Người chỉ xem phiếu lương đã có lối vào ở thẻ D; chỉ thêm bước cuối khi
  // người dùng có quyền quản lý các bước trước.
  if (access?.ok && canReadPayslips && steps.length > 0) {
    steps.push(
      <Row
        key="payslips"
        label={step(++n, "Phiếu lương")}
        detail="Phiếu lương của bạn sau khi lần tính được duyệt."
        href={payrollHref(appId, "my_payslips", selectedPeriod?.id)}
        action="Xem"
      />,
    );
  }
  if (steps.length === 0) return null;
  return (
    <section
      className="panel"
      style={panelStyle}
      aria-label="Quy trình & Kiểm soát nhân sự"
      data-testid="hpdi-p-hr-process"
    >
      <CardHeader badge="P · Quy trình" title="Quy trình & Kiểm soát nhân sự" />
      <ul style={listStyle}>{steps}</ul>
      <p style={mutedStyle}>
        Kiểm soát: không tự duyệt bảng lương của chính mình · chỉ tính lương
        với bộ quy tắc đã duyệt · kỳ lương khóa sau khi duyệt.
      </p>
    </section>
  );
}
