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
  DailyShift,
  DailyShiftDetail,
  ScheduleApplyResult,
  ScheduleCandidateStatus,
  ScheduleEmployee,
  ScheduleListResult,
  SchedulePreview,
  SchedulePreviewInput,
  SchedulePreviewOutcome,
  ScheduleResult,
  ScheduleTeamsResult,
  ShiftHistoryEntry,
  ShiftTemplate,
} from "./types";

/*
 * API lịch ca theo ngày (C0) – docs/product/design/attendance-daily-api-contract.md.
 * File này là chỗ duy nhất biết hình dạng payload API; component chỉ dùng ./types.
 */

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PAGE_LIMIT = 100;
const MAX_ITEMS = 5000;
const MAX_EMPLOYEES = 2000;

function id(value: string): string {
  if (!UUID.test(value)) {
    throw new ApiError(422, "INVALID_SCHEDULE_ID", "ID không hợp lệ.");
  }
  return value;
}

function date(value: string): string {
  if (!DATE.test(value)) {
    throw new ApiError(422, "INVALID_SCHEDULE_DATE", "Ngày không hợp lệ.");
  }
  return value;
}

const CODE_MESSAGE: Record<string, string> = {
  SCHEDULE_STALE:
    "Bản xem trước đã cũ (lịch hoặc hồ sơ vừa thay đổi). Hãy bấm Xem trước lại.",
  SCHEDULE_KEY_CONFLICT:
    "Yêu cầu phân lịch bị trùng khóa. Hãy bấm Xem trước lại.",
  SCHEDULE_CONFLICT:
    "Lịch còn ca bị chặn (trùng ca, đã có ca hoặc kỳ đã chốt). Hãy xem trước lại.",
  SCHEDULE_VERSION_CONFLICT:
    "Ca vừa được người khác thay đổi. Đã tải lại, hãy kiểm tra rồi thử lại.",
  SCHEDULE_EVIDENCE_LOCKED:
    "Ca đã có lượt chấm công, đơn hoặc thuộc kỳ đã chốt nên không hủy được. Hãy dùng đơn điều chỉnh.",
  SCHEDULE_SHARED_SHIFT:
    "Đây là ca cũ dùng chung cho nhiều người, không hủy riêng một ngày được.",
  EMPLOYEE_UNAVAILABLE:
    "Nhân viên không còn hiệu lực hoặc bạn không được xem hồ sơ này.",
};

/** Thông báo theo mã lỗi; 409 luôn yêu cầu xem trước/tải lại, không coi là đã lưu. */
function resultError(error: unknown): ScheduleResult<never> {
  if (error instanceof ApiError) {
    const message =
      CODE_MESSAGE[error.code] ??
      (error.status === 401
        ? "Vui lòng đăng nhập lại."
        : error.status === 403
          ? "Bạn không có quyền xem hoặc thao tác lịch ca này."
          : error.status === 404
            ? "Không tìm thấy lịch ca, mẫu ca hoặc phiên bản ứng dụng đã xuất bản."
            : error.status === 409
              ? "Dữ liệu lịch ca đã thay đổi. Hãy xem trước hoặc tải lại rồi thử lại."
              : error.status === 422
                ? "Dữ liệu lịch ca chưa hợp lệ (tối đa 100 nhân viên, 62 ngày; kiểm tra ngày và thứ)."
                : "Dịch vụ lịch ca hiện chưa sẵn sàng.");
    return { ok: false, status: error.status, code: error.code, message };
  }
  return {
    ok: false,
    status: 503,
    code: "SCHEDULE_UNAVAILABLE",
    message: "Không thể tải lịch ca.",
  };
}

async function run<T>(task: () => Promise<T>): Promise<ScheduleResult<T>> {
  try {
    return { ok: true, data: await task() };
  } catch (error) {
    return resultError(error);
  }
}

function base(appId: string): string {
  return `/v1/apps/${id(appId)}/attendance`;
}

/** UI dùng 1=T2…7=CN; API dùng 0=CN…6=T7. */
function apiWeekdays(weekdays: number[]): number[] {
  return [...new Set(weekdays.map((day) => day % 7))].sort((a, b) => a - b);
}

function selection(input: SchedulePreviewInput) {
  return {
    templateId: id(input.templateId),
    employees: input.employeeRefs.map((ref) => ({
      sourceAppId: id(ref.sourceAppId),
      employeeId: id(ref.employeeId),
    })),
    fromDate: date(input.fromDate),
    toDate: date(input.toDate),
    weekdays: apiWeekdays(input.weekdays),
    excludedDates: input.excludedDates.map(date),
    ...(input.teamId ? { teamId: input.teamId } : {}),
    ...(input.holidayOverrides
      ? {
          holidayOverrides: input.holidayOverrides.map((row) => ({
            date: date(row.date),
            reason: row.reason,
          })),
        }
      : {}),
  };
}

interface ApiPreview {
  previewToken: string;
  selectedDates: number;
  excludedDates: string[];
  count: number;
  canApply: boolean;
  candidates: {
    employeeRef: { sourceAppId: string; employeeId: string };
    localStartDate: string;
    startsAt: string;
    endsAt: string;
    status: ScheduleCandidateStatus;
    dayMark?: "holiday" | "rest" | null;
    calendarVersionId?: string | null;
  }[];
}

