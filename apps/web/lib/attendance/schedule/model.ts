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

import type {
  DailyShift,
  ScheduleDayMark,
  ScheduleEmployee,
  ScheduleEmployeeRef,
  SchedulePreviewInput,
} from "./types";

/* Lịch ca hiển thị theo giờ Việt Nam (không có giờ mùa hè). */
const VN_OFFSET_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;

export type ScheduleView = "thang" | "tuan" | "ngay" | "danh-sach";
export const SCHEDULE_VIEWS: readonly ScheduleView[] = [
  "thang",
  "tuan",
  "ngay",
  "danh-sach",
];
export const SCHEDULE_VIEW_LABELS: Record<ScheduleView, string> = {
  thang: "Tháng",
  tuan: "Tuần",
  ngay: "Ngày",
  "danh-sach": "Danh sách",
};

export const WEEKDAY_LABELS = [
  "T2",
  "T3",
  "T4",
  "T5",
  "T6",
  "T7",
  "CN",
] as const;

export function employeeKey(ref: ScheduleEmployeeRef): string {
  return `${ref.sourceAppId}:${ref.employeeId}`;
}

/** Ngày địa phương (YYYY-MM-DD) của một thời điểm theo giờ Việt Nam. */
export function localDateOf(instant: string | Date): string {
  const ms = new Date(instant).getTime() + VN_OFFSET_MS;
  return new Date(ms).toISOString().slice(0, 10);
}

/** Giờ địa phương HH:mm theo giờ Việt Nam. */
export function localTimeOf(instant: string | Date): string {
  const ms = new Date(instant).getTime() + VN_OFFSET_MS;
  return new Date(ms).toISOString().slice(11, 16);
}

export function addDays(day: string, amount: number): string {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + amount * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** 1 = thứ Hai … 7 = Chủ nhật */
export function isoWeekday(day: string): number {
  const value = new Date(`${day}T00:00:00.000Z`).getUTCDay();
  return value === 0 ? 7 : value;
}

export function daysBetween(fromDate: string, toDate: string): string[] {
  const days: string[] = [];
  for (let day = fromDate; day <= toDate; day = addDays(day, 1)) days.push(day);
  return days;
}

/**
 * Lưới lịch tháng: các tuần T2–CN phủ trọn tháng (ngày đầu/cuối có thể thuộc
 * tháng trước/sau để đủ 7 cột).
 */
export function monthCalendarWeeks(month: string): string[][] {
  const { fromDate, toDate } = monthRangeOf(month);
  const start = addDays(fromDate, 1 - isoWeekday(fromDate));
  const end = addDays(toDate, 7 - isoWeekday(toDate));
  const days = daysBetween(start, end);
  const weeks: string[][] = [];
  for (let index = 0; index < days.length; index += 7) {
    weeks.push(days.slice(index, index + 7));
  }
  return weeks;
}

export function monthRangeOf(month: string): {
  fromDate: string;
  toDate: string;
} {
  const [year, value] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, value - 1, 1));
  const last = new Date(Date.UTC(year, value, 0));
  return {
    fromDate: first.toISOString().slice(0, 10),
    toDate: last.toISOString().slice(0, 10),
  };
}

export function weekRangeOf(day: string): { fromDate: string; toDate: string } {
  const fromDate = addDays(day, 1 - isoWeekday(day));
  return { fromDate, toDate: addDays(fromDate, 6) };
}

/** Khoảng ngày cần tải cho một view: chỉ phần đang nhìn thấy. */
export function visibleRange(
  view: ScheduleView,
  month: string,
  day: string,
): { fromDate: string; toDate: string } {
  if (view === "tuan") return weekRangeOf(day);
  if (view === "ngay") return { fromDate: day, toDate: day };
  return monthRangeOf(month);
}

/** Ca qua nửa đêm: giờ kết thúc rơi sang ngày sau ngày bắt đầu. */
export function isOvernight(
  shift: Pick<DailyShift, "localStartDate" | "endsAt">,
): boolean {
  return localDateOf(shift.endsAt) > shift.localStartDate;
}

export function shiftTimeLabel(
  shift: Pick<DailyShift, "localStartDate" | "startsAt" | "endsAt">,
): string {
  return `${localTimeOf(shift.startsAt)}–${localTimeOf(shift.endsAt)}${
    isOvernight(shift) ? " (+1 ngày)" : ""
  }`;
}

export function shiftStatusLabel(shift: DailyShift): string {
  if (shift.status === "cancelled") return "Đã hủy";
  if (shift.flags?.periodLocked) return "Kỳ đã chốt";
  if (shift.flags?.conflict) return "Xung đột";
  if (shift.flags?.sourceInactive) return "Nhân viên hết hiệu lực";
  return "Đã phân";
}

export interface GridCell {
  date: string;
  shifts: DailyShift[];
  mark: ScheduleDayMark | null;
}

export interface GridRow {
  employee: ScheduleEmployee;
  cells: GridCell[];
}

/**
 * Lưới hàng = nhân viên, cột = ngày. Ca thuộc ô theo localStartDate,
 * ca qua đêm không bị tách thành hai ô.
 */
