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

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  confirmAttendancePeriod,
  createAttendancePeriod,
  decideAttendanceEvent,
  getAttendanceEventDetail,
  getAttendanceRequestDetail,
  getAttendanceTimesheetMatrix,
  getAttendanceTimesheetPage,
  listAttendanceEmployees,
  reconcileAttendancePeriod,
  reviewAttendancePeriod,
} from "@/lib/attendance/actions";
import type {
  AttendancePolicy,
  Event,
  Period,
  Request,
  Review,
  TimesheetMatrix,
  TimesheetPage,
} from "@/lib/attendance/types";
import {
  attendanceDateTimeLabel,
  attendanceEmployeeLabel,
  attendanceEventKindLabel,
  attendanceExceptionLabel,
  attendancePolicyVersionLabel,
  attendanceRequestStatusLabel,
  attendanceRequestTypeLabel,
} from "@/lib/attendance/display";
import styles from "./AttendanceWorkspace.module.css";

interface Props {
  appId: string;
  range: { from: string; to: string };
  periods: Period[];
  events: Event[];
  requests: Request[];
  policy?: AttendancePolicy;
  canCreate: boolean;
  canReview: boolean;
  canConfirm: boolean;
  canReconcile: boolean;
  canOpenPayroll: boolean;
  initialPeriodId?: string;
  refresh: () => Promise<void>;
}

function TimesheetSource({ appId, sourceId, type, index }: {
  appId: string;
  sourceId: string;
  type: "event" | "request";
  index: number;
}) {
  const [detail, setDetail] = useState("");
  const [busy, setBusy] = useState(false);
  async function open() {
    if (busy) return;
    setBusy(true);
    try {
      if (type === "event") {
        const result = await getAttendanceEventDetail(appId, sourceId, "all");
        setDetail(result.ok
          ? `${attendanceEventKindLabel(result.data.kind)} lúc ${attendanceDateTimeLabel(result.data.eventAt)}; hệ thống nhận lúc ${attendanceDateTimeLabel(result.data.receivedAt)}.`
          : result.message);
      } else {
        const result = await getAttendanceRequestDetail(appId, sourceId);
        setDetail(result.ok
          ? `${attendanceRequestTypeLabel(result.data.type)} · ${attendanceRequestStatusLabel(result.data.status)} · ${attendanceDateTimeLabel(result.data.startsAt)} – ${attendanceDateTimeLabel(result.data.endsAt)}. ${(result.data.adjustments ?? []).map((item) => `${item.kind === "in" ? "Bổ sung giờ vào" : "Bổ sung giờ ra"} lúc ${attendanceDateTimeLabel(item.eventAt)}; bằng chứng: ${item.evidence}; lý do: ${item.reason}`).join(". ")}`
          : result.message);
      }
    } finally {
      setBusy(false);
    }
  }
  return <p className={styles.periodSourceRow}>
    <button disabled={busy} onClick={() => void open()}>
      {type === "event" ? "Xem sự kiện" : "Xem đơn"} {index}
    </button>
    {detail && <span role="status"> {detail}</span>}
  </p>;
}

type TimesheetItem = TimesheetPage["items"][number];

function minutesLabel(observed: number, adjusted: number | null | undefined) {
  return adjusted === null || adjusted === undefined
    ? `${observed}`
    : `${observed} → ${adjusted}`;
}

function PeriodDataNotice({ message, role = "note" }: { message: string; role?: "note" | "alert" }) {
  return (
    <div className={styles.periodDataNotice} role={role}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v5M12 8h.01" strokeLinecap="round" />
      </svg>
      <span>{message}</span>
    </div>
  );
}

function AdjustmentList({ adjustments }: { adjustments?: TimesheetItem["adjustments"] }) {
  if (!adjustments?.length) return null;
  return <ul aria-label="Bút toán điều chỉnh">
    {adjustments.map((item) => (
      <li key={item.id}>
        {item.kind === "in" ? "Bổ sung giờ vào" : "Bổ sung giờ ra"} lúc {attendanceDateTimeLabel(item.eventAt)}
        {` · Bằng chứng: ${item.evidence} · Lý do: ${item.reason} · Phiên bản đơn ${item.requestVersion}`}
      </li>
    ))}
  </ul>;
}

function TimesheetSources({ appId, item }: { appId: string; item: TimesheetItem }) {
  const { line } = item;
  return <>
    {line.eventIds.map((sourceId, index) => (
      <TimesheetSource key={sourceId} appId={appId} sourceId={sourceId} type="event" index={index + 1} />
    ))}
    {line.approvedRequestIds.map((sourceId, index) => (
      <TimesheetSource key={sourceId} appId={appId} sourceId={sourceId} type="request" index={index + 1} />
    ))}
    {!line.eventIds.length && !line.approvedRequestIds.length && <p>Chưa có sự kiện hoặc đơn liên quan.</p>}
    <AdjustmentList adjustments={item.adjustments} />
    {Boolean(line.adjustmentIds?.length) && !item.adjustments?.length && (
      <p>{line.adjustmentIds?.length} bút toán điều chỉnh; xem bằng chứng trong chi tiết đơn.</p>
    )}
  </>;
}