const OUTCOME: Record<ScheduleCandidateStatus, SchedulePreviewOutcome> = {
  ready: "create",
  existing: "exists",
  overlap: "conflict",
  closed_period: "conflict",
  unavailable: "invalid",
  holiday: "conflict",
};

function toPreview(api: ApiPreview): SchedulePreview {
  const items = api.candidates.map((row) => ({
    employeeRef: {
      sourceAppId: row.employeeRef.sourceAppId,
      employeeId: row.employeeRef.employeeId,
    },
    localStartDate: row.localStartDate,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    status: row.status,
    dayMark: row.dayMark,
    calendarVersionId: row.calendarVersionId,
    outcome: OUTCOME[row.status] ?? "invalid",
  }));
  const count = (status: ScheduleCandidateStatus) =>
    items.filter((item) => item.status === status).length;
  const invalidEmployees = new Set(
    items
      .filter((item) => item.status === "unavailable")
      .map(
        (item) =>
          `${item.employeeRef.sourceAppId}:${item.employeeRef.employeeId}`,
      ),
  ).size;
  return {
    previewToken: api.previewToken,
    canApply: api.canApply,
    summary: {
      selectedDates: api.selectedDates,
      excludedDates: api.excludedDates.length,
      toCreate: api.count,
      existing: count("existing"),
      conflicts: count("overlap") + count("holiday"),
      closedPeriod: count("closed_period"),
      invalidEmployees,
    },
    items,
  };
}

export async function listShiftTemplates(
  appId: string,
): Promise<ScheduleResult<ShiftTemplate[]>> {
  return run(() => apiCall<ShiftTemplate[]>(`${base(appId)}/templates`));
}

export async function listScheduleTeams(
  appId: string,
): Promise<ScheduleResult<ScheduleTeamsResult>> {
  return run(async () => {
    const result = await apiCall<ScheduleTeamsResult>(
      `${base(appId)}/schedule/teams`,
    );
    return result;
  });
}

/** Preview chỉ đọc: server tính trùng/kỳ chốt/hiệu lực; token không giữ chỗ. */
export async function previewSchedule(
  appId: string,
  input: SchedulePreviewInput,
): Promise<ScheduleResult<SchedulePreview>> {
  return run(async () =>
    toPreview(
      await apiCall<ApiPreview>(`${base(appId)}/schedules/preview`, {
        method: "POST",
        body: selection(input),
      }),
    ),
  );
}

/**
 * Apply gửi lại đúng lựa chọn đã xem trước + previewToken + Idempotency-Key.
 * Retry cùng key/payload trả lại đợt cũ (replayed), không sinh đôi.
 */
export async function applySchedule(
  appId: string,
  input: SchedulePreviewInput,
  previewToken: string,
  idempotencyKey: string,
): Promise<ScheduleResult<ScheduleApplyResult>> {
  return run(async () => {
    const result = await apiCall<{
      batchId: string;
      count: number;
      replayed: boolean;
    }>(`${base(appId)}/schedules`, {
      method: "POST",
      body: { ...selection(input), previewToken },
      headers: { "Idempotency-Key": idempotencyKey },
    });
    return {
      batchId: result.batchId,
      created: result.count,
      replayed: result.replayed,
    };
  });
}

/** Đọc hết các trang theo cursor; không coi trang đầu là toàn bộ lịch. */
async function allPages(
  path: string,
  fromDate: string,
  toDate: string,
  teamId?: string,
): Promise<DailyShift[]> {
  const items: DailyShift[] = [];
  let cursor: string | null = null;
  do {
    const query = new URLSearchParams({
      fromDate: date(fromDate),
      toDate: date(toDate),
      limit: String(PAGE_LIMIT),
    });
    if (cursor) query.set("cursor", cursor);
    if (teamId) query.set("teamId", teamId);
    const page: { items: DailyShift[]; nextCursor: string | null } =
      await apiCall(`${path}?${query}`);
    items.push(...page.items);
    cursor = page.nextCursor;
    if (cursor && items.length >= MAX_ITEMS) {
      throw new ApiError(
        422,
        "SCHEDULE_TOO_LARGE",
        "Lịch quá lớn, hãy xem theo tuần.",
      );
    }
  } while (cursor);
  return items;
}

/** Danh sách nhân viên đang hoạt động của app để hiện tên; lỗi quyền thì trả rỗng. */
async function appEmployees(appId: string): Promise<ScheduleEmployee[]> {
  const employees: ScheduleEmployee[] = [];
  let cursor: string | null = null;
  try {
    do {
      const query = new URLSearchParams({ limit: "100", status: "active" });
      if (cursor) query.set("cursor", cursor);
      const page: {
        items: { id: string; employeeCode: string; fullName: string }[];
        nextCursor: string | null;
      } = await apiCall(`/v1/apps/${id(appId)}/employees?${query}`);
      employees.push(
        ...page.items.map((row) => ({
          employeeRef: { sourceAppId: appId, employeeId: row.id },
          employeeCode: row.employeeCode,
          fullName: row.fullName,
        })),
      );
      cursor = page.nextCursor;
    } while (cursor && employees.length < MAX_EMPLOYEES);
  } catch (error) {
    if (
      error instanceof ApiError &&
      (error.status === 403 || error.status === 404)
    )
      return [];
    throw error;
  }
  return employees;
}

