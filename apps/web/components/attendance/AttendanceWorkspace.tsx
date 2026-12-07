"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  assignAttendanceShift,
  confirmAttendancePeriod,
  createAttendancePeriod,
  createAttendanceRequest,
  createAttendanceShift,
  decideAttendanceRequest,
  listAttendance,
  listAttendanceApprovalInbox,
  listAttendanceEmployees,
  recordAttendance,
  reconcileAttendancePeriod,
  reviewAttendancePeriod,
} from "@/lib/attendance/actions";
import type {
  Assignment,
  AttendancePolicy,
  Event,
  Period,
  Request,
  Review,
  Shift,
} from "@/lib/attendance/types";
import styles from "./AttendanceWorkspace.module.css";
import type { AttendanceView } from "@/lib/app-runtime/attendance-pages";

/** The form is explicitly in Vietnam time; never infer an offset from the browser. */
const dateInput = (value: string): string => {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    throw new Error("Ngày giờ Việt Nam chưa hợp lệ.");
  }
  const date = new Date(`${value}:00+07:00`);
  if (!Number.isFinite(date.getTime())) {
    throw new Error("Ngày giờ Việt Nam chưa hợp lệ.");
  }
  return date.toISOString();
};

function monthRange(year: number, month: number) {
  const from = new Date(Date.UTC(year, month - 1, 1, -7)).toISOString();
  const to = new Date(Date.UTC(year, month, 1, -7)).toISOString();
  return { from, to };
}

interface AttendanceWorkspaceProps {
  appId: string;
  view?: AttendanceView;
  /** Employee link comes from a server-verified projection, never browser storage. */
  myEmployee?: { sourceAppId: string; employeeId: string };
  canManage?: boolean;
  canApprove?: boolean;
  initialApprovalInbox?: Request[];
  policy?: AttendancePolicy;
}

