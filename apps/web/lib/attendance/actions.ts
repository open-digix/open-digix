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
  Event,
  Period,
  Request,
  Review,
  Shift,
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
              ? "Dữ liệu đã thay đổi; vui lòng tải lại trước khi thao tác."
              : error.status === 422
                ? "Dữ liệu chưa hợp lệ hoặc còn ngoại lệ cần xử lý."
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
): Promise<ActionResult<{ id: string; employeeCode: string; fullName: string }[]>> {
  return run(async () => {
    const employees: { id: string; employeeCode: string; fullName: string }[] = [];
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
        throw new ApiError(422, "EMPLOYEE_LIST_TOO_LARGE", "Danh sách nhân viên quá lớn.");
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
  }>
> {
  return run(async () => {
    const path = base(appId);
    const query = new URLSearchParams({ from, to }).toString();
    // Each resource has its own app permission. A 403 for one resource must
    // not hide another resource the caller can read (notably periods.read).
    // Other failures still fail closed so stale personnel data is cleared.
    async function readable<T>(url: string): Promise<{ allowed: boolean; data: T[] }> {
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
    const [shifts, assignments, events, requests, periods] = await Promise.all([
      readable<Shift>(`${path}/shifts`),
      view === "shifts" ? skipped : readable<Assignment>(`${path}/assignments?${query}`),
      view === "shifts" ? skipped : readable<Event>(`${path}/events?${query}`),
      view === "shifts" ? skipped : readable<Request>(`${path}/requests?${query}`),
      view === "shifts" ? skipped : readable<Period>(`${path}/periods`),
    ]);
    if (view !== "shifts" &&
        ![shifts, assignments, events, requests, periods].some((item) => item.allowed)) {
      throw new ApiError(403, "APP_PERMISSION_DENIED", "Không có quyền đọc Chấm công.");
    }
    return {
      shifts: shifts.data, assignments: assignments.data, events: events.data,
      requests: requests.data, periods: periods.data,
      readable: {
        shifts: shifts.allowed, assignments: assignments.allowed,
        events: events.allowed, requests: requests.allowed, periods: periods.allowed,
      },
    };
  });
}

export async function listAttendanceApprovalInbox(
  appId: string,
): Promise<ActionResult<Request[]>> {
  return run(() => apiCall<Request[]>(`${base(appId)}/requests/inbox`));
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
      message: "Nhân viên không hoạt động hoặc chưa có hiệu lực tại thời điểm bắt đầu ca. Vui lòng kiểm tra trạng thái, ngày hiệu lực hồ sơ và thời gian ca.",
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
