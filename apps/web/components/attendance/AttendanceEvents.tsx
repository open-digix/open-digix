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

import { useEffect, useRef, useState } from "react";
import { createAttendanceRequest, decideAttendanceRequest, listAttendanceEmployees, listAttendanceEventPage, listAttendanceRequestPage, recordAttendance } from "@/lib/attendance/actions";
import type { Event, Request } from "@/lib/attendance/types";
import type { AttendanceView } from "@/lib/app-runtime/attendance-pages";
import { attendanceDateInput } from "./date-input";
import {
  attendanceDateTimeLabel,
  attendanceEventKindLabel,
  attendanceRequestStatusLabel,
  attendanceRequestTypeLabel,
  attendanceTimeRangeLabel,
} from "@/lib/attendance/display";
import styles from "./AttendanceWorkspace.module.css";
import AttendanceRequestDetail from "./AttendanceRequestDetail";
import AttendanceEventDetail from "./AttendanceEventDetail";

interface Props {
  appId: string;
  view?: AttendanceView;
  events: Event[];
  eventNextCursor?: string | null;
  eventScope?: "all" | "me" | null;
  range?: { from: string; to: string };
  requests: Request[];
  requestNextCursor?: string | null;
  canReadEvents: boolean;
  canReadRequests: boolean;
  canApprove?: boolean;
  myEmployee?: { sourceAppId: string; employeeId: string };
  refresh: () => Promise<void>;
}

