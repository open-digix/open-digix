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

import { beforeEach, describe, expect, it, vi } from "vitest";

const { apiCall } = vi.hoisted(() => ({ apiCall: vi.fn() }));
vi.mock("@/lib/api/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/server")>()),
  apiCall,
}));

import { ApiError } from "@/lib/api/server";
import {
  applySchedule,
  cancelShift,
  editShift,
  getDailyShift,
  listSchedule,
  previewSchedule,
  previewShiftEdit,
} from "./actions";
import {
  FIXTURE_APP_ID,
  FIXTURE_EMPLOYEES,
  FIXTURE_TEMPLATES,
  fixtureShift,
} from "./fixtures";

const input = {
  templateId: FIXTURE_TEMPLATES[0].id,
  employeeRefs: [FIXTURE_EMPLOYEES[0].employeeRef],
  fromDate: "2026-12-05",
  toDate: "2026-12-07",
  weekdays: [6, 7, 1],
  excludedDates: ["2026-12-06"],
};
const BASE = `/v1/apps/${FIXTURE_APP_ID}/attendance`;

describe("actions lịch ca — khớp API C0", () => {
  beforeEach(() => {
    apiCall.mockReset();
  });

  it("gửi employees và thứ theo quy ước API (Chủ nhật = 0), đổi kết quả xem trước", async () => {
    apiCall.mockResolvedValue({
      previewToken: "b".repeat(64),
      selectedDates: 2,
      excludedDates: ["2026-12-06"],
      count: 1,
      canApply: false,
      candidates: [
        {
          employeeRef: { tenantId: "t", ...FIXTURE_EMPLOYEES[0].employeeRef },
          localStartDate: "2026-12-05",
          startsAt: "a",
          endsAt: "b",
          status: "ready",
          reason: null,
          sourceVersion: 1,
        },
        {
          employeeRef: { tenantId: "t", ...FIXTURE_EMPLOYEES[0].employeeRef },
          localStartDate: "2026-12-07",
          startsAt: "c",
          endsAt: "d",
          status: "closed_period",
          reason: "closed_period",
          sourceVersion: 1,
        },
      ],
    });
    const result = await previewSchedule(FIXTURE_APP_ID, input);
    expect(apiCall).toHaveBeenCalledWith(`${BASE}/schedules/preview`, {
      method: "POST",
      body: {
        templateId: input.templateId,
        employees: [FIXTURE_EMPLOYEES[0].employeeRef],
        fromDate: "2026-12-05",
        toDate: "2026-12-07",
        weekdays: [0, 1, 6],
        excludedDates: ["2026-12-06"],
      },
    });
    expect(result).toMatchObject({
      ok: true,
      data: {
        canApply: false,
        summary: {
          selectedDates: 2,
          excludedDates: 1,
          toCreate: 1,
          closedPeriod: 1,
          conflicts: 0,
        },
        items: [
          { outcome: "create" },
          { outcome: "conflict", status: "closed_period" },
        ],
      },
    });
  });

  it("apply gửi lại lựa chọn + previewToken + Idempotency-Key", async () => {
    apiCall.mockResolvedValue({
      batchId: "x",
      count: 2,
      assignments: [],
      replayed: false,
    });
    const result = await applySchedule(
      FIXTURE_APP_ID,
      input,
      "b".repeat(64),
      "key-12345678",
    );
    expect(apiCall).toHaveBeenCalledWith(`${BASE}/schedules`, {
      method: "POST",
      body: expect.objectContaining({
        previewToken: "b".repeat(64),
        weekdays: [0, 1, 6],
      }),
      headers: { "Idempotency-Key": "key-12345678" },
    });
    expect(result).toEqual({
      ok: true,
      data: { batchId: "x", created: 2, replayed: false },
    });
  });

  it("409 SCHEDULE_STALE báo phải xem trước lại", async () => {
    apiCall.mockRejectedValue(
      new ApiError(409, "SCHEDULE_STALE", "Preview is stale; preview again."),
    );
    const result = await applySchedule(
      FIXTURE_APP_ID,
      input,
      "b".repeat(64),
      "key-12345678",
    );
    expect(result).toMatchObject({
      ok: false,
      status: 409,
      code: "SCHEDULE_STALE",
    });
    if (!result.ok) expect(result.message).toMatch(/Xem trước lại/);
  });

  it("đọc hết các trang lịch theo cursor và gắn tên mẫu ca", async () => {
    const shifts = [1, 2, 3].map((n) =>
      fixtureShift(n, FIXTURE_EMPLOYEES[0], `2026-12-0${n}`),
    );
    apiCall.mockImplementation(async (path: string) => {
      if (path.includes("/employees?")) return { items: [], nextCursor: null };
      if (path.endsWith("/templates")) return FIXTURE_TEMPLATES;
      if (path.includes("cursor=c2"))
        return { items: shifts.slice(2), nextCursor: null };
      return { items: shifts.slice(0, 2), nextCursor: "c2" };
    });
    const result = await listSchedule(
      FIXTURE_APP_ID,
      "2026-12-01",
      "2026-12-31",
    );
    expect(result.ok && result.data.items).toHaveLength(3);
    expect(result.ok && result.data.items[0].templateName).toBe(
      FIXTURE_TEMPLATES[0].name,
    );
    expect(result.ok && result.data.nextCursor).toBeNull();
    const schedulePaths = apiCall.mock.calls
      .map(([path]) => String(path))
      .filter((path) => path.includes("/schedule?"));
    expect(schedulePaths).toHaveLength(2);
    expect(schedulePaths[0]).toContain("limit=100");
  });

  it("không xem được danh sách nhân viên (403) vẫn hiện lịch", async () => {
    apiCall.mockImplementation(async (path: string) => {
      if (path.includes("/employees?"))
        throw new ApiError(403, "FORBIDDEN", "Forbidden");
      if (path.endsWith("/templates")) return [];
      return {
        items: [fixtureShift(1, FIXTURE_EMPLOYEES[0], "2026-12-01")],
        nextCursor: null,
      };
    });
    const result = await listSchedule(
      FIXTURE_APP_ID,
      "2026-12-01",
      "2026-12-31",
    );
    expect(result).toMatchObject({ ok: true, data: { employees: [] } });
  });

  it("tải dấu ngày nghỉ/lễ theo nhóm và chuyển thành dayMarks cho lưới", async () => {
    apiCall.mockImplementation(async (path: string) => {
      if (path.includes("/calendar?")) {
        return {
          dayMarks: [
            { date: "2026-12-05", kind: "holiday", calendarVersionId: "cal-1" },
            { date: "2026-12-06", kind: "rest", calendarVersionId: "cal-1" },
          ],
        };
      }
      if (path.includes("/employees?")) return { items: [], nextCursor: null };
      if (path.endsWith("/templates")) return [];
      return { items: [], nextCursor: null };
    });
    const result = await listSchedule(
      FIXTURE_APP_ID,
      "2026-12-01",
      "2026-12-31",
      "dept-1",
    );
    expect(result).toMatchObject({
      ok: true,
      data: {
        dayMarks: [
          { date: "2026-12-05", kind: "holiday" },
          { date: "2026-12-06", kind: "off" },
        ],
      },
    });
    expect(
      apiCall.mock.calls.some(([path]) =>
        String(path).includes("teamId=dept-1"),
      ),
    ).toBe(true);
  });

  it("chi tiết đổi lịch sử API sang dòng Tạo/Hủy", async () => {
    const shift = fixtureShift(1, FIXTURE_EMPLOYEES[0], "2026-12-01");
    apiCall.mockResolvedValue({
      ...shift,
      history: [
        {
          from: null,
          to: shift,
          reason: null,
          actorMembershipId: "m",
          changedAt: "2026-12-01T00:00:00.000Z",
        },
        {
          from: shift,
          to: { ...shift, status: "cancelled" },
          reason: "Nghỉ MẪU THỬ",
          actorMembershipId: "m",
          changedAt: "2026-12-02T00:00:00.000Z",
        },
      ],
    });
    const result = await getDailyShift(FIXTURE_APP_ID, shift.id);
    expect(result).toMatchObject({
      ok: true,
      data: {
        shift: { id: shift.id },
        history: [
          { action: "created" },
          { action: "cancelled", reason: "Nghỉ MẪU THỬ" },
        ],
      },
    });
  });

  it("hủy ca có chứng cứ trả thông báo dùng đơn điều chỉnh", async () => {
    apiCall.mockRejectedValue(
      new ApiError(409, "SCHEDULE_EVIDENCE_LOCKED", "locked"),
    );
    const result = await cancelShift(
      FIXTURE_APP_ID,
      fixtureShift(1, FIXTURE_EMPLOYEES[0], "2026-12-01").id,
      1,
      "Lý do MẪU THỬ dài",
    );
    expect(result).toMatchObject({
      ok: false,
      code: "SCHEDULE_EVIDENCE_LOCKED",
    });
    if (!result.ok) expect(result.message).toMatch(/đơn điều chỉnh/);
  });

  it("đổi giờ xem trước rồi gửi đúng token/version/lý do", async () => {
    const shiftId = fixtureShift(1, FIXTURE_EMPLOYEES[0], "2026-12-01").id;
    const selected = { startsAt: "21:00", endsAt: "05:00", expectedVersion: 2 };
    apiCall.mockResolvedValueOnce({
      previewToken: "a".repeat(64),
      from: { startsAt: "old", endsAt: "old" },
      to: { startsAt: "new", endsAt: "new" },
      canApply: true,
    });
    const preview = await previewShiftEdit(FIXTURE_APP_ID, shiftId, selected);
    expect(preview.ok).toBe(true);
    expect(apiCall).toHaveBeenCalledWith(
      `${BASE}/schedule/${shiftId}/edit/preview`,
      {
        method: "POST",
        body: selected,
      },
    );
    apiCall.mockResolvedValueOnce({ id: shiftId, lockVersion: 3 });
    const result = await editShift(FIXTURE_APP_ID, shiftId, {
      ...selected,
      previewToken: "a".repeat(64),
      reason: "Theo yêu cầu",
    });
    expect(result).toMatchObject({ ok: true, data: { lockVersion: 3 } });
    expect(apiCall).toHaveBeenLastCalledWith(
      `${BASE}/schedule/${shiftId}/edit`,
      {
        method: "POST",
        body: {
          ...selected,
          previewToken: "a".repeat(64),
          reason: "Theo yêu cầu",
        },
      },
    );
  });
});
