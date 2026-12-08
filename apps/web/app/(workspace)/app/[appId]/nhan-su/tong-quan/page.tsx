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
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getRuntimeDetailed } from "@/lib/app-config/client";
import { listAttendanceApprovalInbox, listAttendancePeriods } from "@/lib/attendance/actions";
import { getPayrollAccessAction, getPeriodDetailAction, listPeriodsAction } from "@/lib/payroll/actions";
import { canPayroll } from "@/lib/payroll/access";
import { payrollHref } from "@/lib/payroll/navigation";
import { attendanceUiEnabled } from "@/lib/attendance/availability";

export default function HrOverview({
  params,
  searchParams,
}: {
  params: Promise<{ appId: string }>;
  searchParams: Promise<{ period?: string }>;
}) {
  return (
    <Suspense fallback={
      <main className="page" style={{ display: "grid", gap: 16 }}>
        <header className="page-header">
          <div>
            <div className="eyebrow">NHÂN SỰ</div>
            <h1>Nhân sự</h1>
            <p>Công việc và kỳ đang vận hành trong ứng dụng này.</p>
          </div>
        </header>
        <p role="status">Đang tải tổng quan nhân sự...</p>
      </main>
    }>
      <HrOverviewContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function HrOverviewContent({
  params,
  searchParams,
}: {
  params: Promise<{ appId: string }>;
  searchParams: Promise<{ period?: string }>;
}) {
  const { appId } = await params;
  const { period: requestedPeriod } = await searchParams;
  const runtime = await getRuntimeDetailed(appId);
  const app = runtime.ok ? runtime.app : null;
  const attendanceFeature = attendanceUiEnabled() &&
    Boolean(app?.features.some((feature) => feature.id === "hr.attendance"));
  const attendanceDomainCandidate = attendanceUiEnabled() &&
    (attendanceFeature || (runtime.ok
      ? app?.pages.length === 0 && app.effectivePermissions?.some((permission) =>
      ["hr.attendance.requests.approve", "hr.attendance.periods.read"].includes(permission))
      : runtime.reason === "forbidden"));
  const payrollFeature = Boolean(app?.features.some((feature) => feature.id === "hr.payroll"));
  const payrollDomainCandidate = payrollFeature || !app ||
    (app.pages.length === 0 && app.effectivePermissions?.some((permission) =>
      ["hr.payroll.periods.read", "hr.payroll.rules.read",
        "hr.payroll.runs.read", "hr.payroll.payslips.read"].includes(permission)));
  const employeePage = app?.pages.find((page) =>
    page.components.some((component) => component.featureId === "hr.employees"),
  );
  const [inbox, attendancePeriods, access] = await Promise.all([
    attendanceDomainCandidate ? listAttendanceApprovalInbox(appId) : Promise.resolve(null),
    attendanceDomainCandidate ? listAttendancePeriods(appId) : Promise.resolve(null),
    payrollDomainCandidate ? getPayrollAccessAction(appId) : Promise.resolve(null),
  ]);
  const attendance = attendanceFeature || inbox?.ok === true || attendancePeriods?.ok === true;
  const payroll = payrollFeature || access?.ok === true;
  if (!attendance && !payroll && !employeePage) notFound();
  const canReadPeriods = access?.ok === true && canPayroll(access.data, "periods.read");
  const canReadPayslips = access?.ok === true && canPayroll(access.data, "payslips.read");
  const canReadRules = access?.ok === true && canPayroll(access.data, "rules.read");
  const canReadRuns = access?.ok === true && canPayroll(access.data, "runs.read");
  const periods = canReadPeriods ? await listPeriodsAction(appId) : null;
  const selectedPeriod = periods?.ok
    ? (periods.data.find((item) => item.id === requestedPeriod) ?? periods.data[0])
    : undefined;
  const periodDetail = selectedPeriod && canReadPeriods
    ? await getPeriodDetailAction(appId, selectedPeriod.id)
    : null;
  const latestRun = periodDetail?.ok
    ? periodDetail.data.runs.reduce(
        (latest, run) => !latest || run.runNo > latest.runNo ? run : latest,
        periodDetail.data.runs[0],
      )
    : undefined;
  const canReviewRun = Boolean(
    latestRun &&
    canReadRuns &&
    access?.ok &&
    (canPayroll(access.data, "runs.approve") || canPayroll(access.data, "runs.reject")),
  );
  const attendanceReady = attendancePeriods?.ok
    ? attendancePeriods.data.filter((item) => item.latestRevision > 0).length
    : null;
  const base = `/app/${appId}`;

  return (
    <main className="page" style={{ display: "grid", gap: 16 }}>
      <header className="page-header">
        <div>
          <div className="eyebrow">NHÂN SỰ</div>
          <h1>{app?.name ?? "Nhân sự"}</h1>
          <p>Công việc và kỳ đang vận hành trong ứng dụng này.</p>
        </div>
      </header>
      {employeePage && (
        <section className="panel" style={{ padding: 20 }}>
          <h2>Hồ sơ nhân viên</h2>
          <p>Xem hồ sơ trong phạm vi được cấp quyền.</p>
          <Link className="button secondary" href={`${base}/${employeePage.path || employeePage.id}`}>
            Mở hồ sơ
          </Link>
        </section>
      )}
      {attendance && (
        <section className="panel" style={{ padding: 20 }}>
          <h2>Thời gian làm việc</h2>
          <p>
            {inbox?.ok
              ? `${inbox.data.length} đơn đang chờ bạn duyệt.`
              : "Xem ca, công và đơn theo quyền được cấp."}
          </p>
          {attendanceReady !== null && (
            <p>{attendanceReady} kỳ công đã có phiên xác nhận hoặc đối soát.</p>
          )}
          <Link className="button secondary"
            href={`${base}/${!attendanceFeature && !inbox?.ok && attendancePeriods?.ok
              ? "cham-cong/periods" : "cham-cong"}`}>
            {!attendanceFeature && !inbox?.ok && attendancePeriods?.ok
              ? "Mở kỳ công" : "Mở Chấm công"}
          </Link>
          {inbox?.ok && (
            <Link className="button secondary" href={`${base}/cham-cong/approvals`}>
              Xử lý đơn
            </Link>
          )}
        </section>
      )}
      {payroll && access?.ok && (canReadPeriods || canReadPayslips || canReadRules || canReadRuns) && (
        <section className="panel" style={{ padding: 20 }}>
          <h2>Tiền lương</h2>
          <p>
            {selectedPeriod
              ? `Kỳ ${selectedPeriod.name}: ${selectedPeriod.status === "closed" ? "đã chốt bản tính" : "đang mở"}. Bản tính demo chưa gồm thuế, bảo hiểm và chi trả.`
              : "Xem chức năng Tiền lương theo quyền được cấp."}
          </p>
          {selectedPeriod && periods?.ok && (
            <form method="get" action={`${base}/nhan-su/tong-quan`}>
              <label htmlFor="hr-period">Kỳ lương</label>{" "}
              <select id="hr-period" name="period" defaultValue={selectedPeriod.id}>
                {periods.data.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>{" "}
              <button className="button secondary" type="submit">Xem kỳ</button>
            </form>
          )}
          {periodDetail?.ok && (
            <p>
              {periodDetail.data.inputBatches.length
                ? `${periodDetail.data.inputBatches.length} lô đầu vào đã nạp; kiểm tra nguồn và lỗi trong kỳ lương.`
                : "Chưa có lô đầu vào; không coi dữ liệu thiếu là 0."}
              {" "}
              {latestRun
                ? `Lần tính #${latestRun.runNo}: ${latestRun.status}, ${latestRun.blockedCount} dòng bị chặn.`
                : "Chưa có lần tính."}
            </p>
          )}
          <Link
            className="button secondary"
            href={payrollHref(appId, canReadPeriods ? "periods" : canReadPayslips
              ? "my_payslips" : canReadRules ? "rule_sets" : "run_detail", selectedPeriod?.id)}
          >
            {canReadPeriods ? "Mở kỳ lương" : canReadPayslips ? "Phiếu của tôi"
              : canReadRules ? "Bộ quy tắc" : "Mở lần tính theo mã"}
          </Link>
          {canReviewRun && selectedPeriod && latestRun?.status === "submitted" && (
            <Link
              className="button secondary"
              href={payrollHref(appId, "run_detail", selectedPeriod.id, latestRun.id)}
            >
              Rà soát lần tính đang chờ duyệt
            </Link>
          )}
        </section>
      )}
      {!employeePage && !attendance && !(payroll && access?.ok) && (
        <p role="status">Chưa có tác vụ Chấm công hoặc Tiền lương được cấp cho bạn.</p>
      )}
    </main>
  );
}
