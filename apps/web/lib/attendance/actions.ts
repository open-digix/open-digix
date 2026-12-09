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

"use server";

import { apiCall, ApiError } from "@/lib/api/server";
import type {
  ActionResult,
  AttendancePolicy,
  AttendanceReadable,
  Assignment,
  EmployeeRef,
  Event,
  EventDetail,
  Period,
  Request,
  RequestDetail,
  Review,
  Shift,
  TimesheetMatrix,
  TimesheetPage,
} from "./types";
import type { AttendanceView } from "@/lib/app-runtime/attendance-pages";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function id(value: string): string {
  if (!UUID.test(value)) {
    throw new ApiError(422, "INVALID_ATTENDANCE_ID", "ID không hợp lệ.");
  }
  return value;
}

const ATTENDANCE_ERROR_MESSAGES: Record<string, string> = {
  ATTENDANCE_EVENT_TOO_OLD:
    "Thời gian chấm công đã quá hạn ghi nhận trực tiếp; vui lòng gửi đơn cập nhật công.",
  ATTENDANCE_SOURCE_LIMIT:
    "Kỳ công có quá nhiều dữ liệu để xác nhận an toàn; vui lòng tách nhỏ dữ liệu nguồn.",
  ASSIGNMENT_CROSSES_PERIOD:
    "Ca làm việc vắt qua ranh giới kỳ công; vui lòng chọn kỳ bao trọn toàn bộ ca.",
  EMPLOYEE_NOT_FOUND: "Không tìm thấy hồ sơ nhân viên trong ứng dụng.",
  EMPLOYEE_NOT_ACTIVE: "Hồ sơ nhân viên chưa ở trạng thái đang làm việc.",
  EMPLOYEE_SOURCE_CHANGED:
    "Nguồn dữ liệu nhân viên đã thay đổi; vui lòng tải lại trước khi thao tác.",
  PERIOD_CUTOFF_PENDING:
    "Chưa qua hạn bổ sung công của kỳ nên chưa thể xác nhận kỳ công.",
  PERIOD_ALREADY_CONFIRMED:
    "Kỳ công đã được xác nhận; các thay đổi phát sinh sau đó cần đối soát có lý do.",
  NO_ATTENDANCE_CHANGE:
    "Không có thay đổi dữ liệu chấm công nào so với bản xác nhận trước.",
};

function attendance422Message(error: ApiError): string {
  if (error.code && ATTENDANCE_ERROR_MESSAGES[error.code]) {
    return ATTENDANCE_ERROR_MESSAGES[error.code];
  }
  const raw = (error.message || "").trim();
  if (raw === "Invalid shift name.") return "Tên ca làm việc không hợp lệ.";
  if (raw === "A separate approver must be assigned.") {
    return "Phải chọn người duyệt khác với người tạo đơn.";
  }
  if (raw === "Reason is required.") return "Vui lòng nhập lý do.";
  if (raw === "A rejection reason is required.") {
    return "Vui lòng nhập lý do từ chối.";
  }
  if (raw === "A reviewed rule version is required.") {
    return "Thiếu thông tin phiên bản quy tắc chấm công.";
  }
  if (
    raw === "A reconciliation reason of at least 10 characters is required."
  ) {
    return "Lý do đối soát cần tối thiểu 10 ký tự.";
  }
  if (raw === "Vietnam policy requires a calendar month in Asia/Ho_Chi_Minh.") {
    return "Kỳ công phải là trọn 1 tháng dương lịch theo múi giờ GMT +7.";
  }
  if (raw === "Confirmed attendance snapshot failed integrity checks.") {
    return "Bản xác nhận kỳ công không vượt qua kiểm tra toàn vẹn dữ liệu.";
  }
  if (raw === "kind must be in or out.") {
    return "Loại chấm công phải là Vào ca hoặc Ra ca.";
  }
  if (raw === "Employee already has an overlapping assignment.") {
    return "Nhân viên này đã được phân ca trùng thời gian với ca đang chọn.";
  }
  if (raw === "No assignments exist in this period.") {
    return "Kỳ công chưa có phân ca nào nên chưa thể xác nhận.";
  }
  if (raw === "Unresolved attendance exceptions prevent confirmation.") {
    return "Còn ngoại lệ chấm công chưa xử lý nên chưa thể xác nhận kỳ công.";
  }
  if (raw === "Invalid IANA time zone.") {
    return "Múi giờ không hợp lệ.";
  }
  if (raw === "Unknown request type.") {
    return "Loại đơn chấm công không hợp lệ.";
  }
  if (/after|startsAt|endsAt/i.test(raw)) {
    return "Thời gian kết thúc phải sau thời gian bắt đầu.";
  }
  if (/timestamp/i.test(raw)) {
    return "Định dạng ngày giờ không hợp lệ.";
  }
  if (/required/i.test(raw)) {
    return "Vui lòng điền đầy đủ thông tin bắt buộc.";
  }
  return "Dữ liệu gửi lên chưa hợp lệ; vui lòng kiểm tra lại các trường đã nhập.";
}

