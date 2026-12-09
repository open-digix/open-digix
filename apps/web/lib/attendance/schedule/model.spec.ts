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

import { describe, expect, it } from "vitest";
import {
  buildGrid,
  daysBetween,
  filterShiftList,
  isOvernight,
  localDateOf,
  monthRangeOf,
  parseScheduleUrl,
  previewFingerprint,
  serializeScheduleUrl,
  shiftTimeLabel,
  visibleRange,
  weekRangeOf,
  monthCalendarWeeks,
} from "./model";
import { attendanceScheduleUiEnabled } from "./availability";
import { FIXTURE_EMPLOYEES, FIXTURE_SHIFTS, fixtureEmployee, fixtureShift } from "./fixtures";

describe("lịch ca — ngày và ca qua đêm", () => {
  it("tính ngày theo giờ Việt Nam", () => {
    expect(localDateOf("2026-12-01T17:30:00.000Z")).toBe("2026-12-02");
    expect(localDateOf("2026-12-01T16:59:00.000Z")).toBe("2026-12-01");
  });

  it("ca 22:00–06:00 thuộc ngày bắt đầu và ghi +1 ngày", () => {
    const night = fixtureShift(90, FIXTURE_EMPLOYEES[0], "2026-12-31", "22:00", "06:00");
    expect(night.localStartDate).toBe("2026-12-31");
    expect(isOvernight(night)).toBe(true);
    expect(shiftTimeLabel(night)).toBe("22:00–06:00 (+1 ngày)");
  });

  it("khoảng tháng đủ 31 ngày, tuần bắt đầu thứ Hai", () => {
    const month = monthRangeOf("2026-12");
    expect(month).toEqual({ fromDate: "2026-12-01", toDate: "2026-12-31" });
    expect(daysBetween(month.fromDate, month.toDate)).toHaveLength(31);
    expect(monthRangeOf("2028-02").toDate).toBe("2028-02-29");
    expect(weekRangeOf("2026-12-09")).toEqual({ fromDate: "2026-12-07", toDate: "2026-12-13" });
    expect(visibleRange("ngay", "2026-12", "2026-12-09")).toEqual({
      fromDate: "2026-12-09",
      toDate: "2026-12-09",
    });
  });
});

describe("lịch ca — lưới", () => {
  it("ca qua đêm cuối tháng nằm đúng một ô, không tách hai ngày", () => {
    const days = daysBetween("2026-12-01", "2026-12-31");
    const rows = buildGrid(FIXTURE_EMPLOYEES, FIXTURE_SHIFTS, days);
    const third = rows.find((row) => row.employee.employeeCode === "NV-MT-003")!;
    const withShift = third.cells.filter((cell) => cell.shifts.length > 0).map((cell) => cell.date);
    expect(withShift).toEqual(["2026-12-04", "2026-12-31"]);
  });

  it("vẫn hiện ca của nhân viên không còn trong danh sách", () => {
    const ghost = fixtureShift(91, fixtureEmployee(99), "2026-12-05");
    const rows = buildGrid(FIXTURE_EMPLOYEES, [ghost], ["2026-12-05"]);
    expect(rows.map((row) => row.employee.fullName)).toContain(
      "Nhân viên không còn trong danh sách",
    );
  });

  it("dựng được lưới 120 nhân viên × 31 ngày", () => {
    const people = Array.from({ length: 120 }, (_, index) => fixtureEmployee(index + 1));
    const rows = buildGrid(people, [], daysBetween("2026-12-01", "2026-12-31"));
    expect(rows).toHaveLength(120);
    expect(rows[0].cells).toHaveLength(31);
  });
});

describe("lịch ca — danh sách", () => {
  it("lọc theo trạng thái, tìm theo tên/mã và phân trang", () => {
    expect(filterShiftList(FIXTURE_SHIFTS, FIXTURE_EMPLOYEES, { status: "active" }).total).toBe(5);
    expect(filterShiftList(FIXTURE_SHIFTS, FIXTURE_EMPLOYEES, { status: "cancelled" }).total).toBe(1);
    expect(filterShiftList(FIXTURE_SHIFTS, FIXTURE_EMPLOYEES, { q: "nv-mt-002" }).total).toBe(2);
    const paged = filterShiftList(FIXTURE_SHIFTS, FIXTURE_EMPLOYEES, { pageSize: 4, page: 2 });
    expect(paged.pages).toBe(2);
    expect(paged.rows).toHaveLength(2);
  });
});

describe("lịch ca — xem trước và URL", () => {
  const base = {
    templateId: "t",
    employeeRefs: [FIXTURE_EMPLOYEES[0].employeeRef, FIXTURE_EMPLOYEES[1].employeeRef],
    fromDate: "2026-12-01",
    toDate: "2026-12-31",
    weekdays: [1, 2, 3],
    excludedDates: ["2026-12-25"],
  };

  it("vân tay không phụ thuộc thứ tự chọn nhưng đổi khi đầu vào đổi", () => {
    expect(previewFingerprint(base)).toBe(
      previewFingerprint({ ...base, employeeRefs: [...base.employeeRefs].reverse(), weekdays: [3, 1, 2] }),
    );
    expect(previewFingerprint(base)).not.toBe(previewFingerprint({ ...base, excludedDates: [] }));
    expect(previewFingerprint(base)).not.toBe(previewFingerprint({ ...base, toDate: "2026-12-30" }));
  });

  it("đọc/ghi trạng thái URL dùng chung cho mọi kiểu xem", () => {
    const state = parseScheduleUrl(
      new URLSearchParams("view=danh-sach&thang=2026-11&q=An&trang-thai=conflict&trang=3"),
      "2026-12-09",
    );
    expect(state).toEqual({
      view: "danh-sach",
      month: "2026-11",
      date: "2026-12-09",
      q: "An",
      status: "conflict",
      page: 3,
    });
    expect(parseScheduleUrl(new URLSearchParams(serializeScheduleUrl(state)), "2026-12-09")).toEqual(state);
    expect(parseScheduleUrl(new URLSearchParams("view=sai"), "2026-12-09").view).toBe("thang");
  });
});

describe("lịch ca — cờ bật", () => {
  it("chỉ bật khi Chấm công bật và có cờ lịch ca", () => {
    const on = { APP_ENV: "development", ATTENDANCE_ENABLED: "true" };
    expect(attendanceScheduleUiEnabled(on)).toBe(false);
    expect(attendanceScheduleUiEnabled({ ...on, ATTENDANCE_SCHEDULE_UI_ENABLED: "true" })).toBe(true);
    expect(
      attendanceScheduleUiEnabled({ APP_ENV: "development", ATTENDANCE_SCHEDULE_UI_ENABLED: "true" }),
    ).toBe(false);
  });
});

describe("lịch tháng dạng ô", () => {
  it("phủ trọn tháng theo tuần T2–CN, kể cả tháng 2 năm nhuận", () => {
    const december = monthCalendarWeeks("2026-12");
    expect(december).toHaveLength(5);
    expect(december[0][0]).toBe("2026-11-30");
    expect(december.at(-1)?.at(-1)).toBe("2027-01-03");
    expect(december.every((week) => week.length === 7)).toBe(true);
    const leap = monthCalendarWeeks("2028-02");
    expect(leap.flat()).toContain("2028-02-29");
    expect(leap[0][0]).toBe("2028-01-31");
  });
});
