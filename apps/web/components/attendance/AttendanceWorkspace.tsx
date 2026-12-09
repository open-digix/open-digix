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

import { useCallback, useEffect, useRef, useState } from "react";
import {
  listAttendance,
  listAttendanceApprovalInbox,
} from "@/lib/attendance/actions";
import type {
  Assignment,
  AttendanceReadable,
  AttendancePolicy,
  Event,
  Period,
  Request,
  Shift,
} from "@/lib/attendance/types";
import styles from "./AttendanceWorkspace.module.css";
import AttendanceLoadingSkeleton from "./AttendanceLoadingSkeleton";
import type { AttendanceView } from "@/lib/app-runtime/attendance-pages";
import AttendancePeriods from "./AttendancePeriods";
import AttendanceShifts from "./AttendanceShifts";
import AttendanceEvents from "./AttendanceEvents";
import AttendanceApprovals from "./AttendanceApprovals";
import WorkspaceLoadingSkeleton from "../workspace/WorkspaceLoadingSkeleton";
import {
  attendancePolicyVersionLabel,
  attendanceTimeZoneLabel,
} from "@/lib/attendance/display";

function monthRange(year: number, month: number) {
  const from = new Date(Date.UTC(year, month - 1, 1, -7)).toISOString();
  const to = new Date(Date.UTC(year, month, 1, -7)).toISOString();
  return { from, to };
}

