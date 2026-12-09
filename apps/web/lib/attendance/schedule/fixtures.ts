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

/* Dữ liệu MẪU THỬ đúng contract C0, dùng cho test và demo khi API chưa sẵn. */

import type {
  DailyShift,
  DailyShiftDetail,
  ScheduleEmployee,
  SchedulePreview,
  ShiftTemplate,
} from "./types";

export const FIXTURE_APP_ID = "11111111-1111-4111-8111-111111111111";
const SOURCE = "22222222-2222-4222-8222-222222222222";

function uuid(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

export function fixtureEmployee(n: number): ScheduleEmployee {
  return {
    employeeRef: { sourceAppId: SOURCE, employeeId: uuid(1000 + n) },
    employeeCode: `NV-MT-${String(n).padStart(3, "0")}`,
    fullName: `Nhân viên MẪU THỬ ${String(n).padStart(3, "0")}`,
  };
}

export const FIXTURE_EMPLOYEES: ScheduleEmployee[] = [1, 2, 3].map(fixtureEmployee);

export const FIXTURE_TEMPLATES: ShiftTemplate[] = [
  {
    id: uuid(1),
    name: "Ca hành chính MẪU THỬ",
    startsAt: "08:00",
    endsAt: "17:00",
    timeZone: "Asia/Ho_Chi_Minh",
    breakStartsAt: null,
    breakEndsAt: null,
  },
  {
    id: uuid(2),
    name: "Ca đêm MẪU THỬ",
    startsAt: "22:00",
    endsAt: "06:00",
    timeZone: "Asia/Ho_Chi_Minh",
    breakStartsAt: null,
    breakEndsAt: null,
  },
];

/** Ca theo ngày: giờ HH:mm theo giờ Việt Nam; endDayOffset = 1 cho ca qua đêm. */
export function fixtureShift(
  n: number,
  employee: ScheduleEmployee,
  day: string,
  start = "08:00",
  end = "17:00",
  extra: Partial<DailyShift> = {},
): DailyShift {
  const overnight = end <= start;
  const startsAt = new Date(`${day}T${start}:00.000+07:00`).toISOString();
  const endDay = overnight
    ? new Date(Date.parse(`${day}T00:00:00.000Z`) + 86_400_000).toISOString().slice(0, 10)
    : day;
  const endsAt = new Date(`${endDay}T${end}:00.000+07:00`).toISOString();
  return {
    id: uuid(5000 + n),
    employeeRef: employee.employeeRef,
    localStartDate: day,
    startsAt,
    endsAt,
    timeZone: "Asia/Ho_Chi_Minh",
    templateId: overnight ? FIXTURE_TEMPLATES[1].id : FIXTURE_TEMPLATES[0].id,
    templateVersion: null,
    templateFingerprint: "a".repeat(64),
    batchId: uuid(9001),
    breakSnapshot: overnight ? null : { startsAt: "12:00", endsAt: "13:00" },
    status: "active",
    lockVersion: 1,
    ruleVersion: null,
    ...extra,
  };
}

export const FIXTURE_SHIFTS: DailyShift[] = [
  fixtureShift(1, FIXTURE_EMPLOYEES[0], "2026-12-01"),
  fixtureShift(2, FIXTURE_EMPLOYEES[0], "2026-12-02"),
  fixtureShift(3, FIXTURE_EMPLOYEES[1], "2026-12-01", "22:00", "06:00"),
  fixtureShift(4, FIXTURE_EMPLOYEES[1], "2026-12-03"),
  fixtureShift(5, FIXTURE_EMPLOYEES[2], "2026-12-31", "22:00", "06:00"),
  fixtureShift(6, FIXTURE_EMPLOYEES[2], "2026-12-04", "08:00", "17:00", {
    status: "cancelled",
  }),
];

export function fixtureDetail(shift: DailyShift): DailyShiftDetail {
  return {
    shift,
    employee:
      FIXTURE_EMPLOYEES.find(
        (item) => item.employeeRef.employeeId === shift.employeeRef.employeeId,
      ) ?? null,
    history: [
      { at: "2026-11-28T03:00:00.000Z", action: "created", reason: null },
    ],
  };
}

export const FIXTURE_PREVIEW: SchedulePreview = {
  previewToken: "a".repeat(64),
  canApply: true,
  summary: {
    selectedDates: 2,
    excludedDates: 1,
    toCreate: 2,
    existing: 0,
    conflicts: 0,
    closedPeriod: 0,
    invalidEmployees: 0,
  },
  items: [
    {
      employeeRef: FIXTURE_EMPLOYEES[0].employeeRef,
      localStartDate: "2026-12-07",
      startsAt: "2026-12-07T01:00:00.000Z",
      endsAt: "2026-12-07T10:00:00.000Z",
      outcome: "create",
      status: "ready",
    },
    {
      employeeRef: FIXTURE_EMPLOYEES[0].employeeRef,
      localStartDate: "2026-12-08",
      startsAt: "2026-12-08T01:00:00.000Z",
      endsAt: "2026-12-08T10:00:00.000Z",
      outcome: "create",
      status: "ready",
    },
  ],
};

/** Có một ngày đã có ca: server trả canApply=false, UI không cho xác nhận. */
export const FIXTURE_PREVIEW_BLOCKED: SchedulePreview = {
  ...FIXTURE_PREVIEW,
  canApply: false,
  summary: { ...FIXTURE_PREVIEW.summary, toCreate: 1, existing: 1 },
  items: [
    FIXTURE_PREVIEW.items[0],
    { ...FIXTURE_PREVIEW.items[1], outcome: "exists", status: "existing" },
  ],
};