export function buildGrid(
  employees: ScheduleEmployee[],
  shifts: DailyShift[],
  days: string[],
  dayMarks: ScheduleDayMark[] = [],
): GridRow[] {
  const marks = new Map(dayMarks.map((mark) => [mark.date, mark]));
  const byCell = new Map<string, DailyShift[]>();
  for (const shift of shifts) {
    const key = `${employeeKey(shift.employeeRef)}|${shift.localStartDate}`;
    const list = byCell.get(key) ?? [];
    list.push(shift);
    byCell.set(key, list);
  }
  const known = new Map(
    employees.map((employee) => [employeeKey(employee.employeeRef), employee]),
  );
  // Ca của nhân viên không có trong danh sách (vd. đã nghỉ) vẫn phải hiện.
  for (const shift of shifts) {
    const key = employeeKey(shift.employeeRef);
    if (!known.has(key)) {
      known.set(key, {
        employeeRef: shift.employeeRef,
        employeeCode: "—",
        fullName: "Nhân viên không còn trong danh sách",
      });
    }
  }
  return [...known.values()]
    .sort((a, b) => a.fullName.localeCompare(b.fullName, "vi"))
    .map((employee) => ({
      employee,
      cells: days.map((day) => ({
        date: day,
        shifts: (
          byCell.get(`${employeeKey(employee.employeeRef)}|${day}`) ?? []
        ).sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
        mark: marks.get(day) ?? null,
      })),
    }));
}

export interface ListFilter {
  q?: string;
  status?: "all" | "conflict" | "cancelled" | "active";
  page?: number;
  pageSize?: number;
}

export function filterShiftList(
  shifts: DailyShift[],
  employees: ScheduleEmployee[],
  filter: ListFilter,
): {
  rows: { shift: DailyShift; employee: ScheduleEmployee | null }[];
  total: number;
  pages: number;
} {
  const byKey = new Map(
    employees.map((item) => [employeeKey(item.employeeRef), item]),
  );
  const q = (filter.q ?? "").trim().toLocaleLowerCase("vi");
  const status = filter.status ?? "all";
  const pageSize = filter.pageSize ?? 50;
  const all = shifts
    .map((shift) => ({
      shift,
      employee: byKey.get(employeeKey(shift.employeeRef)) ?? null,
    }))
    .filter(({ shift, employee }) => {
      if (status === "conflict" && !shift.flags?.conflict) return false;
      if (status === "cancelled" && shift.status !== "cancelled") return false;
      if (status === "active" && shift.status === "cancelled") return false;
      if (!q) return true;
      return [employee?.fullName, employee?.employeeCode, shift.localStartDate]
        .filter(Boolean)
        .some((value) => String(value).toLocaleLowerCase("vi").includes(q));
    })
    .sort(
      (a, b) =>
        a.shift.localStartDate.localeCompare(b.shift.localStartDate) ||
        (a.employee?.fullName ?? "").localeCompare(
          b.employee?.fullName ?? "",
          "vi",
        ) ||
        a.shift.startsAt.localeCompare(b.shift.startsAt),
    );
  const pages = Math.max(1, Math.ceil(all.length / pageSize));
  const page = Math.min(Math.max(1, filter.page ?? 1), pages);
  return {
    rows: all.slice((page - 1) * pageSize, page * pageSize),
    total: all.length,
    pages,
  };
}

/** Dấu vân tay đầu vào phân lịch: đổi bất kỳ trường nào thì preview hết hiệu lực. */
export function previewFingerprint(input: SchedulePreviewInput): string {
  return JSON.stringify({
    t: input.templateId,
    e: input.employeeRefs.map(employeeKey).sort(),
    f: input.fromDate,
    to: input.toDate,
    w: [...input.weekdays].sort(),
    x: [...input.excludedDates].sort(),
    team: input.teamId ?? null,
    holidays: [...(input.holidayOverrides ?? [])].sort((a, b) =>
      a.date.localeCompare(b.date),
    ),
  });
}

export interface ScheduleUrlState {
  view: ScheduleView;
  month: string;
  date: string;
  q: string;
  status: NonNullable<ListFilter["status"]>;
  page: number;
}

export function parseScheduleUrl(
  params: URLSearchParams,
  today: string,
): ScheduleUrlState {
  const view =
    SCHEDULE_VIEWS.find((item) => item === params.get("view")) ?? "thang";
  const month = /^\d{4}-\d{2}$/.test(params.get("thang") ?? "")
    ? (params.get("thang") as string)
    : today.slice(0, 7);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get("ngay") ?? "")
    ? (params.get("ngay") as string)
    : today;
  const statusValue = params.get("trang-thai");
  const status =
    (["all", "conflict", "cancelled", "active"] as const).find(
      (item) => item === statusValue,
    ) ?? "all";
  const page = Math.max(
    1,
    Number.parseInt(params.get("trang") ?? "1", 10) || 1,
  );
  return { view, month, date, q: params.get("q") ?? "", status, page };
}

export function serializeScheduleUrl(state: ScheduleUrlState): string {
  const params = new URLSearchParams();
  if (state.view !== "thang") params.set("view", state.view);
  params.set("thang", state.month);
  if (state.view === "tuan" || state.view === "ngay")
    params.set("ngay", state.date);
  if (state.q) params.set("q", state.q);
  if (state.status !== "all") params.set("trang-thai", state.status);
  if (state.page > 1) params.set("trang", String(state.page));
  return params.toString();
}

/** Vị trí thanh giờ trong ngày (0–100%), ca qua đêm kéo tới cuối ngày. */
export function dayBar(shift: DailyShift): { left: number; width: number } {
  const [sh, sm] = localTimeOf(shift.startsAt).split(":").map(Number);
  const startMin = sh * 60 + sm;
  const [eh, em] = localTimeOf(shift.endsAt).split(":").map(Number);
  const endMin = isOvernight(shift) ? 24 * 60 : eh * 60 + em;
  const left = (startMin / (24 * 60)) * 100;
  return { left, width: Math.max(2, ((endMin - startMin) / (24 * 60)) * 100) };
}
