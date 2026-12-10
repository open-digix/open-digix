/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/server";
import {
  assignAttendanceShift,
  confirmAttendancePeriod,
  createAttendanceShift,
} from "./actions";

const mocks = vi.hoisted(() => ({
  apiCall: vi.fn(),
}));

vi.mock("@/lib/api/server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api/server")>("@/lib/api/server");
  return {
    ...actual,
    apiCall: mocks.apiCall,
  };
});

const APP_ID = "11111111-1111-4111-8111-111111111111";
const PERIOD_ID = "22222222-2222-4222-8222-222222222222";

describe("attendance actions contextual 422/409 errors", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("maps specific 422 validation messages instead of generic error text", async () => {
    mocks.apiCall.mockRejectedValueOnce(
      new ApiError(422, "INVALID_ATTENDANCE_INPUT", "Shift must end after startsAt."),
    );
    const res1 = await createAttendanceShift(APP_ID, {
      name: "Ca sáng",
      timeZone: "Asia/Ho_Chi_Minh",
      startsAt: "2026-12-09T12:00:00+07:00",
      endsAt: "2026-12-09T08:00:00+07:00",
    });
    expect(res1.ok).toBe(false);
    if (!res1.ok) {
      expect(res1.message).toBe("Thời gian kết thúc phải sau thời gian bắt đầu.");
    }

    mocks.apiCall.mockRejectedValueOnce(
      new ApiError(422, "ATTENDANCE_EVENT_TOO_OLD", "Clock events must be current."),
    );
    const res2 = await createAttendanceShift(APP_ID, {
      name: "Ca sáng",
      timeZone: "Asia/Ho_Chi_Minh",
      startsAt: "2026-12-09T08:00:00+07:00",
      endsAt: "2026-12-09T12:00:00+07:00",
    });
    expect(res2.ok).toBe(false);
    if (!res2.ok) {
      expect(res2.message).toContain("quá hạn ghi nhận trực tiếp");
    }

    mocks.apiCall.mockRejectedValueOnce(
      new ApiError(
        422,
        "INVALID_ATTENDANCE_INPUT",
        "Employee already has an overlapping assignment.",
      ),
    );
    const res3 = await assignAttendanceShift(APP_ID, PERIOD_ID, {
      sourceAppId: APP_ID,
      employeeId: PERIOD_ID,
    });
    expect(res3.ok).toBe(false);
    if (!res3.ok) {
      expect(res3.message).toBe(
        "Nhân viên này đã được phân ca trùng thời gian với ca đang chọn.",
      );
    }
  });

  it("maps specific 409 period cutoff error instead of generic conflict text", async () => {
    mocks.apiCall.mockRejectedValueOnce(
      new ApiError(409, "PERIOD_CUTOFF_PENDING", "The attendance cutoff has not passed."),
    );
    const res = await confirmAttendancePeriod(APP_ID, PERIOD_ID);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.message).toContain("Chưa qua hạn bổ sung công");
    }
  });
});