function resultError(error: unknown): ActionResult<never> {
  if (error instanceof ApiError) {
    const message =
      error.status === 401
        ? "Vui lòng đăng nhập lại."
        : error.status === 403
          ? "Bạn không có quyền xem hoặc thực hiện thao tác này."
          : error.status === 404
            ? "Không tìm thấy dữ liệu được phép xem."
            : error.status === 409
              ? (ATTENDANCE_ERROR_MESSAGES[error.code] ??
                "Dữ liệu đã thay đổi; vui lòng tải lại trước khi thao tác.")
              : error.status === 422
                ? attendance422Message(error)
                : "Nguồn dữ liệu hiện chưa sẵn sàng.";
    return { ok: false, status: error.status, code: error.code, message };
  }
  return {
    ok: false,
    status: 503,
    code: "ATTENDANCE_UNAVAILABLE",
    message: "Không thể tải dữ liệu Chấm công.",
  };
}

async function run<T>(task: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await task() };
  } catch (error) {
    return resultError(error);
  }
}

function base(appId: string): string {
  return `/v1/apps/${id(appId)}/attendance`;
}

export async function getSelfAttendanceEmployee(
  appId: string,
): Promise<{ sourceAppId: string; employeeId: string } | null> {
  try {
    const ref = await apiCall<{
      tenantId: string;
      sourceAppId: string;
      employeeId: string;
    } | null>(`${base(appId)}/me/employee`);
    if (!ref || !UUID.test(ref.sourceAppId) || !UUID.test(ref.employeeId)) {
      return null;
    }
    return { sourceAppId: ref.sourceAppId, employeeId: ref.employeeId };
  } catch {
    // No identity/share is a normal fail-closed state for this optional UI.
    return null;
  }
}

export async function listAttendanceEmployees(
  appId: string,
): Promise<
  ActionResult<{ id: string; employeeCode: string; fullName: string }[]>
> {
  return run(async () => {
    const employees: { id: string; employeeCode: string; fullName: string }[] =
      [];
    let cursor: string | null = null;
    do {
      const query = new URLSearchParams({ limit: "100", status: "active" });
      if (cursor) query.set("cursor", cursor);
      const page: {
        items: { id: string; employeeCode: string; fullName: string }[];
        nextCursor: string | null;
      } = await apiCall(`/v1/apps/${id(appId)}/employees?${query}`);
      employees.push(
        ...page.items.map(({ id: employeeId, employeeCode, fullName }) => ({
          id: employeeId,
          employeeCode,
          fullName,
        })),
      );
      cursor = page.nextCursor;
      if (cursor && employees.length >= 2000) {
        throw new ApiError(
          422,
          "EMPLOYEE_LIST_TOO_LARGE",
          "Danh sách nhân viên quá lớn.",
        );
      }
    } while (cursor);
    return employees;
  });
}

