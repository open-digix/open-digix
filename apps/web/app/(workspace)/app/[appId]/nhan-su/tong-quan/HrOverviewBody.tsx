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
import { cache } from "react";
import { notFound } from "next/navigation";
import { getRuntimeDetailed } from "@/lib/app-config/client";
import {
  listAttendance,
  listAttendanceApprovalInbox,
  listAttendancePeriods,
} from "@/lib/attendance/actions";
import {
  getPayrollAccessAction,
  getPeriodDetailAction,
  listPeriodsAction,
  listRuleSetsAction,
} from "@/lib/payroll/actions";
import { canPayroll } from "@/lib/payroll/access";
import { payrollHref } from "@/lib/payroll/navigation";
import { attendanceUiEnabled } from "@/lib/attendance/availability";
import styles from "./overview.module.css";

/**
 * Nội dung Tổng quan nhân sự. `embedded` dùng trong trang Tổng quan chung
 * của app trộn ERP/CRM + Nhân sự: không có tiêu đề trang, không 404.
 *//**
 * Tải và tính dữ liệu Tổng quan nhân sự một lần mỗi request (React cache),
 * để trang nhân sự và các thẻ HPDI trên Tổng quan chung dùng chung.
 * Trả về null khi thành viên không có quyền nhân sự nào.
 */