function monthLabel(value: string): string {
  const date = new Date(`${value}-01T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return value;
  const formatted = new Intl.DateTimeFormat("vi-VN", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

interface AttendanceWorkspaceProps {
  appId: string;
  view?: AttendanceView;
  /** Employee link comes from a server-verified projection, never browser storage. */
  myEmployee?: { sourceAppId: string; employeeId: string };
  canCreateShift?: boolean;
  canAssignShift?: boolean;
  canCreatePeriod?: boolean;
  canReviewPeriod?: boolean;
  canConfirmPeriod?: boolean;
  canReconcilePeriod?: boolean;
  canApprove?: boolean;
  initialApprovalInbox?: Request[];
  approvalInboxError?: string;
  policy?: AttendancePolicy;
  canOpenPayroll?: boolean;
  initialPeriodId?: string;
  initialMonth?: string;
}

export default function AttendanceWorkspace({
  appId,
  view,
  myEmployee,
  canCreateShift = false,
  canAssignShift = false,
  canCreatePeriod = false,
  canReviewPeriod = false,
  canConfirmPeriod = false,
  canReconcilePeriod = false,
  canApprove = false,
  initialApprovalInbox = [],
  approvalInboxError,
  policy,
  canOpenPayroll = false,
  initialPeriodId,
  initialMonth,
}: AttendanceWorkspaceProps) {
  const [range, setRange] = useState(() => {
    if (initialMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(initialMonth)) {
      const [year, month] = initialMonth.split("-").map(Number);
      return monthRange(year, month);
    }
    const now = new Date();
    const vietnam = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Ho_Chi_Minh",
      year: "numeric",
      month: "numeric",
    }).formatToParts(now);
    const year = Number(vietnam.find((part) => part.type === "year")?.value);
    const month = Number(vietnam.find((part) => part.type === "month")?.value);
    return monthRange(year, month);
  });
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [eventNextCursor, setEventNextCursor] = useState<string | null>(null);
  const [eventScope, setEventScope] = useState<"all" | "me" | null>(null);
  const [eventPageRevision, setEventPageRevision] = useState(0);
  const [requests, setRequests] = useState<Request[]>([]);
  const [requestNextCursor, setRequestNextCursor] = useState<string | null>(null);
  const [approvalInbox, setApprovalInbox] =
    useState<Request[]>(initialApprovalInbox);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [readable, setReadable] = useState<AttendanceReadable | null>(null);
  const initialPeriodRange = initialMonth
    ? monthRange(...(initialMonth.split("-").map(Number) as [number, number]))
        .from
    : null;
  const [loading, setLoading] = useState(true);
  const [dataAvailable, setDataAvailable] = useState(false);
  const [dataScope, setDataScope] = useState("");
  const [message, setMessage] = useState("");
  const activeApp = useRef(appId);
  const monthInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    activeApp.current = appId;
  }, [appId]);

  const refresh = useCallback(async () => {
    setLoading(true);
    const [result, inboxResult] = await Promise.all([
      view === "approvals"
        ? Promise.resolve(null)
        : listAttendance(appId, range.from, range.to, view),
      canApprove && view !== "shifts"
        ? listAttendanceApprovalInbox(appId)
        : Promise.resolve(null),
    ]);
    if (activeApp.current !== appId) return;
    if (result?.ok) {
      setDataAvailable(true);
      setReadable(result.data.readable);
      setShifts(result.data.shifts);
      setAssignments(result.data.assignments);
      setEvents(result.data.events);
      setEventNextCursor(result.data.eventNextCursor ?? null);
      setEventScope(result.data.eventScope ?? null);
      setEventPageRevision((revision) => revision + 1);
      setRequests(result.data.requests);
      setRequestNextCursor(result.data.requestNextCursor ?? null);
      setPeriods(result.data.periods);
      setMessage("");
    } else {
      setDataAvailable(false);
      setReadable(null);
      // Never keep stale personnel data after a 403/revoked share or app switch.
      setShifts([]);
      setAssignments([]);
      setEvents([]);
      setEventNextCursor(null);
      setEventScope(null);
      setEventPageRevision((revision) => revision + 1);
      setRequests([]);
      setRequestNextCursor(null);
      setPeriods([]);
      setMessage(result?.message ?? "");
    }
    setApprovalInbox(inboxResult?.ok ? inboxResult.data : []);
    if (
      inboxResult &&
      !inboxResult.ok &&
      (result?.ok || view === "approvals")
    ) {
      setMessage(inboxResult.message);
    }
    setDataScope(appId);
    setLoading(false);
  }, [appId, canApprove, range.from, range.to, view]);

  useEffect(() => {
    // Schedule outside the synchronous effect body; old app data stays gated.
    void Promise.resolve().then(refresh);
  }, [refresh]);

  if (dataScope !== appId) {
    return <AttendanceLoadingSkeleton />;
  }

  const selectedMonth = new Date(new Date(range.from).getTime() + 7 * 3_600_000)
    .toISOString()
    .slice(0, 7);

  return (
    <section aria-label="Chấm công" className={styles.workspace}>
      <header className="page-header">
        <div>
          <div className="eyebrow">NHÂN SỰ · CHẤM CÔNG</div>
          <h1>
            {(
              {
                shifts: "Ca làm việc",
                assignments: "Phân ca",
                events: "Bảng chấm công",
                requests: "Đơn chấm công",
                approvals: "Việc cần duyệt",
                periods: "Kỳ công",
              } as Record<AttendanceView, string>
            )[view!] ?? "Chấm công"}
          </h1>
          <p>
            Ca → sự kiện/đơn → đối soát → xác nhận công. Chưa tính lương tại
            đây.
          </p>
        </div>
      </header>
      {policy && (
        <div
          className={styles.policy}
          role="region"
          aria-label="Quy tắc chấm công"
        >
          <div className={styles.policyTitle}>
            {attendancePolicyVersionLabel(policy.version)}
          </div>
          <div className={styles.policyGrid}>
            <div className={styles.policyItem}>
              <span className={styles.policyLabel}>Kỳ &amp; múi giờ</span>
              <span>
                Kỳ tháng theo {attendanceTimeZoneLabel(policy.timeZone)}
              </span>
            </div>
            <div className={styles.policyItem}>
              <span className={styles.policyLabel}>Ca mẫu &amp; ân hạn</span>
              <span>
                {policy.officeShift.startsAt}–{policy.officeShift.endsAt} (nghỉ{" "}
                {policy.officeShift.breakStartsAt}–
                {policy.officeShift.breakEndsAt}) · Ân hạn{" "}
                {policy.lateGraceMinutes} phút (áp dụng khi kỳ dùng phiên bản
                này; không tự trừ công/lương)
              </span>
            </div>
            <div className={styles.policyItem}>
              <span className={styles.policyLabel}>Hạn bổ sung</span>
              <span>
                17:00 ngày làm việc thứ {policy.cutoffWorkingDays} sau kỳ
                (T2–T6; HR kiểm tra ngày lễ)
              </span>
            </div>
            <div className={styles.policyItem}>
              <span className={styles.policyLabel}>
                Phê duyệt &amp; ngoại lệ
              </span>
              <span>
                Nghỉ, làm thêm và điều chỉnh phải duyệt; thiếu chấm công là
                ngoại lệ, không tự tính lương.
              </span>
            </div>
          </div>
        </div>
      )}
      <div className={styles.toolbar}>
        <label>
          Kỳ xem
          <div
            className={styles.monthPicker}
            onClick={() => {
              const el = monthInputRef.current;
              if (!el) return;
              el.focus();
              try {
                el.showPicker?.();
              } catch {
                // Fallback for browsers blocking showPicker outside user gesture.
              }
            }}
          >
            <span aria-hidden="true">{monthLabel(selectedMonth)}</span>
            <svg
              className={styles.monthPickerIcon}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M16 2v4M8 2v4M3 10h18" />
            </svg>
            <input
              ref={monthInputRef}
              className={styles.monthPickerInput}
              type="month"
              aria-label="Chọn kỳ xem"
              value={selectedMonth}
              onClick={(event) => {
                event.stopPropagation();
                try {
                  event.currentTarget.showPicker?.();
                } catch {
                  // Ignore if already open or unsupported.
                }
              }}
              onChange={(event) => {
                const [year, month] = event.target.value.split("-").map(Number);
                if (!year || !month) return;
                setRange(monthRange(year, month));
              }}
            />
          </div>
        </label>
        <button
          type="button"
          className={styles.reloadIconButton}
          aria-label="Tải lại"
          title="Tải lại"
          onClick={() => void refresh()}
          disabled={loading}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M21 12a9 9 0 1 1-2.64-6.36" />
            <path d="M21 3v6h-6" />
          </svg>
        </button>
      </div>
      {loading && (
        <WorkspaceLoadingSkeleton
          label="Đang cập nhật dữ liệu chấm công"
          fullPage={false}
          variant="table"
          rows={2}
        />
      )}
      {message && (
        <p role="status" className={styles.notice}>
          {message}
        </p>
      )}
      <div className={styles.grid}>
        {dataAvailable &&
          readable &&
          (!view || view === "shifts" || view === "assignments") && (
            <AttendanceShifts
              key={`${appId}:shifts:${readable.shifts}:${readable.assignments}`}
              appId={appId}
              view={view}
              shifts={shifts}
              assignments={assignments}
              canCreateShift={canCreateShift}
              canAssignShift={canAssignShift}
              canReadShifts={readable.shifts}
              canReadAssignments={readable.assignments}
              showAssignmentList={!myEmployee || canAssignShift}
              loading={loading}
              refresh={refresh}
            />
          )}
        {(!view || view === "approvals") && canApprove && (
          <AttendanceApprovals
            key={`${appId}:approvals`}
            appId={appId}
            inbox={approvalInbox}
            canApprove={canApprove}
            loading={loading}
            error={approvalInboxError}
            refresh={refresh}
          />
        )}
        {view === "approvals" && !canApprove && (
          <AttendanceApprovals
            appId={appId}
            inbox={[]}
            canApprove={false}
            loading={loading}
            error={approvalInboxError}
            refresh={refresh}
          />
        )}
        {dataAvailable && readable && (!view || view === "events" || view === "requests") && (
          <AttendanceEvents
            key={`${appId}:events:${range.from}:${eventPageRevision}:${readable.events}:${readable.requests}`}
            appId={appId}
            view={view}
            events={events}
            eventNextCursor={eventNextCursor}
            eventScope={eventScope}
            range={range}
            requests={requests}
            requestNextCursor={requestNextCursor}
            canReadEvents={readable.events}
            canReadRequests={readable.requests}
            canApprove={canApprove}
            myEmployee={myEmployee}
            refresh={refresh}
          />
        )}
        {dataAvailable && readable && (!view || view === "periods") && !readable.periods && (
          <p role="alert" className={styles.notice}>
            Bạn không có quyền xem kỳ công trong ứng dụng này.
          </p>
        )}
        {dataAvailable && readable?.periods && (!view || view === "periods") && (
          <AttendancePeriods
            key={range.from}
            appId={appId}
            range={range}
            periods={periods}
            events={events}
            requests={requests}
            policy={policy}
            canCreate={canCreatePeriod}
            canReview={canReviewPeriod}
            canConfirm={canConfirmPeriod}
            canReconcile={canReconcilePeriod}
            canOpenPayroll={canOpenPayroll}
            initialPeriodId={range.from === initialPeriodRange ? initialPeriodId : undefined}
            refresh={refresh}
          />
        )}
      </div>
    </section>
  );
}