export async function listAttendance(
  appId: string,
  from: string,
  to: string,
  view?: AttendanceView,
): Promise<
  ActionResult<{
    shifts: Shift[];
    assignments: Assignment[];
    events: Event[];
    requests: Request[];
    periods: Period[];
    readable: AttendanceReadable;
    eventNextCursor?: string | null;
    eventScope?: "all" | "me" | null;
    requestNextCursor?: string | null;
  }>
> {
  return run(async () => {
    const path = base(appId);
    const query = new URLSearchParams({ from, to }).toString();
    // Each resource has its own app permission. A 403 for one resource must
    // not hide another resource the caller can read (notably periods.read).
    // Other failures still fail closed so stale personnel data is cleared.
    async function readable<T>(
      url: string,
    ): Promise<{ allowed: boolean; data: T[] }> {
      try {
        return { allowed: true, data: await apiCall<T[]>(url) };
      } catch (error) {
        if (error instanceof ApiError && error.status === 403) {
          return { allowed: false, data: [] };
        }
        throw error;
      }
    }
    const skipped = { allowed: false, data: [] };
    const eventOnly = view === "events";
    const requestOnly = view === "requests";
    async function eventPage(scope: "all" | "me") {
      const endpoint = scope === "me" ? "events/me/page" : "events/page";
      return apiCall<{ items: Event[]; nextCursor: string | null }>(
        `${path}/${endpoint}?${new URLSearchParams({ from, to, limit: "50" })}`,
      );
    }
    async function readableEvents() {
      if (view === "shifts" || requestOnly) return { ...skipped, nextCursor: null, scope: null };
      if (view !== "events") {
        return { ...(await readable<Event>(`${path}/events?${query}`)), nextCursor: null, scope: null };
      }
      try {
        const page = await eventPage("all");
        return { allowed: true, data: page.items, nextCursor: page.nextCursor, scope: "all" as const };
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 403) throw error;
      }
      try {
        const page = await eventPage("me");
        return { allowed: true, data: page.items, nextCursor: page.nextCursor, scope: "me" as const };
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 403) throw error;
        return { ...skipped, nextCursor: null, scope: null };
      }
    }
    async function readableRequests() {
      if (view === "shifts" || eventOnly) return { ...skipped, nextCursor: null };
      if (!requestOnly) {
        return { ...(await readable<Request>(`${path}/requests?${query}`)), nextCursor: null };
      }
      try {
        const page = await apiCall<{ items: Request[]; nextCursor: string | null }>(
          `${path}/requests/page?${new URLSearchParams({ from, to, limit: "50" })}`,
        );
        return { allowed: true, data: page.items, nextCursor: page.nextCursor };
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 403) throw error;
        return { ...skipped, nextCursor: null };
      }
    }
    const [shifts, assignments, events, requests, periods] = await Promise.all([
      eventOnly || requestOnly ? skipped : readable<Shift>(`${path}/shifts`),
      view === "shifts" || eventOnly || requestOnly ? skipped : readable<Assignment>(`${path}/assignments?${query}`),
      readableEvents(),
      readableRequests(),
      view === "shifts" || eventOnly || requestOnly ? skipped : readable<Period>(`${path}/periods`),
    ]);
    if (
      view !== "shifts" &&
      ![shifts, assignments, events, requests, periods].some(
        (item) => item.allowed,
      )
    ) {
      throw new ApiError(
        403,
        "APP_PERMISSION_DENIED",
        "Không có quyền đọc Chấm công.",
      );
    }
    return {
      shifts: shifts.data, assignments: assignments.data, events: events.data,
      requests: requests.data, periods: periods.data,
      eventNextCursor: events.nextCursor,
      eventScope: events.scope,
      requestNextCursor: requests.nextCursor,
      readable: {
        shifts: shifts.allowed,
        assignments: assignments.allowed,
        events: events.allowed,
        requests: requests.allowed,
        periods: periods.allowed,
      },
    };
  });
}

