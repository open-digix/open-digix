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
import { createShiftTemplate } from "./scheduling-actions";

const APP = "11111111-1111-4111-8111-111111111111";
const NIGHT = {
  name: "Ca đêm MẪU THỬ",
  timeZone: "Asia/Ho_Chi_Minh" as const,
  startsAt: "18:00",
  endsAt: "06:00",
  breakStartsAt: "00:00",
  breakEndsAt: "01:00",
};

describe("scheduling-actions — báo đúng lỗi API", () => {
  beforeEach(() => {
    apiCall.mockReset();
  });

  it("giờ nghỉ của ca qua đêm báo rõ lý do thay cho câu chung", async () => {
    apiCall.mockRejectedValue(
      new ApiError(422, "INVALID_SHIFT_SCHEDULE", "Break must be inside a same-day shift with a start and end time."),
    );
    const result = await createShiftTemplate(APP, NIGHT);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/Ca qua đêm thì để trống giờ nghỉ/);
  });

  it("lỗi theo mã: hồ sơ chưa đang làm việc", async () => {
    apiCall.mockRejectedValue(new ApiError(422, "EMPLOYEE_NOT_ACTIVE", "Employee is not active."));
    const result = await createShiftTemplate(APP, NIGHT);
    if (!result.ok) expect(result.message).toMatch(/chưa ở trạng thái đang làm việc/);
  });

  it("lỗi 422 chưa biết vẫn hiện câu lỗi gốc", async () => {
    apiCall.mockRejectedValue(new ApiError(422, "X", "Something new."));
    const result = await createShiftTemplate(APP, NIGHT);
    if (!result.ok) expect(result.message).toBe("Dữ liệu chưa hợp lệ: Something new.");
  });

  it("lỗi máy chủ hiện mã và câu lỗi gốc thay cho câu chung", async () => {
    apiCall.mockRejectedValue(new ApiError(500, "HTTP_500", "Internal server error"));
    const result = await createShiftTemplate(APP, NIGHT);
    if (!result.ok) expect(result.message).toBe("Không thể lưu lịch ca — lỗi máy chủ 500: Internal server error.");
  });
});