/** Gắn tên mẫu ca để hiển thị; không đọc được mẫu thì để trống. */
async function withTemplateNames(
  appId: string,
  items: DailyShift[],
): Promise<DailyShift[]> {
  let names = new Map<string, string>();
  try {
    const templates = await apiCall<ShiftTemplate[]>(
      `${base(appId)}/templates`,
    );
    names = new Map(templates.map((template) => [template.id, template.name]));
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
  }
  return items.map((item) => ({
    ...item,
    templateName: item.templateId ? (names.get(item.templateId) ?? null) : null,
  }));
}

export async function listSchedule(
  appId: string,
  fromDate: string,
  toDate: string,
  teamId?: string,
): Promise<ScheduleResult<ScheduleListResult>> {
  return run(async () => {
    const [items, employees, marks] = await Promise.all([
      allPages(`${base(appId)}/schedule`, fromDate, toDate, teamId),
      appEmployees(appId),
      teamId
        ? apiCall<{
            dayMarks: {
              date: string;
              kind: "holiday" | "rest";
              calendarVersionId: string;
            }[];
          }>(
            `${base(appId)}/calendar?${new URLSearchParams({
              fromDate: date(fromDate),
              toDate: date(toDate),
              teamId,
            })}`,
          )
        : Promise.resolve({ dayMarks: [] }),
    ]);
    return {
      items: await withTemplateNames(appId, items),
      employees,
      dayMarks: marks.dayMarks.map((mark) => ({
        date: mark.date,
        kind: mark.kind === "rest" ? ("off" as const) : ("holiday" as const),
        label: mark.kind === "rest" ? "Ngày nghỉ" : "Ngày lễ",
        calendarVersionId: mark.calendarVersionId,
      })),
      nextCursor: null,
    };
  });
}

export async function listMySchedule(
  appId: string,
  fromDate: string,
  toDate: string,
): Promise<ScheduleResult<{ items: DailyShift[] }>> {
  return run(async () => ({
    items: await withTemplateNames(
      appId,
      await allPages(`${base(appId)}/schedule/me`, fromDate, toDate),
    ),
  }));
}

interface ApiHistory {
  from: DailyShift | null;
  to: DailyShift | null;
  reason: string | null;
  changedAt: string;
}

function toHistory(row: ApiHistory): ShiftHistoryEntry {
  const action = !row.from
    ? "created"
    : row.to?.status === "cancelled"
      ? "cancelled"
      : "changed";
  return {
    at: row.changedAt,
    action,
    reason: row.reason,
    fromStartsAt: row.from?.startsAt ?? null,
    fromEndsAt: row.from?.endsAt ?? null,
    toStartsAt: row.to?.startsAt ?? null,
    toEndsAt: row.to?.endsAt ?? null,
  };
}

export async function getDailyShift(
  appId: string,
  shiftId: string,
  self = false,
): Promise<ScheduleResult<DailyShiftDetail>> {
  return run(async () => {
    const { history, ...shift } = await apiCall<
      DailyShift & { history?: ApiHistory[] }
    >(`${base(appId)}/schedule/${self ? "me/" : ""}${id(shiftId)}`);
    return { shift, employee: null, history: (history ?? []).map(toHistory) };
  });
}

/** Hủy cần phiên bản và lý do; API kiểm phạm vi người sửa và chứng cứ. */
export async function cancelShift(
  appId: string,
  shiftId: string,
  expectedVersion: number,
  reason: string,
): Promise<ScheduleResult<DailyShift>> {
  return run(() =>
    apiCall<DailyShift>(`${base(appId)}/schedule/${id(shiftId)}/cancel`, {
      method: "POST",
      body: { expectedVersion, reason },
    }),
  );
}

export async function previewShiftEdit(
  appId: string,
  shiftId: string,
  input: { expectedVersion: number; startsAt: string; endsAt: string },
): Promise<
  ScheduleResult<{
    previewToken: string;
    from: { startsAt: string; endsAt: string };
    to: { startsAt: string; endsAt: string };
    canApply: boolean;
  }>
> {
  return run(() =>
    apiCall(`${base(appId)}/schedule/${id(shiftId)}/edit/preview`, {
      method: "POST",
      body: input,
    }),
  );
}

export async function editShift(
  appId: string,
  shiftId: string,
  input: {
    expectedVersion: number;
    startsAt: string;
    endsAt: string;
    previewToken: string;
    reason: string;
  },
): Promise<ScheduleResult<DailyShift>> {
  return run(() =>
    apiCall<DailyShift>(`${base(appId)}/schedule/${id(shiftId)}/edit`, {
      method: "POST",
      body: input,
    }),
  );
}