export async function listAttendanceRequestPage(
  appId: string,
  from: string,
  to: string,
  cursor?: string | null,
  status?: Request["status"],
  type?: Request["type"],
): Promise<ActionResult<{ items: Request[]; nextCursor: string | null }>> {
  const query = new URLSearchParams({ from, to, limit: "50" });
  if (cursor) query.set("cursor", cursor);
  if (status) query.set("status", status);
  if (type) query.set("type", type);
  return run(() => apiCall<{ items: Request[]; nextCursor: string | null }>(
    `${base(appId)}/requests/page?${query}`,
  ));
}

export async function listAttendanceEventPage(
  appId: string,
  from: string,
  to: string,
  scope: "all" | "me",
  cursor?: string | null,
  source?: Event["source"],
  employee?: EmployeeRef,
): Promise<ActionResult<{ items: Event[]; nextCursor: string | null }>> {
  const query = new URLSearchParams({ from, to, limit: "50" });
  if (cursor) query.set("cursor", cursor);
  if (source) query.set("source", source);
  if (employee && scope === "all") {
    query.set("sourceAppId", employee.sourceAppId);
    query.set("employeeId", employee.employeeId);
  }
  return run(() => apiCall<{ items: Event[]; nextCursor: string | null }>(
    `${base(appId)}/events/${scope === "me" ? "me/" : ""}page?${query}`,
  ));
}

export async function getAttendanceEventDetail(
  appId: string,
  eventId: string,
  scope: "all" | "me",
): Promise<ActionResult<EventDetail>> {
  return run(() => apiCall<EventDetail>(
    `${base(appId)}/events/${scope === "me" ? "me/" : ""}${id(eventId)}`,
  ));
}

export async function listAttendanceApprovalInbox(
  appId: string,
): Promise<ActionResult<Request[]>> {
  return run(() => apiCall<Request[]>(`${base(appId)}/requests/inbox`));
}

export async function getAttendanceRequestDetail(
  appId: string,
  requestId: string,
): Promise<ActionResult<RequestDetail>> {
  return run(() => apiCall<RequestDetail>(`${base(appId)}/requests/${id(requestId)}`));
}

export async function createAttendanceAdjustment(
  appId: string,
  requestId: string,
  input: {
    expectedVersion: number;
    assignmentId: string;
    kind: "in" | "out";
    eventAt: string;
    evidence: string;
    reason: string;
  },
): Promise<ActionResult<{ id: string }>> {
  return run(() => apiCall<{ id: string }>(
    `${base(appId)}/requests/${id(requestId)}/adjustments`,
    { method: "POST", body: input },
  ));
}

export async function listAttendancePeriods(
  appId: string,
): Promise<ActionResult<Period[]>> {
  return run(() => apiCall<Period[]>(`${base(appId)}/periods`));
}

export async function getAttendancePolicy(
  appId: string,
): Promise<ActionResult<AttendancePolicy>> {
  return run(() => apiCall<AttendancePolicy>(`${base(appId)}/policy`));
}

export async function createAttendanceShift(
  appId: string,
  input: { name: string; timeZone: string; startsAt: string; endsAt: string },
): Promise<ActionResult<Shift>> {
  return run(() =>
    apiCall<Shift>(`${base(appId)}/shifts`, { method: "POST", body: input }),
  );
}

export async function assignAttendanceShift(
  appId: string,
  shiftId: string,
  employee: { sourceAppId: string; employeeId: string },
): Promise<ActionResult<Assignment>> {
  const result = await run(() =>
    apiCall<Assignment>(`${base(appId)}/shifts/${id(shiftId)}/assignments`, {
      method: "POST",
      body: employee,
    }),
  );
  if (!result.ok && result.code === "EMPLOYEE_NOT_ACTIVE") {
    return {
      ...result,
      message:
        "Nhân viên không hoạt động hoặc chưa có hiệu lực tại thời điểm bắt đầu ca. Vui lòng kiểm tra trạng thái, ngày hiệu lực hồ sơ và thời gian ca.",
    };
  }
  return result;
}