export default function AttendancePeriods({
  appId,
  range,
  periods,
  events,
  requests,
  policy,
  canCreate,
  canReview,
  canConfirm,
  canReconcile,
  canOpenPayroll,
  initialPeriodId,
  refresh,
}: Props) {
  const [selectedPeriod, setSelectedPeriod] = useState(initialPeriodId ?? "");
  const [review, setReview] = useState<Review | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState(false);
  const [reason, setReason] = useState("");
  const [decision, setDecision] = useState<{ eventId: string; action: "exclude" | "restore" } | null>(null);
  const [decisionReason, setDecisionReason] = useState("");
  const [customRule, setCustomRule] = useState(false);
  const [customVersion, setCustomVersion] = useState("");
  const [customGrace, setCustomGrace] = useState(0);
  const [timesheet, setTimesheet] = useState<{ periodId: string; page: TimesheetPage; offset: number } | null>(null);
  const [timesheetBusy, setTimesheetBusy] = useState(false);
  const [timesheetMessage, setTimesheetMessage] = useState("");
  const [matrix, setMatrix] = useState<{ periodId: string; page: TimesheetMatrix; offset: number } | null>(null);
  const [matrixBusy, setMatrixBusy] = useState(false);
  const [matrixMessage, setMatrixMessage] = useState("");
  const [openCell, setOpenCell] = useState<{ row: number; date: string } | null>(null);
  const [employees, setEmployees] = useState<{ id: string; employeeCode: string; fullName: string }[]>([]);
  const [activeView, setActiveView] = useState<"matrix" | "shifts" | "review">("matrix");
  useEffect(() => {
    if (!canReview) return;
    let active = true;
    void listAttendanceEmployees(appId).then((res) => {
      if (!active || !res.ok) return;
      setEmployees(res.data);
    });
    return () => { active = false; };
  }, [appId, canReview]);

  const employeeDisplay = (
    ref: { employeeId: string },
    fallbackSuffix?: string | number,
  ) => {
    const found = employees.find((e) => e.id === ref.employeeId);
    if (found) return `${found.employeeCode} · ${found.fullName}`;
    return fallbackSuffix !== undefined
      ? `${attendanceEmployeeLabel(ref)} ${fallbackSuffix}`
      : attendanceEmployeeLabel(ref);
  };
  const period = periods.find((item) => item.id === selectedPeriod);
  // A revoked share or changed app must not leave an old review visible.
  const currentReview = period ? review : null;
  const exceptionCount = currentReview?.exceptions.length ?? null;

  async function mutate(
    action: () => Promise<{ ok: boolean; message?: string }>,
    success: string,
  ) {
    if (busy) return;
    setBusy(true);
    setActionError(false);
    try {
      const result = await action();
      if (result.ok) {
        setReview(null);
        setMatrix(null);
        setTimesheet(null);
        setActiveView("matrix");
        setReason("");
        await refresh();
        setMessage(success);
      } else {
        setMessage(result.message ?? "Không thể xử lý kỳ công.");
        setActionError(true);
      }
    } finally {
      setBusy(false);
    }
  }

  async function reviewSelected() {
    if (!period || !canReview || busy) return;
    setBusy(true);
    setActionError(false);
    try {
      const result = await reviewAttendancePeriod(appId, period.id);
      if (result.ok) {
        setReview(result.data);
        setActiveView("review");
        setMessage(
          result.data.exceptions.length
            ? "Còn ngoại lệ; chưa thể xác nhận bảng công."
            : "Đã đối chiếu nguồn. Số phút là thời gian quan sát, không phải lương.",
        );
      } else {
        setReview(null);
        setMessage(result.message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveEventDecision() {
    if (!period || !decision || busy || decisionReason.trim().length < 10) return;
    setBusy(true);
    setActionError(false);
    try {
      const result = await decideAttendanceEvent(
        appId, period.id, decision.eventId, decision.action, decisionReason.trim(),
      );
      if (!result.ok) {
        setMessage(result.message);
        setActionError(true);
        return;
      }
      const updated = await reviewAttendancePeriod(appId, period.id);
      if (updated.ok) {
        setReview(updated.data);
        setMatrix(null);
        setTimesheet(null);
        setMessage("Đã lưu quyết định và đối soát lại.");
        setDecision(null);
        setDecisionReason("");
      } else {
        setReview(null);
        setMessage(updated.message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function loadMatrix(offset: number) {
    if (!period || matrixBusy) return;
    setMatrixBusy(true);
    try {
      const result = await getAttendanceTimesheetMatrix(appId, period.id, offset);
      if (result.ok) {
        setOpenCell(null);
        setMatrix({ periodId: period.id, page: result.data, offset });
        setMatrixMessage("");
      } else {
        setMatrix(null);
        setMatrixMessage(result.message);
      }
    } finally {
      setMatrixBusy(false);
    }
  }

  async function loadTimesheet(offset: number) {
    if (!period || timesheetBusy) return;
    setTimesheetBusy(true);
    try {
      const result = await getAttendanceTimesheetPage(appId, period.id, offset);
      if (result.ok) {
        setTimesheet({ periodId: period.id, page: result.data, offset });
        setTimesheetMessage("");
      } else {
        setTimesheet(null);
        setTimesheetMessage(result.message);
      }
    } finally {
      setTimesheetBusy(false);
    }
  }

  useEffect(() => {
    if (!canReview || !period || activeView !== "matrix" || matrix?.periodId === period.id) return;
    let active = true;
    const periodId = period.id;
    void Promise.resolve().then(() => {
      if (!active) return null;
      setMatrixBusy(true);
      return getAttendanceTimesheetMatrix(appId, periodId, 0);
    }).then((result) => {
      if (!active) return;
      if (result?.ok) {
        setMatrix({ periodId, page: result.data, offset: 0 });
        setMatrixMessage("");
      } else {
        setMatrixMessage(result?.message ?? "Không thể tải ma trận bảng công.");
      }
    }).finally(() => {
      if (active) setMatrixBusy(false);
    });
    return () => { active = false; };
  }, [appId, period, canReview, activeView, matrix?.periodId]);

  return (
    <section className={styles.card}>
      <header className={styles.periodHeader}>
        <div>
          <p className={styles.periodEyebrow}>QUẢN LÝ CHẤM CÔNG</p>
          <h2>Kỳ công và đối soát</h2>
          <p>Kiểm tra nguồn chấm công, xử lý ngoại lệ rồi xác nhận bảng công.</p>
        </div>
      </header>
      {!canCreate && !canReview && !canConfirm && !canReconcile && (
        <p>
          {periods.length} kỳ công được phép xem. Xác nhận công yêu cầu quyền
          quản lý.
        </p>
      )}
      {canCreate && <details className={styles.periodCreate}>
        <summary>Tạo kỳ công mới</summary>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void mutate(
              () =>
                createAttendancePeriod(appId, {
                  startsAt: range.from,
                  endsAt: range.to,
                  timeZone: policy?.timeZone ?? "Asia/Ho_Chi_Minh",
                  ruleVersion: customRule
                    ? customVersion.trim()
                    : (policy?.version ?? ""),
                  lateGraceMinutes: customRule
                    ? customGrace
                    : policy?.lateGraceMinutes,
                }),
              "Đã tạo kỳ công; cần đối soát trước khi xác nhận.",
            );
          }}
        >
          <label>
            <input
              type="checkbox"
              checked={customRule}
              onChange={(event) => setCustomRule(event.target.checked)}
            />
            Dùng phiên bản quy tắc riêng của tenant
          </label>
          {customRule ? (
            <>
              <label>
                Phiên bản quy tắc
                <input
                  required
                  maxLength={80}
                  value={customVersion}
                  onChange={(event) => setCustomVersion(event.target.value)}
                />
              </label>
              <label>
                Ân hạn đi muộn/về sớm (phút)
                <input
                  type="number"
                  required
                  min={0}
                  step={1}
                  value={customGrace}
                  onChange={(event) =>
                    setCustomGrace(Number(event.target.value))
                  }
                />
              </label>
              <p>
                Thay đổi ân hạn cần phiên bản quy tắc mới; kỳ đã xác nhận giữ
                nguyên.
              </p>
            </>
          ) : (
            <p>
              Phiên bản quy tắc: {attendancePolicyVersionLabel(policy?.version)}{" "}
              · Ân hạn {policy?.lateGraceMinutes ?? 0} phút
            </p>
          )}
          <button disabled={busy || (!customRule && !policy)}>
            Tạo kỳ công
          </button>
        </form>
      </details>}
      <label>
        Kỳ công
        <select value={period?.id ?? ""} onChange={(event) => {
          setSelectedPeriod(event.target.value);
          setActiveView("matrix");
          setReview(null);
          setDecision(null);
          setDecisionReason("");
          setTimesheet(null);
          setTimesheetMessage("");
          setMatrix(null);
          setMatrixMessage("");
          setOpenCell(null);
          setMessage("");
          setActionError(false);
        }}>
          <option value="">Chọn kỳ công</option>
          {periods.map((item) => (
            <option key={item.id} value={item.id}>
              {attendanceDateTimeLabel(item.startsAt)} —{" "}
              {attendanceDateTimeLabel(item.endsAt)}
            </option>
          ))}
        </select>
      </label>
      {period && (
        <div className={styles.periodOverview}>
          <div>
            <span className={styles.periodOverviewLabel}>Trạng thái</span>
            <strong>{period.latestRevision > 0 ? `Đã xác nhận · phiên ${period.latestRevision}` : "Chưa xác nhận"}</strong>
          </div>
          <div>
            <span className={styles.periodOverviewLabel}>Quy tắc</span>
            <strong>{attendancePolicyVersionLabel(period.ruleVersion)}</strong>
          </div>
          <div>
            <span className={styles.periodOverviewLabel}>Ngoại lệ</span>
            <strong>{exceptionCount === null ? "Chưa đối soát" : exceptionCount}</strong>
          </div>
        </div>
      )}
      {period && (
        <Link
          href={`/app/${appId}/cham-cong/periods?period=${encodeURIComponent(period.id)}`}
        >
          Liên kết tới kỳ công này
        </Link>
      )}
      {period && period.latestRevision > 0 && (
        <div>
          <p>
            Đã xác nhận. Dữ liệu đến muộn cần lập phiên đối soát mới có lý do.
          </p>
          {canOpenPayroll && (
            <p>
              <Link href={`/app/${appId}/tien-luong?tab=periods`}>
                Xem kỳ lương và kiểm tra đầu vào
              </Link>{" "}
              — xác nhận công không tự nạp hoặc tính lương.
            </p>
          )}
        </div>
      )}
      {period && <div className={styles.periodActions}>
        {canReview && (
          <button disabled={busy} onClick={() => void reviewSelected()}>
            Đối soát
          </button>
        )}
        {period.latestRevision === 0 && canConfirm && (
          <button
            disabled={busy || (canReview && (!currentReview || currentReview.exceptions.length > 0))}
            title={canReview && (!currentReview || currentReview.exceptions.length > 0)
              ? "Cần đối soát và xử lý hết ngoại lệ trước khi xác nhận."
              : undefined}
            onClick={() =>
              void mutate(
                () => confirmAttendancePeriod(appId, period.id),
                "Đã xác nhận bảng công. Chưa phải đã tính lương.",
              )
            }
          >
            Xác nhận bảng công
          </button>
        )}
        {period.latestRevision > 0 && canReconcile && (
          <div className={styles.periodReconcile}>
            <label>
              Lý do đối soát kỳ đã chốt
              <input required minLength={10} value={reason} onChange={(event) => setReason(event.target.value)} />
            </label>
            <button
              disabled={busy || reason.trim().length < 10 ||
                (canReview && (!currentReview || currentReview.exceptions.length > 0))}
              onClick={() =>
                void mutate(
                  () => reconcileAttendancePeriod(appId, period.id, {
                    expectedRevision: period.latestRevision,
                    reason,
                  }),
                  "Đã tạo phiên đối soát mới; bản chốt cũ vẫn được giữ.",
                )
              }
            >
              Lập phiên đối soát
            </button>
          </div>
        )}
        {canReview && period.latestRevision === 0 && !currentReview && canConfirm && (
          <span className={styles.periodActionHint}>Đối soát trước khi xác nhận.</span>
        )}
        {exceptionCount !== null && exceptionCount > 0 && activeView !== "review" && (
          <span className={styles.periodActionHint}>Còn {exceptionCount} ngoại lệ cần xử lý.</span>
        )}
        {actionError && message && (
          <p role="alert" className={styles.periodActionError}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M12 3 2 21h20L12 3Z" strokeLinejoin="round" />
              <path d="M12 9v5m0 3h.01" strokeLinecap="round" />
            </svg>
            <span>{message}</span>
          </p>
        )}
      </div>}
      {canReview && period && (
        <nav className={styles.periodViews} aria-label="Góc nhìn bảng công">
          <button type="button" aria-current={activeView === "matrix" ? "page" : undefined}
            onClick={() => setActiveView("matrix")}>Xem ma trận nhân viên × ngày</button>
          <button type="button" aria-current={activeView === "shifts" ? "page" : undefined}
            onClick={() => {
              setActiveView("shifts");
              if (!timesheet || timesheet.periodId !== period.id) void loadTimesheet(0);
            }}>Xem bảng công chi tiết</button>
          <button type="button" aria-current={activeView === "review" ? "page" : undefined}
            onClick={() => setActiveView("review")}>
            Kết quả đối soát{exceptionCount !== null ? ` (${exceptionCount} ngoại lệ)` : ""}
          </button>
        </nav>
      )}
      {canReview && period && activeView === "shifts" && (
        <div>
          <button disabled={timesheetBusy} onClick={() => void loadTimesheet(0)}>
            Tải lại bảng chi tiết
          </button>
          {timesheetBusy && <p role="status">Đang lấy trang bảng công…</p>}
          {timesheetMessage && <PeriodDataNotice message={timesheetMessage} role="alert" />}
          {timesheet?.periodId === period.id && (
            <div>
              <PeriodDataNotice message={`Nguồn của các ca trên trang đã được kiểm tra · Quy tắc ${attendancePolicyVersionLabel(timesheet.page.ruleVersion)}. Phút quan sát chưa phải công được công nhận.`} />
              <div className={styles.tableScroll}><table>
                <thead><tr><th>Nhân viên</th><th>Ca</th><th>Phút quan sát</th><th>Phút sau điều chỉnh</th><th>Ngoại lệ</th><th>Nguồn</th></tr></thead>
                <tbody>{timesheet.page.items.map(({ assignment, line, exceptions, adjustments }) => (
                  <tr key={assignment.id}>
                    <td>{employeeDisplay(assignment.employee)}</td>
                    <td>{attendanceDateTimeLabel(assignment.startsAt)} – {attendanceDateTimeLabel(assignment.endsAt)}</td>
                    <td>{line.observedMinutes}</td>
                    <td>{line.adjustedMinutes ?? "Chưa điều chỉnh"}</td>
                    <td>{exceptions.length ? exceptions.map((issue) => attendanceExceptionLabel(issue.code)).join(", ") : "Không có"}</td>
                    <td><details><summary>Xem nguồn</summary>
                      <TimesheetSources appId={appId} item={{ assignment, line, exceptions, adjustments }} />
                    </details></td>
                  </tr>
                ))}</tbody>
              </table></div>
              {!timesheet.page.items.length && <p>Không có phân ca trên trang này.</p>}
              <nav className={styles.periodPagination} aria-label="Phân trang bảng công chi tiết">
                <span className={styles.periodPageBadge} aria-live="polite">
                  Trang {Math.floor(timesheet.offset / 25) + 1}
                </span>
                <div className={styles.periodPaginationActions}>
                  <button type="button" disabled={timesheetBusy || timesheet.offset === 0}
                    onClick={() => void loadTimesheet(Math.max(0, timesheet.offset - 25))}>
                    ← Trang trước
                  </button>
                  <button type="button" disabled={timesheetBusy || timesheet.page.nextOffset === null}
                    onClick={() => void loadTimesheet(timesheet.page.nextOffset ?? 0)}>
                    Trang sau →
                  </button>
                </div>
              </nav>
            </div>
          )}
        </div>
      )}
      {canReview && period && activeView === "matrix" && (
        <div>
          <button disabled={matrixBusy} onClick={() => void loadMatrix(0)}>
            Tải lại ma trận
          </button>
          {matrixBusy && <p role="status">Đang lấy ma trận bảng công…</p>}
          {matrixMessage && <PeriodDataNotice message={matrixMessage} role="alert" />}
          {matrix?.periodId === period.id && (
            <div>
               <div className={styles.matrixNotes} role="note" aria-label="Cách đọc ma trận">
                 <p><strong>Chú giải</strong> Số: phút quan sát của ca · →: phút sau điều chỉnh · (!): còn ngoại lệ · –: không có ca.</p>
                 <p>Chọn ô để xem nguồn và bút toán. Cuộn ngang trong bảng để xem các ngày còn lại.</p>
                 <p className={styles.matrixRule}>Quy tắc {attendancePolicyVersionLabel(matrix.page.ruleVersion)} · Chưa quy đổi thành ngày công hoặc tiền lương.</p>
               </div>
              <div className={styles.matrixLayout}>
               <div className={styles.tableScroll} role="region" aria-label="Bảng ma trận cuộn ngang" tabIndex={0}>
               <table aria-label="Ma trận bảng công">
                <thead><tr>
                  <th>Nhân viên</th>
                  {matrix.page.days.map((date) => <th key={date} title={date}>{date.slice(8, 10)}</th>)}
                  <th>Số ca</th><th>Phút quan sát</th><th>Sau điều chỉnh</th><th>Ngoại lệ</th>
                </tr></thead>
                <tbody>{matrix.page.rows.map((row, rowIndex) => (
                  <tr key={`${row.employee.sourceAppId}:${row.employee.employeeId}`}>
                    <td>{employeeDisplay(row.employee, matrix.offset + rowIndex + 1)}</td>
                    {row.cells.map((cell) => (
                      <td key={cell.date} data-status={cell.status}>
                        {cell.status === "no_shift" ? "–" : (
                          <button
                            type="button"
                            aria-pressed={openCell?.row === rowIndex && openCell.date === cell.date}
                            title={`Chi tiết ngày ${cell.date}`}
                            onClick={() => setOpenCell(
                              openCell?.row === rowIndex && openCell.date === cell.date
                                ? null
                                : { row: rowIndex, date: cell.date },
                            )}
                          >
                            {cell.shifts.map((item) => minutesLabel(item.line.observedMinutes, item.line.adjustedMinutes)).join(" + ")}
                            {cell.status === "exception" ? <span aria-label="Còn ngoại lệ"> (!)</span> : ""}
                          </button>
                        )}
                      </td>
                    ))}
                    <td>{row.totals.shiftCount}</td>
                    <td>{row.totals.observedMinutes}</td>
                    <td>{row.totals.adjustedMinutes ?? "Chưa điều chỉnh"}</td>
                    <td>{row.totals.exceptionCount}{row.totals.unscheduledEventCount ? ` (${row.totals.unscheduledEventCount} chấm ngoài lịch)` : ""}</td>
                  </tr>
                ))}</tbody>
              </table></div>
              {(() => {
                const row = openCell ? matrix.page.rows[openCell.row] : undefined;
                const cell = row?.cells.find((item) => item.date === openCell?.date);
                if (!row || !cell || !openCell) return null;
                return (
                  <aside className={styles.matrixDetail} aria-label="Chi tiết ô bảng công">
                    <div className={styles.matrixDetailHeader}>
                      <div>
                        <span>Ngày {cell.date.slice(8, 10)}/{cell.date.slice(5, 7)}/{cell.date.slice(0, 4)}</span>
                        <h4>{employeeDisplay(row.employee, matrix.offset + openCell.row + 1)}</h4>
                      </div>
                      <button type="button" onClick={() => setOpenCell(null)} aria-label="Đóng chi tiết ngày">Đóng</button>
                    </div>
                    {cell.shifts.map((item) => (
                      <section className={styles.matrixShift} key={item.assignment.id}>
                        <div className={styles.matrixShiftSummary}>
                          <p>Ca {attendanceDateTimeLabel(item.assignment.startsAt)} – {attendanceDateTimeLabel(item.assignment.endsAt)}</p>
                          <strong>{minutesLabel(item.line.observedMinutes, item.line.adjustedMinutes)} phút</strong>
                        </div>
                        <p className={styles.matrixShiftExceptions}>
                          Ngoại lệ: {item.exceptions.length ? item.exceptions.map((issue) => attendanceExceptionLabel(issue.code)).join(", ") : "Không có"}
                        </p>
                        <div className={styles.matrixShiftSources}>
                          <h5>Nguồn đối soát</h5>
                          <TimesheetSources appId={appId} item={item} />
                        </div>
                      </section>
                    ))}
                  </aside>
                );
              })()}
              </div>
              {!matrix.page.rows.length && <p>Không có nhân viên có ca trong kỳ này.</p>}
               <nav className={styles.periodPagination} aria-label="Phân trang ma trận bảng công">
                 <span className={styles.periodPageBadge} aria-live="polite">
                   Trang {Math.floor(matrix.offset / 20) + 1}
                 </span>
                 <div className={styles.periodPaginationActions}>
                   <button type="button" disabled={matrixBusy || matrix.offset === 0}
                     onClick={() => void loadMatrix(Math.max(0, matrix.offset - 20))}>
                     ← Trang trước
                   </button>
                   <button type="button" disabled={matrixBusy || matrix.page.nextOffset === null}
                     onClick={() => void loadMatrix(matrix.page.nextOffset ?? 0)}>
                     Trang sau →
                   </button>
                 </div>
               </nav>
            </div>
          )}
        </div>
      )}
      {message && !actionError && !(currentReview && activeView === "review") && (
        <p role="status" className={styles.notice}>{message}</p>
      )}
      {canReview && period && activeView === "review" && !currentReview && (
        <p className={styles.notice}>Bấm Đối soát để xem tổng hợp và các ngoại lệ của kỳ này.</p>
      )}
      {currentReview && period && activeView === "review" && (
        <div className={styles.periodReview}>
              <div className={currentReview.exceptions.length ? styles.periodReviewWarning : styles.periodReviewReady} role="status">
                {currentReview.exceptions.length ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                    <path d="M12 3 2 21h20L12 3Z" strokeLinejoin="round" />
                    <path d="M12 9v5m0 3h.01" strokeLinecap="round" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" />
                    <path d="m8 12 3 3 5-6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
                <div>
                  <strong>{currentReview.exceptions.length
                    ? "Chưa thể xác nhận bảng công"
                    : "Đã đối soát · Không còn ngoại lệ"}</strong>
                  <span>{currentReview.exceptions.length
                    ? `${currentReview.exceptions.length} ngoại lệ cần xử lý trước khi xác nhận.`
                    : "Không còn ngoại lệ trong dữ liệu đối soát hiện tại."}</span>
                </div>
              </div>
              <div className={styles.periodReviewStats} aria-label="Tổng hợp toàn kỳ">
                <div><strong>{currentReview.summary?.lineCount ?? currentReview.lines.length}</strong><span>Ca được đối soát</span></div>
                <div><strong>{(currentReview.summary?.observedMinutes ??
                  currentReview.lines.reduce((sum, line) => sum + line.observedMinutes, 0)).toLocaleString("vi-VN")}</strong><span>Phút quan sát</span></div>
                <div><strong>{currentReview.exceptions.length}</strong><span>Ngoại lệ</span></div>
              </div>
              <p className={styles.periodReviewFootnote}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 11v5M12 8h.01" strokeLinecap="round" />
                </svg>
                <span>
                  Quy tắc {attendancePolicyVersionLabel(currentReview.summary?.ruleVersion ?? period.ruleVersion)} · Phút quan sát chưa quy đổi thành ngày công hoặc tiền lương.
                  {currentReview.summary?.adjustedMinutes !== null && currentReview.summary?.adjustedMinutes !== undefined
                    ? ` Sau điều chỉnh: ${currentReview.summary.adjustedMinutes.toLocaleString("vi-VN")} phút.`
                    : ""}
                </span>
              </p>
              {currentReview.exceptions.length > 0 && (
                <section aria-label="Ngoại lệ cần xử lý">
                  <h3>Ngoại lệ cần xử lý</h3>
                  {currentReview.exceptions.some((issue) => issue.code === "UNSCHEDULED") && (
                    <p className={styles.periodExceptionHelp}>
                      Nếu nhân viên có làm ca, hãy <Link href={`/app/${appId}/cham-cong/assignments`}>bổ sung phân ca</Link> rồi đối soát lại.
                      Nếu đây là lượt chấm nhầm, chọn loại trừ bên dưới, nhập lý do và xác nhận; hệ thống sẽ đối soát lại.
                    </p>
                  )}
                  <ul aria-label="Ngoại lệ" className={styles.periodExceptions}>
                    {currentReview.exceptions.map((issue, index) => (
                      <li key={`${issue.code}-${issue.assignmentId ?? issue.eventId ?? index}`}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                          <path d="M12 3 2 21h20L12 3Z" strokeLinejoin="round" />
                          <path d="M12 9v5m0 3h.01" strokeLinecap="round" />
                        </svg>
                        <div className={styles.periodExceptionText}>
                          <strong>{attendanceExceptionLabel(issue.code)}</strong>
                          <span>{employeeDisplay(issue.employee)}</span>
                          {issue.code === "UNSCHEDULED" && issue.eventId && (
                            <span>
                              {(() => {
                                const event = issue.event ?? events.find((item) => item.id === issue.eventId);
                                return event
                                  ? `${attendanceEventKindLabel(event.kind)} · ${attendanceDateTimeLabel(event.eventAt)}`
                                  : `Mã sự kiện: ${issue.eventId}`;
                              })()}
                            </span>
                          )}
                        </div>
                        <div className={styles.periodExceptionLinks}>
                          {issue.code === "UNSCHEDULED" && issue.eventId && canConfirm && (
                            <button type="button" disabled={busy} onClick={() => {
                              setDecision({ eventId: issue.eventId!, action: "exclude" });
                              setDecisionReason("");
                            }}>Loại trừ lượt chấm nhầm</button>
                          )}
                          <div className={styles.periodExceptionReferences}>
                            <Link href={`/app/${appId}/cham-cong/events`}>Xem sự kiện</Link>
                            <Link href={`/app/${appId}/cham-cong/requests`}>Xem đơn chấm công</Link>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {!!currentReview.excludedEvents?.length && (
                <section aria-label="Lượt chấm đã loại trừ">
                  <h3>Lượt chấm đã loại trừ</h3>
                  <ul className={styles.periodExceptions}>
                    {currentReview.excludedEvents.map(({ event, decision: saved }) => (
                      <li key={event.id}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                          <circle cx="12" cy="12" r="9" />
                          <path d="m8 12 3 3 5-6" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        <div className={styles.periodExceptionText}>
                          <strong>{employeeDisplay(event.employee)} · {attendanceEventKindLabel(event.kind)} · {attendanceDateTimeLabel(event.eventAt)}</strong>
                          <span>Lý do: {saved.reason}</span>
                          <span>Người xử lý: {saved.actorMembershipId} · {attendanceDateTimeLabel(saved.createdAt)}</span>
                          <span>Mã sự kiện: {event.id}</span>
                        </div>
                        {canConfirm && <button type="button" disabled={busy} onClick={() => {
                          setDecision({ eventId: event.id, action: "restore" });
                          setDecisionReason("");
                        }}>Khôi phục lượt chấm</button>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {decision && (
                <form onSubmit={(event) => { event.preventDefault(); void saveEventDecision(); }}>
                  <label>
                    Lý do {decision.action === "exclude" ? "loại trừ" : "khôi phục"} (ít nhất 10 ký tự)
                    <input required minLength={10} maxLength={500} value={decisionReason}
                      onChange={(event) => setDecisionReason(event.target.value)} />
                  </label>
                  <button type="submit" disabled={busy || decisionReason.trim().length < 10}>
                    {decision.action === "exclude" ? "Xác nhận loại trừ" : "Xác nhận khôi phục"}
                  </button>
                  <button type="button" onClick={() => setDecision(null)}>Hủy</button>
                </form>
              )}
              {currentReview.summary?.employees?.length === 1 && (
                <section aria-label="Tổng hợp theo nhân viên" className={styles.periodEmployeeSummary}>
                  <h3>Nhân viên</h3>
                  <div>
                    <strong>{employeeDisplay(currentReview.summary.employees[0].employee)}</strong>
                    <span>{currentReview.summary.employees[0].shiftCount} ca · {currentReview.summary.employees[0].observedMinutes.toLocaleString("vi-VN")} phút quan sát
                      {currentReview.summary.employees[0].adjustedMinutes !== null && currentReview.summary.employees[0].adjustedMinutes !== undefined
                        ? ` · ${currentReview.summary.employees[0].adjustedMinutes.toLocaleString("vi-VN")} phút sau điều chỉnh`
                        : ""}
                      {" · "}{currentReview.summary.employees[0].exceptionCount} ngoại lệ
                    </span>
                  </div>
                </section>
              )}
              {Boolean(currentReview.summary?.employees && currentReview.summary.employees.length > 1) && (
                <section className={styles.periodEmployeeTable}>
                  <h3>Tổng hợp theo nhân viên</h3>
                  <div className={styles.tableScroll}><table aria-label="Tổng hợp theo nhân viên">
                  <thead><tr><th>Nhân viên</th><th>Số ca</th><th>Phút quan sát</th><th>Sau điều chỉnh</th><th>Ngoại lệ</th></tr></thead>
                  <tbody>{currentReview.summary?.employees?.map((row, index) => (
                    <tr key={`${row.employee.sourceAppId}:${row.employee.employeeId}`}>
                      <td>{employeeDisplay(row.employee, index + 1)}</td>
                      <td>{row.shiftCount}</td>
                      <td>{row.observedMinutes}</td>
                      <td>{row.adjustedMinutes ?? "Chưa điều chỉnh"}</td>
                      <td>{row.exceptionCount}</td>
                    </tr>
                  ))}</tbody>
                  </table></div>
                </section>
              )}
              <details className={styles.periodSources}>
                <summary>Xem {currentReview.lines.length} ca và bằng chứng đối soát</summary>
              <ul aria-label="Nguồn đối soát">
                {currentReview.lines.map((line) => (
                  <li key={line.assignmentId}>
                    <details>
                      <summary>Phân ca · {employeeDisplay(line.employee)} · {line.observedMinutes} phút quan sát</summary>
                      <p>Nhân viên: {employeeDisplay(line.employee)} · Quy tắc: {attendancePolicyVersionLabel(period.ruleVersion)}</p>
                      {line.adjustedMinutes !== undefined && (
                        <p>Phút chấm gốc: {line.observedMinutes}; phút sau bút toán: {line.adjustedMinutes}. Chưa phải công được công nhận.</p>
                      )}
                      {line.punctuality && (
                        <p>
                          Đi muộn {line.punctuality.lateMinutes} phút
                          {line.punctuality.lateMinutes > 0
                            ? line.punctuality.lateWithinGrace
                              ? " (trong ân hạn)"
                              : " (ngoài ân hạn)"
                            : ""}{" "}
                          · Về sớm {line.punctuality.earlyMinutes} phút
                          {line.punctuality.earlyMinutes > 0
                            ? line.punctuality.earlyWithinGrace
                              ? " (trong ân hạn)"
                              : " (ngoài ân hạn)"
                            : ""}{" "}
                          · Ân hạn {line.punctuality.graceMinutes} phút. Không tự
                          trừ công hoặc lương.
                        </p>
                      )}
                      {Boolean(line.adjustmentIds?.length) && (
                        <p>{line.adjustmentIds?.length} bút toán điều chỉnh đã duyệt. Mở chi tiết đơn để xem bằng chứng.</p>
                      )}
                      <ul>
                        {line.eventIds.map((id, index) => {
                          const source = events.find((item) => item.id === id);
                          return (
                            <li key={id}>
                              Sự kiện {index + 1}: {source
                                ? `${attendanceEventKindLabel(source.kind)} lúc ${attendanceDateTimeLabel(source.eventAt)} (nhận ${attendanceDateTimeLabel(source.receivedAt)})`
                                : "Nguồn không có trong phạm vi hoặc kỳ đang xem"}
                            </li>
                          );
                        })}
                        {line.approvedRequestIds.map((id, index) => {
                          const source = requests.find((item) => item.id === id);
                          return (
                            <li key={id}>
                              Đơn {index + 1}: {source
                                ? `${attendanceRequestTypeLabel(source.type)}, ${attendanceRequestStatusLabel(source.status)}`
                                : "Nguồn không có trong phạm vi hoặc kỳ đang xem"}
                            </li>
                          );
                        })}
                      </ul>
                    </details>
                  </li>
                ))}
              </ul>
              </details>
        </div>
      )}
      {period && (canConfirm || canReconcile) && !canReview && (
        <p>
          Không có quyền xem đối soát; API sẽ kiểm tra ngoại lệ và nguồn trước
          khi ghi nhận.
        </p>
      )}
    </section>
  );
}