export const loadHrOverview = cache(async function loadHrOverview(
  appId: string,
  requestedPeriod?: string,
) {
  const runtime = await getRuntimeDetailed(appId);
  const app = runtime.ok ? runtime.app : null;
  const attendanceFeature =
    attendanceUiEnabled() &&
    Boolean(app?.features.some((feature) => feature.id === "hr.attendance"));
  const attendanceDomainCandidate =
    attendanceUiEnabled() &&
    (attendanceFeature ||
      (runtime.ok
        ? app?.pages.length === 0 &&
          app.effectivePermissions?.some((permission) =>
            [
              "hr.attendance.requests.approve",
              "hr.attendance.periods.read",
            ].includes(permission),
          )
        : runtime.reason === "forbidden"));
  const payrollFeature = Boolean(
    app?.features.some((feature) => feature.id === "hr.payroll"),
  );
  const payrollDomainCandidate =
    payrollFeature ||
    !app ||
    (app.pages.length === 0 &&
      app.effectivePermissions?.some((permission) =>
        [
          "hr.payroll.periods.read",
          "hr.payroll.rules.read",
          "hr.payroll.runs.read",
          "hr.payroll.payslips.read",
        ].includes(permission),
      ));
  const employeePage = app?.pages.find((page) =>
    page.components.some((component) => component.featureId === "hr.employees"),
  );
  // Tháng hiện tại theo giờ Việt Nam, dùng cho bước Chấm công ở thẻ P.
  const now = new Date(Date.now() + 7 * 3_600_000);
  const monthFrom = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, -7),
  ).toISOString();
  const monthTo = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, -7),
  ).toISOString();
  const [inbox, attendancePeriods, access, attendanceMonth] = await Promise.all([
    attendanceDomainCandidate
      ? listAttendanceApprovalInbox(appId)
      : Promise.resolve(null),
    attendanceDomainCandidate
      ? listAttendancePeriods(appId)
      : Promise.resolve(null),
    payrollDomainCandidate
      ? getPayrollAccessAction(appId)
      : Promise.resolve(null),
    attendanceFeature
      ? listAttendance(appId, monthFrom, monthTo)
      : Promise.resolve(null),
  ]);
  const attendance =
    attendanceFeature || inbox?.ok === true || attendancePeriods?.ok === true;
  const payroll = payrollFeature || access?.ok === true;
  if (!attendance && !payroll && !employeePage) return null;
  const canReadPeriods =
    access?.ok === true && canPayroll(access.data, "periods.read");
  const canReadPayslips =
    access?.ok === true && canPayroll(access.data, "payslips.read");
  const canReadRules =
    access?.ok === true && canPayroll(access.data, "rules.read");
  const canReadRuns =
    access?.ok === true && canPayroll(access.data, "runs.read");
  const canReadInputs =
    access?.ok === true && canPayroll(access.data, "inputs.read");
  // Bộ quy tắc: cho thẻ P "Quy trình & Kiểm soát nhân sự" trên Tổng quan.
  const ruleSets = canReadRules ? await listRuleSetsAction(appId) : null;
  const canReviewPayroll =
    canReadRuns &&
    access?.ok === true &&
    (canPayroll(access.data, "runs.approve") ||
      canPayroll(access.data, "runs.reject"));
  const canReviewAttendance =
    app?.effectivePermissions?.some((permission) =>
      [
        "hr.attendance.periods.review",
        "hr.attendance.periods.confirm",
      ].includes(permission),
    ) ?? false;
  const periods = canReadPeriods ? await listPeriodsAction(appId) : null;
  const readablePeriods = periods?.ok ? periods.data : [];
  const selectedPeriod = periods?.ok
    ? (readablePeriods.find((item) => item.id === requestedPeriod) ??
      readablePeriods[0])
    : undefined;
  const periodDetails =
    periods?.ok && canReviewPayroll
      ? await Promise.all(
          readablePeriods.map((item) => getPeriodDetailAction(appId, item.id)),
        )
      : null;
  const periodDetail =
    selectedPeriod && canReadPeriods
      ? periodDetails
        ? periodDetails[
            readablePeriods.findIndex((item) => item.id === selectedPeriod.id)
          ]
        : await getPeriodDetailAction(appId, selectedPeriod.id)
      : null;
  const pendingRuns =
    periods?.ok && periodDetails
      ? readablePeriods.flatMap((item, index) => {
          const detail = periodDetails[index];
          // Only the latest run of a period is actionable; older runs may be superseded.
          const latest = detail.ok
            ? detail.data.runs.reduce(
                (current, run) =>
                  !current || run.runNo > current.runNo ? run : current,
                detail.data.runs[0],
              )
            : undefined;
          return latest?.status === "submitted"
            ? [{ period: item, run: latest }]
            : [];
        })
      : [];
  const incompleteRunList =
    periodDetails?.some((detail) => !detail.ok) ?? false;
  const unconfirmedPeriods =
    canReviewAttendance && attendancePeriods?.ok
      ? attendancePeriods.data.filter((item) => item.latestRevision === 0)
      : [];
  const latestRun = periodDetail?.ok
    ? periodDetail.data.runs.reduce(
        (latest, run) => (!latest || run.runNo > latest.runNo ? run : latest),
        periodDetail.data.runs[0],
      )
    : undefined;
  const canReviewRun = Boolean(latestRun && canReviewPayroll);
  const attendanceReady = attendancePeriods?.ok
    ? attendancePeriods.data.filter((item) => item.latestRevision > 0).length
    : null;
  const base = `/app/${appId}`;

  return {
    runtime,
    app,
    attendanceFeature,
    attendanceDomainCandidate,
    payrollFeature,
    payrollDomainCandidate,
    employeePage,
    inbox,
    attendancePeriods,
    access,
    attendance,
    payroll,
    canReadPeriods,
    canReadPayslips,
    canReadRules,
    canReadRuns,
    canReadInputs,
    ruleSets,
    attendanceMonth,
    canReviewPayroll,
    canReviewAttendance,
    periods,
    readablePeriods,
    selectedPeriod,
    periodDetails,
    periodDetail,
    pendingRuns,
    incompleteRunList,
    unconfirmedPeriods,
    latestRun,
    canReviewRun,
    attendanceReady,
    base,
  };
});

type HrOverviewData = NonNullable<Awaited<ReturnType<typeof loadHrOverview>>>;