export async function recordAttendance(
  appId: string,
  input: {
    employee: { sourceAppId: string; employeeId: string };
    kind: "in" | "out";
    eventAt: string;
    idempotencyKey: string;
  },
): Promise<ActionResult<Event>> {
  const { idempotencyKey, ...body } = input;
  return run(() =>
    apiCall<Event>(`${base(appId)}/events`, {
      method: "POST",
      body,
      headers: { "Idempotency-Key": idempotencyKey },
    }),
  );
}

export async function createAttendanceRequest(
  appId: string,
  input: {
    employee: { sourceAppId: string; employeeId: string };
    type: "correction" | "leave" | "overtime";
    startsAt: string;
    endsAt: string;
    reason: string;
  },
): Promise<ActionResult<Request>> {
  return run(() =>
    apiCall<Request>(`${base(appId)}/requests`, {
      method: "POST",
      body: input,
    }),
  );
}

export async function decideAttendanceRequest(
  appId: string,
  requestId: string,
  action: "submit" | "approve" | "reject",
  expectedVersion: number,
  reason?: string,
): Promise<ActionResult<Request>> {
  return run(() =>
    apiCall<Request>(
      `${base(appId)}/requests/${id(requestId)}/actions/${action}`,
      {
        method: "POST",
        body: { expectedVersion, ...(reason ? { reason } : {}) },
      },
    ),
  );
}

export async function createAttendancePeriod(
  appId: string,
  input: {
    startsAt: string;
    endsAt: string;
    timeZone: string;
    ruleVersion: string;
    lateGraceMinutes?: number;
  },
): Promise<ActionResult<Period>> {
  return run(() =>
    apiCall<Period>(`${base(appId)}/periods`, { method: "POST", body: input }),
  );
}

export async function reviewAttendancePeriod(
  appId: string,
  periodId: string,
): Promise<ActionResult<Review>> {
  return run(() =>
    apiCall<Review>(`${base(appId)}/periods/${id(periodId)}/review`),
  );
}

export async function decideAttendanceEvent(
  appId: string,
  periodId: string,
  eventId: string,
  action: "exclude" | "restore",
  reason: string,
): Promise<ActionResult<{ eventId: string; action: string }>> {
  return run(() =>
    apiCall<{ eventId: string; action: string }>(
      `${base(appId)}/periods/${id(periodId)}/events/${id(eventId)}/${action}`,
      { method: "POST", body: { reason } },
    ),
  );
}

export async function getAttendanceTimesheetPage(
  appId: string,
  periodId: string,
  offset = 0,
): Promise<ActionResult<TimesheetPage>> {
  return run(() =>
    apiCall<TimesheetPage>(
      `${base(appId)}/periods/${id(periodId)}/timesheet?limit=25&offset=${offset}`,
    ),
  );
}

export async function getAttendanceTimesheetMatrix(
  appId: string,
  periodId: string,
  offset = 0,
): Promise<ActionResult<TimesheetMatrix>> {
  return run(() =>
    apiCall<TimesheetMatrix>(
      `${base(appId)}/periods/${id(periodId)}/timesheet/matrix?limit=20&offset=${offset}`,
    ),
  );
}

export async function confirmAttendancePeriod(
  appId: string,
  periodId: string,
): Promise<ActionResult<{ revision: number; checksum: string }>> {
  return run(() =>
    apiCall<{ revision: number; checksum: string }>(
      `${base(appId)}/periods/${id(periodId)}/actions/confirm`,
      { method: "POST" },
    ),
  );
}

export async function reconcileAttendancePeriod(
  appId: string,
  periodId: string,
  input: { expectedRevision: number; reason: string },
): Promise<ActionResult<{ revision: number; checksum: string }>> {
  return run(() =>
    apiCall<{ revision: number; checksum: string }>(
      `${base(appId)}/periods/${id(periodId)}/actions/reconcile`,
      { method: "POST", body: input },
    ),
  );
}