export default function AttendanceWorkspace({
  appId,
  view,
  myEmployee,
  canManage = false,
  canApprove = false,
  initialApprovalInbox = [],
  policy,
}: AttendanceWorkspaceProps) {
  const [range, setRange] = useState(() => {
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
  const [requests, setRequests] = useState<Request[]>([]);
  const [approvalInbox, setApprovalInbox] =
    useState<Request[]>(initialApprovalInbox);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [review, setReview] = useState<Review | null>(null);
  const [loading, setLoading] = useState(true);
  const [dataScope, setDataScope] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [selectedPeriod, setSelectedPeriod] = useState("");
  const [shiftName, setShiftName] = useState("");
  const [shiftFrom, setShiftFrom] = useState("");
  const [shiftTo, setShiftTo] = useState("");
  const [assignedShift, setAssignedShift] = useState("");
  const [selectedEmployee, setSelectedEmployee] = useState({ appId, id: "" });
  const [employeeList, setEmployeeList] = useState<{
    appId: string;
    items: { id: string; employeeCode: string; fullName: string }[];
    error: string;
  }>({ appId: "", items: [], error: "" });
  const employeeId = selectedEmployee.appId === appId ? selectedEmployee.id : "";
  const employees = employeeList.appId === appId ? employeeList.items : [];
  const employeeListError =
    employeeList.appId === appId ? employeeList.error : "";
  const [requestType, setRequestType] = useState<
    "correction" | "leave" | "overtime"
  >("correction");
  const [requestReason, setRequestReason] = useState("");
  const [inboxRejectionReasons, setInboxRejectionReasons] = useState<
    Record<string, string>
  >({});
  const [reconciliationReason, setReconciliationReason] = useState("");
  const pendingPunch = useRef<{
    kind: "in" | "out";
    eventAt: string;
    key: string;
  } | null>(null);
  const activeApp = useRef(appId);

  useEffect(() => {
    activeApp.current = appId;
    pendingPunch.current = null;
  }, [appId, myEmployee?.sourceAppId, myEmployee?.employeeId]);

  const refresh = useCallback(async () => {
    setLoading(true);
    const [result, inboxResult] = await Promise.all([
      listAttendance(appId, range.from, range.to),
      canApprove ? listAttendanceApprovalInbox(appId) : Promise.resolve(null),
    ]);
    if (activeApp.current !== appId) return;
    if (result.ok) {
      setShifts(result.data.shifts);
      setAssignments(result.data.assignments);
      setEvents(result.data.events);
      setRequests(result.data.requests);
      setPeriods(result.data.periods);
      setMessage("");
    } else {
      // Never keep stale personnel data after a 403/revoked share or app switch.
      setShifts([]);
      setAssignments([]);
      setEvents([]);
      setRequests([]);
      setPeriods([]);
      setReview(null);
      setMessage(result.message);
    }
    setApprovalInbox(inboxResult?.ok ? inboxResult.data : []);
    if (inboxResult && !inboxResult.ok && result.ok) {
      setMessage(inboxResult.message);
    }
    setDataScope(appId);
    setLoading(false);
  }, [appId, canApprove, range.from, range.to]);

  useEffect(() => {
    // Schedule outside the synchronous effect body; old app data stays gated.
    void Promise.resolve().then(refresh);
  }, [refresh]);

  useEffect(() => {
    if (!canManage) return;
    let current = true;
    void listAttendanceEmployees(appId).then((result) => {
      if (!current) return;
      setEmployeeList({
        appId,
        items: result.ok ? result.data : [],
        error: result.ok ? "" : result.message,
      });
    });
    return () => {
      current = false;
    };
  }, [appId, canManage]);

  async function mutate<T>(
    work: () => Promise<
      | { ok: true; data: T }
      | { ok: false; status: number; code: string; message: string }
    >,
    success: string,
  ) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await work();
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      await refresh();
      setMessage(success);
    } catch {
      setMessage(
        "Dữ liệu ngày giờ không hợp lệ. Vui lòng kiểm tra và thử lại.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function reviewSelected() {
    if (!selectedPeriod) return;
    const result = await reviewAttendancePeriod(appId, selectedPeriod);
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
  }

  async function punch(kind: "in" | "out") {
    if (busy || !myEmployee) return;
    if (!pendingPunch.current || pendingPunch.current.kind !== kind) {
      pendingPunch.current = {
        kind,
        eventAt: new Date().toISOString(),
        key: crypto.randomUUID(),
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
        setMessage(
          kind === "in" ? "Đã ghi nhận giờ vào." : "Đã ghi nhận giờ ra.",
        );
      } else {
        setMessage(result.message);
      }
    } finally {
      setBusy(false);
    }
  }

  if (dataScope !== appId) {
    return (
      <section
        aria-label="Chấm công"
        role="status"
        className={styles.workspace}
      >
        Đang tải dữ liệu ứng dụng…
      </section>
    );
  }

  return (
    <section aria-label="Chấm công" className={styles.workspace}>
      <header className={styles.header}>
        <h1>
          {(
            {
              shifts: "Ca làm việc",
              assignments: "Phân ca",
              events: "Bảng chấm công",
              requests: "Đơn chấm công",
              periods: "Kỳ công",
            } as Record<AttendanceView, string>
          )[view!] ?? "Chấm công"}
        </h1>
        <p>
          Ca → sự kiện/đơn → đối soát → xác nhận công. Chưa tính lương tại đây.
        </p>
      </header>
      {policy && (
        <p className={styles.policy}>
          Quy tắc {policy.version}: kỳ tháng theo {policy.timeZone}; ca mẫu{" "}
          {policy.officeShift.startsAt}–{policy.officeShift.endsAt}, nghỉ{" "}
          {policy.officeShift.breakStartsAt}–{policy.officeShift.breakEndsAt};
          ân hạn cảnh báo {policy.lateGraceMinutes} phút; hạn bổ sung 17:00 ngày
          làm việc thứ {policy.cutoffWorkingDays} sau kỳ (thứ Hai–thứ Sáu; HR
          kiểm tra ngày lễ). Nghỉ, làm thêm và điều chỉnh phải duyệt; thiếu chấm
          công là ngoại lệ, không tự tính lương.
        </p>
      )}
      <div className={styles.toolbar}>
        <label>
          Kỳ xem
          <input
            type="month"
            value={new Date(new Date(range.from).getTime() + 7 * 3_600_000)
              .toISOString()
              .slice(0, 7)}
            onChange={(event) => {
              const [year, month] = event.target.value.split("-").map(Number);
              if (!year || !month) return;
              setRange(monthRange(year, month));
              setReview(null);
            }}
          />
        </label>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading || busy}
        >
          Tải lại
        </button>
      </div>
      {loading && (
        <p role="status" className={styles.notice}>
          Đang tải dữ liệu có quyền…
        </p>
      )}
      {message && (
        <p role="status" className={styles.notice}>
          {message}
        </p>
      )}
      <div className={styles.grid}>
        {(!view ||
          view === "shifts" ||
          view === "assignments" ||
          view === "requests") && (
          <section className={styles.card}>
            <h2>
              {view === "requests"
                ? "Hộp việc duyệt"
                : view === "assignments"
                  ? "Phân ca"
                  : "Ca làm việc"}
            </h2>
            {view !== "requests" && !loading && !shifts.length && !message && (
              <p>
                Chưa có ca. Người phụ trách cần cấu hình và cấp quyền nguồn nhân
                viên trước khi phân ca.
              </p>
            )}
            {view !== "requests" && (
              <ul>
                {shifts.map((shift) => (
                  <li key={shift.id}>
                    {shift.name} · {shift.startsAt} → {shift.endsAt} (
                    {shift.timeZone})
                  </li>
                ))}
              </ul>
            )}
            {canApprove && (
              <section
                aria-label="Hộp việc duyệt"
                className={styles.subsection}
              >
                <h3>Hộp việc duyệt</h3>
                {approvalInbox.length === 0 ? (
                  <p>Không có đơn đang chờ bạn duyệt.</p>
                ) : (
                  <ul>
                    {approvalInbox.map((request) => (
                      <li key={`inbox-${request.id}`}>
                        {request.type} · {request.startsAt} → {request.endsAt} ·{" "}
                        {request.employee.employeeId}
                        <button
                          disabled={busy}
                          onClick={() =>
                            void mutate(
                              () =>
                                decideAttendanceRequest(
                                  appId,
                                  request.id,
                                  "approve",
                                  request.lockVersion,
                                ),
                              "Đã duyệt đơn trong hộp việc.",
                            )
                          }
                        >
                          Duyệt đơn
                        </button>
                        <label>
                          Lý do từ chối
                          <input
                            value={inboxRejectionReasons[request.id] ?? ""}
                            onChange={(event) =>
                              setInboxRejectionReasons((reasons) => ({
                                ...reasons,
                                [request.id]: event.target.value,
                              }))
                            }
                          />
                        </label>
                        <button
                          disabled={
                            busy ||
                            (inboxRejectionReasons[request.id] ?? "").trim()
                              .length < 3
                          }
                          onClick={() =>
                            void mutate(
                              () =>
                                decideAttendanceRequest(
                                  appId,
                                  request.id,
                                  "reject",
                                  request.lockVersion,
                                  inboxRejectionReasons[request.id],
                                ),
                              "Đã từ chối đơn trong hộp việc.",
                            )
                          }
                        >
                          Từ chối đơn
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
            {canManage && view !== "requests" && (
              <details>
                <summary>Tạo ca và phân ca</summary>
                <p>
                  Chọn nhân viên từ module Nhân sự của ứng dụng hiện tại. API
                  kiểm tra quyền và trạng thái hồ sơ trước khi phân ca.
                </p>
                {view !== "assignments" && (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      void mutate(
                        () =>
                          createAttendanceShift(appId, {
                            name: shiftName,
                            timeZone: "Asia/Ho_Chi_Minh",
                            startsAt: dateInput(shiftFrom),
                            endsAt: dateInput(shiftTo),
                          }),
                        "Đã tạo ca.",
                      );
                    }}
                  >
                    <label>
                      Tên ca{" "}
                      <input
                        required
                        value={shiftName}
                        onChange={(event) => setShiftName(event.target.value)}
                      />
                    </label>
                    <label>
                      Bắt đầu (giờ Việt Nam, UTC+07){" "}
                      <input
                        required
                        type="datetime-local"
                        value={shiftFrom}
                        onChange={(event) => setShiftFrom(event.target.value)}
                      />
                    </label>
                    <label>
                      Kết thúc (giờ Việt Nam, UTC+07){" "}
                      <input
                        required
                        type="datetime-local"
                        value={shiftTo}
                        onChange={(event) => setShiftTo(event.target.value)}
                      />
                    </label>
                    <button disabled={busy}>Tạo ca</button>
                  </form>
                )}
                {view !== "shifts" && (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      void mutate(
                        () =>
                          assignAttendanceShift(appId, assignedShift, {
                            sourceAppId: appId,
                            employeeId,
                          }),
                        "Đã phân ca.",
                      );
                    }}
                  >
                    <label>
                      Ca{" "}
                      <select
                        required
                        value={assignedShift}
                        onChange={(event) =>
                          setAssignedShift(event.target.value)
                        }
                      >
                        <option value="">Chọn ca</option>
                        {shifts.map((shift) => (
                          <option key={shift.id} value={shift.id}>
                            {shift.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Nhân viên{" "}
                      <select
                        required
                        value={employeeId}
                        onChange={(event) =>
                          setSelectedEmployee({ appId, id: event.target.value })
                        }
                      >
                        <option value="">Chọn nhân viên</option>
                        {employees.map((employee) => (
                          <option key={employee.id} value={employee.id}>
                            {employee.employeeCode} · {employee.fullName}
                          </option>
                        ))}
                      </select>
                    </label>
                    {employeeListError && <p role="alert">{employeeListError}</p>}
                    <button disabled={busy || employees.length === 0}>Phân ca</button>
                  </form>
                )}
              </details>
            )}
            {view !== "requests" && (
              <p>{assignments.length} phân ca được phép xem trong kỳ.</p>
            )}
          </section>
        )}
        {(!view || view === "events" || view === "requests") && (
          <section className={styles.card}>
            <h2>
              {view === "requests" ? "Đơn chấm công" : "Sự kiện chấm công"}
            </h2>
            <p>
              {events.length} sự kiện · {requests.length} đơn được phép xem.
              Thiếu sự kiện không tự coi là vắng mặt.
            </p>
            {myEmployee ? (
              <>
                {view !== "requests" && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void punch("in")}
                    >
                      Chấm vào
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void punch("out")}
                    >
                      Chấm ra
                    </button>
                  </>
                )}
                {view !== "events" && (
                  <details>
                    <summary>Tạo đơn</summary>
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        void mutate(
                          () =>
                            createAttendanceRequest(appId, {
                              employee: myEmployee,
                              type: requestType,
                              startsAt: dateInput(shiftFrom),
                              endsAt: dateInput(shiftTo),
                              reason: requestReason,
                            }),
                          "Đã tạo đơn nháp.",
                        );
                      }}
                    >
                      <label>
                        Loại{" "}
                        <select
                          value={requestType}
                          onChange={(event) =>
                            setRequestType(
                              event.target.value as typeof requestType,
                            )
                          }
                        >
                          <option value="correction">Cập nhật công</option>
                          <option value="leave">Nghỉ</option>
                          <option value="overtime">Làm thêm</option>
                        </select>
                      </label>
                      <label>
                        Bắt đầu (giờ Việt Nam, UTC+07){" "}
                        <input
                          required
                          type="datetime-local"
                          value={shiftFrom}
                          onChange={(event) => setShiftFrom(event.target.value)}
                        />
                      </label>
                      <label>
                        Kết thúc (giờ Việt Nam, UTC+07){" "}
                        <input
                          required
                          type="datetime-local"
                          value={shiftTo}
                          onChange={(event) => setShiftTo(event.target.value)}
                        />
                      </label>
                      <label>
                        Lý do{" "}
                        <input
                          required
                          value={requestReason}
                          onChange={(event) =>
                            setRequestReason(event.target.value)
                          }
                        />
                      </label>
                      <button disabled={busy}>Tạo đơn nháp</button>
                    </form>
                  </details>
                )}
              </>
            ) : (
              <p>Chưa có hồ sơ nhân viên được liên kết với tài khoản này.</p>
            )}
            {view !== "events" && (
              <ul>
                {requests.map((request) => (
                  <li key={request.id}>
                    {request.type} · {request.status} · {request.startsAt}
                    {request.status === "draft" && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          void mutate(
                            () =>
                              decideAttendanceRequest(
                                appId,
                                request.id,
                                "submit",
                                request.lockVersion,
                              ),
                            "Đã gửi đơn.",
                          )
                        }
                      >
                        Gửi đơn
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {(!view || view === "periods") && (
          <section className={styles.card}>
            <h2>Kỳ công và đối soát</h2>
            {!canManage && (
              <p>
                {periods.length} kỳ công được phép xem. Xác nhận công yêu cầu
                quyền quản lý.
              </p>
            )}
            {canManage && (
              <>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void mutate(
                      () =>
                        createAttendancePeriod(appId, {
                          startsAt: range.from,
                          endsAt: range.to,
                          timeZone: policy?.timeZone ?? "Asia/Ho_Chi_Minh",
                          ruleVersion: policy?.version ?? "",
                        }),
                      "Đã tạo kỳ công; cần đối soát trước khi xác nhận.",
                    );
                  }}
                >
                  <p>
                    Phiên bản quy tắc: {policy?.version ?? "Chưa có cấu hình"}
                  </p>
                  <button disabled={busy || !policy}>Tạo kỳ công</button>
                </form>
                <label>
                  Kỳ công
                  <select
                    value={selectedPeriod}
                    onChange={(event) => {
                      setSelectedPeriod(event.target.value);
                      setReview(null);
                    }}
                  >
                    <option value="">Chọn kỳ công</option>
                    {periods.map((period) => (
                      <option key={period.id} value={period.id}>
                        {period.startsAt} — {period.endsAt}
                      </option>
                    ))}
                  </select>
                </label>
                {selectedPeriod &&
                  (periods.find((period) => period.id === selectedPeriod)
                    ?.latestRevision ?? 0) > 0 && (
                    <p>
                      Đã xác nhận. Dữ liệu đến muộn cần lập phiên đối soát mới
                      có lý do.
                    </p>
                  )}
                <button
                  disabled={!selectedPeriod || busy}
                  onClick={() => void reviewSelected()}
                >
                  Đối soát
                </button>
                {review && (
                  <div>
                    <p>
                      {review.lines.length} dòng nguồn,{" "}
                      {review.exceptions.length} ngoại lệ.
                    </p>
                    <ul>
                      {review.exceptions.map((issue, index) => (
                        <li
                          key={`${issue.code}-${issue.assignmentId ?? index}`}
                        >
                          {issue.code} · {issue.employee.employeeId}
                        </li>
                      ))}
                    </ul>
                    {(periods.find((period) => period.id === selectedPeriod)
                      ?.latestRevision ?? 0) > 0 ? (
                      <>
                        <label>
                          Lý do đối soát kỳ đã chốt
                          <input
                            required
                            minLength={10}
                            value={reconciliationReason}
                            onChange={(event) =>
                              setReconciliationReason(event.target.value)
                            }
                          />
                        </label>
                        <button
                          disabled={
                            review.exceptions.length > 0 ||
                            busy ||
                            reconciliationReason.trim().length < 10
                          }
                          onClick={() =>
                            void mutate(
                              () =>
                                reconcileAttendancePeriod(
                                  appId,
                                  selectedPeriod,
                                  {
                                    expectedRevision:
                                      periods.find(
                                        (period) =>
                                          period.id === selectedPeriod,
                                      )?.latestRevision ?? 0,
                                    reason: reconciliationReason,
                                  },
                                ),
                              "Đã tạo phiên đối soát mới; bản chốt cũ vẫn được giữ.",
                            )
                          }
                        >
                          Lập phiên đối soát
                        </button>
                      </>
                    ) : (
                      <button
                        disabled={
                          review.exceptions.length > 0 ||
                          busy ||
                          !selectedPeriod
                        }
                        onClick={() =>
                          void mutate(
                            () =>
                              confirmAttendancePeriod(appId, selectedPeriod),
                            "Đã xác nhận bảng công. Chưa phải đã tính lương.",
                          )
                        }
                      >
                        Xác nhận bảng công
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </section>
        )}
      </div>
    </section>
  );
}