export async function HrOverviewBody({
  appId,
  requestedPeriod,
}: {
  appId: string;
  requestedPeriod?: string;
}) {
  const data = await loadHrOverview(appId, requestedPeriod);
  if (!data) notFound();
  const {
    app,
    attendanceFeature,
    employeePage,
    inbox,
    attendancePeriods,
    access,
    attendance,
    payroll,
    canReadPeriods,
    canReadPayslips,
    canReadRules,
    canReadRuns,
    canReviewPayroll,
    canReviewAttendance,
    periods,
    selectedPeriod,
    periodDetail,
    pendingRuns,
    incompleteRunList,
    unconfirmedPeriods,
    latestRun,
    canReviewRun,
    attendanceReady,
    base,
  } = data;
  const content = (
    <>
      <section
        className={`panel ${styles.tasks}`}
        aria-labelledby="hr-tasks-title"
      >
        <div className={styles.tasksHeader}>
          <div>
            <div className="eyebrow">ƯU TIÊN HÔM NAY</div>
            <h2 id="hr-tasks-title">Việc cần xử lý</h2>
            <p>
              Chỉ hiển thị việc trong phạm vi bạn được cấp quyền. Xử lý tại màn
              nghiệp vụ.
            </p>
          </div>
          <span className={styles.taskTotal}>
            {(inbox?.ok ? inbox.data.length : 0) +
              unconfirmedPeriods.length +
              pendingRuns.length}{" "}
            việc
          </span>
        </div>
        <div className={styles.taskGrid}>
          {inbox?.ok && (
            <div className={styles.taskCard}>
              <span className={styles.taskCategory}>DUYỆT ĐƠN</span>
              <strong>{inbox.data.length} đơn chấm công</strong>
              <p>
                {inbox.data.length
                  ? "Đơn đang chờ bạn xử lý."
                  : "Không có đơn chờ duyệt."}
              </p>
              {inbox.data.length > 0 && (
                <Link href={`${base}/cham-cong/approvals`}>Mở hộp việc →</Link>
              )}
            </div>
          )}
          {canReviewAttendance && attendancePeriods?.ok && (
            <div className={styles.taskCard}>
              <span className={styles.taskCategory}>ĐỐI SOÁT CÔNG</span>
              <strong>{unconfirmedPeriods.length} kỳ chưa xác nhận</strong>
              <p>Cần đối soát để kiểm tra ngoại lệ trước khi xác nhận.</p>
              {unconfirmedPeriods.length > 0 && (
                <ul className={styles.taskLinks}>
                  {unconfirmedPeriods.map((item) => (
                    <li key={item.id}>
                      <Link
                        href={`${base}/cham-cong/periods?period=${encodeURIComponent(item.id)}`}
                      >
                        Kỳ từ{" "}
                        {new Date(item.startsAt).toLocaleDateString("vi-VN", {
                          timeZone: "Asia/Ho_Chi_Minh",
                        })}{" "}
                        →
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {canReviewPayroll && periods?.ok && (
            <div className={styles.taskCard}>
              <span className={styles.taskCategory}>DUYỆT LƯƠNG</span>
              <strong>{pendingRuns.length} lần tính chờ duyệt</strong>
              <p>Chỉ liệt kê lần tính mới nhất đã gửi của mỗi kỳ.</p>
              {incompleteRunList && (
                <p role="status">
                  Một số kỳ chưa tải được; danh sách này có thể chưa đầy đủ.
                </p>
              )}
              {pendingRuns.length > 0 && (
                <ul className={styles.taskLinks}>
                  {pendingRuns.map(({ period, run }) => (
                    <li key={run.id}>
                      <Link
                        href={payrollHref(
                          appId,
                          "run_detail",
                          period.id,
                          run.id,
                        )}
                      >
                        {period.name} · lần #{run.runNo} →
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
        {!(
          inbox?.ok ||
          (canReviewAttendance && attendancePeriods?.ok) ||
          (canReviewPayroll && periods?.ok)
        ) && (
          <p role="status">
            Chưa có danh sách công việc có thể xem. Các chức năng khác ở bên
            dưới.
          </p>
        )}
      </section>
      <section className={styles.moduleList} aria-labelledby="hr-modules-title">
        <h2 id="hr-modules-title" className={styles.moduleListTitle}>
          Phân hệ
        </h2>
        {employeePage && (
          <div className={styles.moduleRow}>
            <div className={styles.moduleInfo}>
              <h3>Hồ sơ nhân viên</h3>
            </div>
            <div className={styles.moduleActions}>
              <Link
                className="button secondary"
                href={`${base}/${employeePage.path || employeePage.id}`}
              >
                Mở hồ sơ
              </Link>
            </div>
          </div>
        )}
        {attendance && (
          <div className={styles.moduleRow}>
            <div className={styles.moduleInfo}>
              <h3>Chấm công</h3>
              {inbox?.ok &&
                (inbox.data.length > 0 ? (
                  <p>
                    <span className={styles.countBadge}>
                      {inbox.data.length}
                    </span>{" "}
                    đơn chờ duyệt
                  </p>
                ) : (
                  <p>Không có đơn chờ duyệt</p>
                ))}
              {attendanceReady !== null && attendanceReady > 0 && (
                <p>
                  {attendanceReady} kỳ công đã có phiên xác nhận hoặc đối soát.
                </p>
              )}
            </div>
            <div className={styles.moduleActions}>
              <Link
                className="button secondary"
                href={`${base}/${
                  !attendanceFeature && !inbox?.ok && attendancePeriods?.ok
                    ? "cham-cong/periods"
                    : "cham-cong"
                }`}
              >
                {!attendanceFeature && !inbox?.ok && attendancePeriods?.ok
                  ? "Mở kỳ công"
                  : "Mở chấm công"}
              </Link>
              {inbox?.ok && inbox.data.length > 0 && (
                <Link
                  className="button primary"
                  href={`${base}/cham-cong/approvals`}
                >
                  Duyệt đơn
                </Link>
              )}
              {inbox?.ok && inbox.data.length === 0 && !attendanceFeature && (
                <Link
                  className="button secondary"
                  href={`${base}/cham-cong/approvals`}
                >
                  Xem hộp việc
                </Link>
              )}
            </div>
          </div>
        )}
        {payroll &&
          access?.ok &&
          (canReadPeriods ||
            canReadPayslips ||
            canReadRules ||
            canReadRuns) && (
            <div className={styles.moduleRow}>
              <div className={styles.moduleInfo}>
                <h3>Tiền lương</h3>
                {selectedPeriod && (
                  <p>
                    Kỳ {selectedPeriod.name} ·{" "}
                    {selectedPeriod.status === "closed"
                      ? "Đã chốt bản tính"
                      : "Đang mở"}
                  </p>
                )}
                {periodDetail?.ok && (
                  <p>
                    {periodDetail.data.inputBatches.length
                      ? `${periodDetail.data.inputBatches.length} lô đầu vào đã nạp`
                      : "Chưa có lô đầu vào"}
                    {latestRun
                      ? ` · Lần tính #${latestRun.runNo}: ${
                          {
                            draft: "bản nháp",
                            submitted: "chờ duyệt",
                            approved: "đã duyệt",
                            rejected: "bị từ chối",
                            superseded: "đã thay thế",
                          }[latestRun.status]
                        }, ${latestRun.blockedCount} dòng bị chặn`
                      : " · Chưa có lần tính"}
                  </p>
                )}
                {selectedPeriod && periods?.ok && (
                  <form
                    className={styles.periodForm}
                    method="get"
                    action={`${base}/nhan-su/tong-quan`}
                  >
                    <label htmlFor="hr-period">Kỳ lương</label>
                    <select
                      id="hr-period"
                      name="period"
                      defaultValue={selectedPeriod.id}
                    >
                      {periods.data.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                    <button className="button secondary" type="submit">
                      Xem kỳ
                    </button>
                  </form>
                )}
              </div>
              <div className={styles.moduleActions}>
                <Link
                  className="button secondary"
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
                >
                  {canReadPeriods
                    ? "Mở kỳ lương"
                    : canReadPayslips
                      ? "Phiếu của tôi"
                      : canReadRules
                        ? "Bộ quy tắc"
                        : "Mở lần tính theo mã"}
                </Link>
                {canReviewRun &&
                  selectedPeriod &&
                  latestRun?.status === "submitted" && (
                    <Link
                      className="button secondary"
                      href={payrollHref(
                        appId,
                        "run_detail",
                        selectedPeriod.id,
                        latestRun.id,
                      )}
                    >
                      Rà soát lần tính đang chờ duyệt
                    </Link>
                  )}
              </div>
            </div>
          )}
      </section>
      {!employeePage && !attendance && !(payroll && access?.ok) && (
        <p role="status">
          Chưa có tác vụ Chấm công hoặc Tiền lương được cấp cho bạn.
        </p>
      )}
    </>
  );

  return (
    <main className={`page ${styles.overview}`}>
      <header className="page-header">
        <div>
          <div className="eyebrow">NHÂN SỰ</div>
          <h1>{app?.name ?? "Nhân sự"}</h1>
          <p>Công việc và kỳ đang vận hành trong ứng dụng này.</p>
        </div>
      </header>
      {content}
    </main>
  );
}

export type { HrOverviewData };