export default function AttendanceEvents({
  appId, view, events, eventNextCursor, eventScope, range, requests, requestNextCursor,
  canReadEvents, canReadRequests, canApprove, myEmployee, refresh,
}: Props) {
  const [requestType, setRequestType] = useState<"correction" | "leave" | "overtime">("correction");
  const [requestReason, setRequestReason] = useState("");
  const [requestFrom, setRequestFrom] = useState("");
  const [requestTo, setRequestTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [visibleEvents, setVisibleEvents] = useState(events);
  const [cursor, setCursor] = useState(eventNextCursor ?? null);
  const [pageBusy, setPageBusy] = useState(false);
  const [pageMessage, setPageMessage] = useState("");
  const [day, setDay] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"" | Event["source"]>("");
  const [activeRange, setActiveRange] = useState(range ?? { from: "", to: "" });
  const [activeSource, setActiveSource] = useState<Event["source"] | undefined>();
  const [activeEmployee, setActiveEmployee] = useState<Event["employee"] | undefined>();
  const [employeeNames, setEmployeeNames] = useState<Map<string, string>>(new Map());
  const [visibleRequests, setVisibleRequests] = useState(requests);
  const [requestCursor, setRequestCursor] = useState(requestNextCursor ?? null);
  const [requestPageBusy, setRequestPageBusy] = useState(false);
  const [requestPageMessage, setRequestPageMessage] = useState("");
  const [requestStatusFilter, setRequestStatusFilter] = useState<"" | Request["status"]>("");
  const [requestTypeFilter, setRequestTypeFilter] = useState<"" | Request["type"]>("");
  const [activeRequestStatus, setActiveRequestStatus] = useState<Request["status"] | undefined>();
  const [activeRequestType, setActiveRequestType] = useState<Request["type"] | undefined>();
  const sentRequests = visibleRequests.filter((request) => request.status !== "draft");
  const draftRequests = visibleRequests.filter((request) => request.status === "draft");
  const pendingPunch = useRef<{ kind: "in" | "out"; eventAt: string; key: string } | null>(null);

  useEffect(() => {
    pendingPunch.current = null;
  }, [appId, myEmployee?.sourceAppId, myEmployee?.employeeId]);

  useEffect(() => {
    if (view !== "events" || eventScope !== "all" || !canReadEvents) return;
    let active = true;
    void listAttendanceEmployees(appId).then((result) => {
      if (!active) return;
      setEmployeeNames(new Map(
        result.ok
          ? result.data.map((employee) => [
              `${appId}:${employee.id}`,
              `${employee.fullName} · ${employee.employeeCode}`,
            ])
          : [],
      ));
    });
    return () => { active = false; };
  }, [appId, view, eventScope, canReadEvents]);

  async function loadMoreEvents() {
    if (!range || !eventScope || !cursor || pageBusy) return;
    setPageBusy(true);
    try {
      const result = await listAttendanceEventPage(
        appId, activeRange.from, activeRange.to, eventScope, cursor, activeSource, activeEmployee,
      );
      if (result.ok) {
        setVisibleEvents((current) => [
          ...current,
          ...result.data.items.filter((item) => !current.some((row) => row.id === item.id)),
        ]);
        setCursor(result.data.nextCursor);
        setPageMessage("");
      } else if (result.status === 403) {
        await refresh();
      } else {
        setPageMessage(result.message);
      }
    } finally {
      setPageBusy(false);
    }
  }

  // null clears the employee filter; omitting the argument keeps the current one.
  async function applyEventFilters(next?: Event["employee"] | null) {
    if (!range || !eventScope || pageBusy) return;
    const employee = next === undefined ? activeEmployee : next ?? undefined;
    const month = new Date(new Date(range.from).getTime() + 7 * 3_600_000)
      .toISOString().slice(0, 7);
    if (day && !day.startsWith(`${month}-`)) {
      setPageMessage("Chọn ngày trong kỳ đang xem.");
      return;
    }
    const from = day ? new Date(`${day}T00:00:00+07:00`).toISOString() : range.from;
    const to = day
      ? new Date(new Date(from).getTime() + 24 * 3_600_000).toISOString()
      : range.to;
    const source = sourceFilter || undefined;
    setPageBusy(true);
    try {
      const result = await listAttendanceEventPage(appId, from, to, eventScope, null, source, employee);
      if (result.ok) {
        setVisibleEvents(result.data.items);
        setCursor(result.data.nextCursor);
        setActiveRange({ from, to });
        setActiveSource(source);
        setActiveEmployee(employee);
        setPageMessage("");
      } else if (result.status === 403) {
        await refresh();
      } else {
        setPageMessage(result.message);
      }
    } finally {
      setPageBusy(false);
    }
  }

  async function loadMoreRequests() {
    if (!range || !requestCursor || requestPageBusy) return;
    setRequestPageBusy(true);
    try {
      const result = await listAttendanceRequestPage(
        appId, range.from, range.to, requestCursor, activeRequestStatus, activeRequestType,
      );
      if (result.ok) {
        setVisibleRequests((current) => [
          ...current,
          ...result.data.items.filter((item) => !current.some((row) => row.id === item.id)),
        ]);
        setRequestCursor(result.data.nextCursor);
        setRequestPageMessage("");
      } else if (result.status === 403) {
        await refresh();
      } else {
        setRequestPageMessage(result.message);
      }
    } finally {
      setRequestPageBusy(false);
    }
  }

  async function applyRequestFilters() {
    if (!range || requestPageBusy) return;
    const status = requestStatusFilter || undefined;
    const type = requestTypeFilter || undefined;
    setRequestPageBusy(true);
    try {
      const result = await listAttendanceRequestPage(
        appId, range.from, range.to, null, status, type,
      );
      if (result.ok) {
        setVisibleRequests(result.data.items);
        setRequestCursor(result.data.nextCursor);
        setActiveRequestStatus(status);
        setActiveRequestType(type);
        setRequestPageMessage("");
      } else if (result.status === 403) {
        await refresh();
      } else {
        setRequestPageMessage(result.message);
      }
    } finally {
      setRequestPageBusy(false);
    }
  }

  async function mutate(action: () => Promise<{ ok: boolean; message?: string }>, success: string) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await action();
      if (result.ok) {
        await refresh();
        setMessage(success);
      } else {
        setMessage(result.message ?? "Không thể xử lý đơn.");
      }
    } catch {
      setMessage("Dữ liệu ngày giờ không hợp lệ. Vui lòng kiểm tra và thử lại.");
    } finally {
      setBusy(false);
    }
  }

  async function punch(kind: "in" | "out") {
    if (busy || !myEmployee) return;
    if (!pendingPunch.current || pendingPunch.current.kind !== kind) {
      pendingPunch.current = {
        kind, eventAt: new Date().toISOString(), key: crypto.randomUUID(),
      };
    }
    const pending = pendingPunch.current;
    setBusy(true);
    try {
      const result = await recordAttendance(appId, {
        employee: myEmployee,
        kind: pending.kind,
        eventAt: pending.eventAt,
        idempotencyKey: pending.key,
      });
      if (result.ok) {
        pendingPunch.current = null;
        await refresh();
        setMessage(kind === "in" ? "Đã ghi nhận giờ vào." : "Đã ghi nhận giờ ra.");
      } else {
        setMessage(result.message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.card}>
      <h2>{view === "requests" ? "Đơn chấm công" : "Sự kiện chấm công"}</h2>
      {view === "events" && canReadEvents && (
        <div className={styles.toolbar}>
          <label>Ngày trong kỳ
            <input type="date" value={day} onChange={(event) => setDay(event.target.value)} />
          </label>
          <label>Nguồn
            <select value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value as "" | Event["source"])}>
              <option value="">Tất cả nguồn</option>
              <option value="web">Ứng dụng</option>
              <option value="device">Thiết bị</option>
              <option value="manual">Nhập thủ công</option>
            </select>
          </label>
          <button type="button" disabled={pageBusy} onClick={() => void applyEventFilters()}>
            Lọc sự kiện
          </button>
          {activeEmployee && (
            <button type="button" disabled={pageBusy} onClick={() => void applyEventFilters(null)}>
              Bỏ lọc nhân viên
            </button>
          )}
        </div>
      )}
      {view === "events" && activeEmployee && (
        <p role="status">Đang lọc sự kiện của một nhân viên.</p>
      )}
      {view !== "requests" && (canReadEvents
        ? visibleEvents.length === 0
          ? <div className={styles.eventEmpty} role="status" aria-label="Không có sự kiện chấm công">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
              <h3>Chưa có lượt chấm công để hiển thị</h3>
              <p>Không có sự kiện không đồng nghĩa với vắng mặt. Hãy kiểm tra kỳ đang xem hoặc bộ lọc.</p>
            </div>
          : <p className={styles.eventCount}>
              {view === "events" ? `Đang hiển thị ${visibleEvents.length} sự kiện${eventScope === "me" ? " của bạn" : ""}.` : `${events.length} sự kiện được phép xem.`}
            </p>
        : <p role="alert">Bạn không có quyền xem sự kiện chấm công.</p>)}
      {view !== "requests" && canReadEvents && visibleEvents.length > 0 && (
        <div className={styles.tableScroll}>
          <table>
            <thead><tr>{view === "events" && eventScope === "all" && <th>Nhân viên</th>}<th>Loại</th><th>Thời điểm chấm</th><th>Hệ thống nhận</th><th>Nguồn</th><th>Ca liên quan</th>{view === "events" && eventScope === "all" && <th>Lọc</th>}</tr></thead>
            <tbody>{visibleEvents.map((item) => (
              <tr key={item.id}>
                {view === "events" && eventScope === "all" && (
                  <td>{employeeNames.get(`${item.employee.sourceAppId}:${item.employee.employeeId}`) ?? item.employee.employeeId}</td>
                )}
                <td>{attendanceEventKindLabel(item.kind)}</td>
                <td>{attendanceDateTimeLabel(item.eventAt)}</td>
                <td>{attendanceDateTimeLabel(item.receivedAt)}</td>
                <td>{item.source === "web" ? "Ứng dụng" : item.source === "device" ? "Thiết bị" : "Nhập thủ công"}</td>
                <td><AttendanceEventDetail appId={appId} event={item} scope={eventScope ?? "all"} /></td>
                {view === "events" && eventScope === "all" && (
                  <td>
                    <button type="button" disabled={pageBusy} onClick={() => void applyEventFilters(item.employee)}>
                      Chỉ nhân viên này
                    </button>
                  </td>
                )}
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {view === "events" && canReadEvents && cursor && (
        <button type="button" disabled={pageBusy} onClick={() => void loadMoreEvents()}>
          {pageBusy ? "Đang tải thêm" : "Xem thêm sự kiện"}
        </button>
      )}
      {pageMessage && <p role="alert">{pageMessage}</p>}
      {view === "requests" && canReadRequests && (
        <div className={styles.toolbar}>
          <label>Trạng thái đơn
            <select value={requestStatusFilter} onChange={(event) => setRequestStatusFilter(event.target.value as "" | Request["status"])}>
              <option value="">Tất cả trạng thái</option>
              <option value="draft">Nháp</option>
              <option value="submitted">Chờ duyệt</option>
              <option value="approved">Đã duyệt</option>
              <option value="rejected">Đã từ chối</option>
            </select>
          </label>
          <label>Loại đơn
            <select value={requestTypeFilter} onChange={(event) => setRequestTypeFilter(event.target.value as "" | Request["type"])}>
              <option value="">Tất cả loại</option>
              <option value="correction">Cập nhật công</option>
              <option value="leave">Nghỉ</option>
              <option value="overtime">Làm thêm</option>
            </select>
          </label>
          <button type="button" disabled={requestPageBusy} onClick={() => void applyRequestFilters()}>
            Lọc đơn
          </button>
        </div>
      )}
      {view !== "events" && (canReadRequests
        ? <p>{view === "requests" ? `Đang hiển thị ${visibleRequests.length} đơn.` : `${requests.length} đơn được phép xem.`}</p>
        : <p role="alert">Bạn không có quyền xem đơn chấm công.</p>)}
      {myEmployee ? (
        <>
          {view !== "requests" && (
            <div>
              <button type="button" disabled={busy} onClick={() => void punch("in")}>Chấm vào</button>{" "}
              <button type="button" disabled={busy} onClick={() => void punch("out")}>Chấm ra</button>
            </div>
          )}
          {view !== "events" && (
            <details className={styles.requestCreate}>
              <summary>Tạo đơn mới</summary>
              <form onSubmit={(event) => {
                event.preventDefault();
                void mutate(() => createAttendanceRequest(appId, {
                  employee: myEmployee,
                  type: requestType,
                  startsAt: attendanceDateInput(requestFrom),
                  endsAt: attendanceDateInput(requestTo),
                  reason: requestReason,
                }), "Đã tạo đơn nháp.");
              }}>
                <label>Loại
                  <select value={requestType} onChange={(event) => setRequestType(event.target.value as typeof requestType)}>
                    <option value="correction">Cập nhật công</option>
                    <option value="leave">Nghỉ</option>
                    <option value="overtime">Làm thêm</option>
                  </select>
                </label>
                <label>Bắt đầu (giờ Việt Nam, UTC+07)
                  <input required type="datetime-local" value={requestFrom} onChange={(event) => setRequestFrom(event.target.value)} />
                </label>
                <label>Kết thúc (giờ Việt Nam, UTC+07)
                  <input required type="datetime-local" value={requestTo} onChange={(event) => setRequestTo(event.target.value)} />
                </label>
                <label>Lý do
                  <input required value={requestReason} onChange={(event) => setRequestReason(event.target.value)} />
                </label>
                <button disabled={busy}>Tạo đơn nháp</button>
              </form>
            </details>
          )}
        </>
      ) : view !== "requests" ? (
        <p>Chưa có hồ sơ nhân viên được liên kết với tài khoản này.</p>
      ) : null}
      {view !== "events" && canReadRequests && (
        <>
        {view === "requests" && <h3 className={styles.requestSectionTitle}>Đơn đã gửi <span>{sentRequests.length}</span></h3>}
        {view === "requests" && sentRequests.length === 0 && (
          <p className={styles.requestEmpty}>Chưa có đơn đã gửi trong danh sách đang xem.</p>
        )}
        {(view === "requests" ? sentRequests : visibleRequests).length > 0 && <ul className={styles.requestList}>
          {(view === "requests" ? sentRequests : visibleRequests).map((request) => (
            <li key={request.id} className={styles.requestCard}>
              <div className={styles.requestCardHeader}>
                <strong>{attendanceRequestTypeLabel(request.type)}</strong>
                <span className={`${styles.requestBadge} ${styles[`requestBadge_${request.status}`]}`}>
                  {attendanceRequestStatusLabel(request.status)}
                </span>
              </div>
              <p className={styles.requestTime}>{attendanceTimeRangeLabel(request.startsAt, request.endsAt)}</p>
              {request.reason && <p className={styles.requestReason}>Lý do: {request.reason}</p>}
              {request.status === "approved" && request.decidedAt && (
                <p className={styles.requestOutcome}>Đã duyệt lúc {attendanceDateTimeLabel(request.decidedAt)}</p>
              )}
              {request.status === "rejected" && (
                <p className={styles.requestOutcome}>Đã từ chối{request.decisionReason ? `: ${request.decisionReason}` : ""}</p>
              )}
              <AttendanceRequestDetail appId={appId} request={request} canApprove={canApprove} />
              {request.status === "draft" && myEmployee?.employeeId === request.employee.employeeId &&
                myEmployee.sourceAppId === request.employee.sourceAppId && (
                <button disabled={busy} onClick={() => void mutate(
                  () => decideAttendanceRequest(appId, request.id, "submit", request.lockVersion),
                  "Đã gửi đơn.",
                )}>
                  Gửi đơn
                </button>
              )}
            </li>
          ))}
        </ul>}
        {view === "requests" && draftRequests.length > 0 && (
          <section className={styles.requestDrafts} aria-label="Đơn nháp">
            <h3 className={styles.requestSectionTitle}>Đơn nháp <span>{draftRequests.length}</span></h3>
            <ul className={styles.requestList}>
              {draftRequests.map((request) => (
                <li key={request.id} className={styles.requestCard}>
                  <div className={styles.requestCardHeader}>
                    <strong>{attendanceRequestTypeLabel(request.type)}</strong>
                    <span className={styles.requestBadge}>{attendanceRequestStatusLabel(request.status)}</span>
                  </div>
                  <p className={styles.requestTime}>{attendanceTimeRangeLabel(request.startsAt, request.endsAt)}</p>
                  {request.reason && <p className={styles.requestReason}>Lý do: {request.reason}</p>}
                  <AttendanceRequestDetail appId={appId} request={request} />
                  {myEmployee?.employeeId === request.employee.employeeId &&
                    myEmployee.sourceAppId === request.employee.sourceAppId && (
                    <button type="button" disabled={busy} onClick={() => void mutate(
                      () => decideAttendanceRequest(appId, request.id, "submit", request.lockVersion),
                      "Đã gửi đơn.",
                    )}>Gửi đơn</button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        </>
      )}
      {view === "requests" && canReadRequests && requestCursor && (
        <button type="button" disabled={requestPageBusy} onClick={() => void loadMoreRequests()}>
          {requestPageBusy ? "Đang tải thêm" : "Xem thêm đơn"}
        </button>
      )}
      {requestPageMessage && <p role="alert">{requestPageMessage}</p>}
      {message && <p role="status" className={styles.notice}>{message}</p>}
    </section>
  );
}
