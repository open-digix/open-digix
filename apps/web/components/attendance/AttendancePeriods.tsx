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
  return <p>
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
  const [reason, setReason] = useState("");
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

  async function mutate(
    action: () => Promise<{ ok: boolean; message?: string }>,
    success: string,
  ) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await action();
      setReview(null);
      if (result.ok) {
        await refresh();
        setMessage(success);
      } else {
        setMessage(result.message ?? "Không thể xử lý kỳ công.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function reviewSelected() {
    if (!period || !canReview || busy) return;
    setBusy(true);
    try {
      const result = await reviewAttendancePeriod(appId, period.id);
      if (result.ok) {
        setReview(result.data);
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

  return (
    <section className={styles.card}>
      <h2>Kỳ công và đối soát</h2>
      {!canCreate && !canReview && !canConfirm && !canReconcile && (
        <p>
          {periods.length} kỳ công được phép xem. Xác nhận công yêu cầu quyền
          quản lý.
        </p>
      )}
      {canCreate && (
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
      )}
      <label>
        Kỳ công
        <select value={period?.id ?? ""} onChange={(event) => {
          setSelectedPeriod(event.target.value);
          setReview(null);
          setTimesheet(null);
          setTimesheetMessage("");
          setMatrix(null);
          setMatrixMessage("");
          setOpenCell(null);
          setMessage("");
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
      {canReview && (
        <button
          disabled={!period || busy}
          onClick={() => void reviewSelected()}
        >
          Đối soát
        </button>
      )}
      {canReview && period && (
        <div>
          <button disabled={timesheetBusy} onClick={() => void loadTimesheet(0)}>
            Xem bảng công chi tiết
          </button>
          {timesheetBusy && <p role="status">Đang lấy trang bảng công…</p>}
          {timesheetMessage && <p role="alert">{timesheetMessage}</p>}
          {timesheet?.periodId === period.id && (
            <div>
              <p>Nguồn của các ca trên trang đã được kiểm tra · Quy tắc {attendancePolicyVersionLabel(timesheet.page.ruleVersion)}. Phút quan sát chưa phải công được công nhận.</p>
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
              <p>Trang {Math.floor(timesheet.offset / 25) + 1}</p>
              <button disabled={timesheetBusy || timesheet.offset === 0} onClick={() => void loadTimesheet(Math.max(0, timesheet.offset - 25))}>Trang trước</button>
              <button disabled={timesheetBusy || timesheet.page.nextOffset === null} onClick={() => void loadTimesheet(timesheet.page.nextOffset ?? 0)}>Trang sau</button>
            </div>
          )}
        </div>
      )}
      {canReview && period && (
        <div>
          <button disabled={matrixBusy} onClick={() => void loadMatrix(0)}>
            Xem ma trận nhân viên × ngày
          </button>
          {matrixBusy && <p role="status">Đang lấy ma trận bảng công…</p>}
          {matrixMessage && <p role="alert">{matrixMessage}</p>}
          {matrix?.periodId === period.id && (
            <div>
              <p>Mỗi ô là phút quan sát của ca bắt đầu trong ngày đó (→ phút sau bút toán nếu có). (!) là còn ngoại lệ, – là không có ca. Bấm vào ô để xem nguồn và bút toán bên dưới bảng. Quy tắc {attendancePolicyVersionLabel(matrix.page.ruleVersion)}. Chưa phải ngày công hay phút trả lương.</p>
              <div className={styles.tableScroll}><table aria-label="Ma trận bảng công">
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
                  <section aria-label="Chi tiết ô bảng công">
                    <h4>{employeeDisplay(row.employee, matrix.offset + openCell.row + 1)} · ngày {cell.date}</h4>
                    {cell.shifts.map((item) => (
                      <div key={item.assignment.id}>
                        <p>Ca {attendanceDateTimeLabel(item.assignment.startsAt)} – {attendanceDateTimeLabel(item.assignment.endsAt)} · {minutesLabel(item.line.observedMinutes, item.line.adjustedMinutes)} phút</p>
                        <p>Ngoại lệ: {item.exceptions.length ? item.exceptions.map((issue) => attendanceExceptionLabel(issue.code)).join(", ") : "Không có"}</p>
                        <TimesheetSources appId={appId} item={item} />
                      </div>
                    ))}
                  </section>
                );
              })()}
              {!matrix.page.rows.length && <p>Không có nhân viên có ca trong kỳ này.</p>}
              <p>Trang {Math.floor(matrix.offset / 20) + 1}</p>
              <button disabled={matrixBusy || matrix.offset === 0} onClick={() => void loadMatrix(Math.max(0, matrix.offset - 20))}>Trang trước</button>
              <button disabled={matrixBusy || matrix.page.nextOffset === null} onClick={() => void loadMatrix(matrix.page.nextOffset ?? 0)}>Trang sau</button>
            </div>
          )}
        </div>
      )}
      {message && <p role="status" className={styles.notice}>{message}</p>}
      {currentReview && period && (
        <div>
              {currentReview.summary && (
                <p>Tổng hợp toàn kỳ: {currentReview.summary.lineCount} ca, {currentReview.summary.observedMinutes} phút quan sát{currentReview.summary.adjustedMinutes !== null && currentReview.summary.adjustedMinutes !== undefined ? `, ${currentReview.summary.adjustedMinutes} phút sau điều chỉnh` : ""}, {currentReview.summary.exceptionCount} ngoại lệ · Quy tắc {attendancePolicyVersionLabel(currentReview.summary.ruleVersion)}. Chưa quy đổi thành ngày công hoặc tiền lương.</p>
              )}
              {Boolean(currentReview.summary?.employees?.length) && (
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
              )}
              <p>{currentReview.lines.length} dòng nguồn, {currentReview.exceptions.length} ngoại lệ.</p>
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
              <ul aria-label="Ngoại lệ">
                {currentReview.exceptions.map((issue, index) => (
                  <li key={`${issue.code}-${issue.assignmentId ?? index}`}>
                    {attendanceExceptionLabel(issue.code)} · {employeeDisplay(issue.employee)}
                  </li>
                ))}
              </ul>
        </div>
      )}
      {period && (canConfirm || canReconcile) && !canReview && (
        <p>
          Không có quyền xem đối soát; API sẽ kiểm tra ngoại lệ và nguồn trước
          khi ghi nhận.
        </p>
      )}
      {period && period.latestRevision > 0 && canReconcile && (
        <div>
          <label>
            Lý do đối soát kỳ đã chốt
            <input
              required
              minLength={10}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <button
            disabled={
              busy ||
              reason.trim().length < 10 ||
              (canReview &&
                (!currentReview || currentReview.exceptions.length > 0))
            }
            onClick={() =>
              void mutate(
                () =>
                  reconcileAttendancePeriod(appId, period.id, {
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
      {period && period.latestRevision === 0 && canConfirm && (
        <button
          disabled={
            busy ||
            (canReview &&
              (!currentReview || currentReview.exceptions.length > 0))
          }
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
    </section>
  );
}
