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

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AttendanceWorkspace from "./AttendanceWorkspace";
import { listAttendance } from "@/lib/attendance/actions";

vi.mock("@/lib/attendance/actions", () => ({
  listAttendanceEmployees: vi.fn().mockResolvedValue({ ok: true, data: [] }),
  listAttendance: vi.fn(),
  listAttendanceEventPage: vi.fn(),
  listAttendanceRequestPage: vi.fn(),
  getAttendanceRequestDetail: vi.fn(),
  getAttendanceEventDetail: vi.fn(),
  getAttendanceTimesheetPage: vi.fn(),
  getAttendanceTimesheetMatrix: vi.fn(),
  createAttendanceAdjustment: vi.fn(),
  listAttendanceApprovalInbox: vi.fn().mockResolvedValue({ ok: true, data: [] }),
  createAttendanceShift: vi.fn(),
  assignAttendanceShift: vi.fn(),
  recordAttendance: vi.fn(),
  createAttendanceRequest: vi.fn(),
  decideAttendanceRequest: vi.fn(),
  createAttendancePeriod: vi.fn(),
  reviewAttendancePeriod: vi.fn(),
  confirmAttendancePeriod: vi.fn(),
  reconcileAttendancePeriod: vi.fn(),
}));
vi.mock("@/lib/attendance/scheduling-actions", () => ({
  listShiftTemplates: vi.fn().mockResolvedValue({ ok: true, data: [] }),
  createShiftTemplate: vi.fn(),
  scheduleShiftTemplate: vi.fn(),
}));

const list = vi.mocked(listAttendance);
const readable = {
  shifts: true, assignments: true, events: true, requests: true, periods: true,
};

describe("AttendanceWorkspace — khung quy tắc chấm công", () => {
  it("khung quy tắc chấm công viết dễ hiểu, không còn múi giờ và nhãn kỹ thuật", async () => {
    list.mockResolvedValue({
      ok: true, data: { readable, shifts: [], assignments: [], events: [], requests: [], periods: [] },
    });
    render(
      <AttendanceWorkspace
        appId="app-a"
        policy={{
          version: "vn-office-v1",
          timeZone: "Asia/Ho_Chi_Minh",
          period: "calendar_month",
          cutoffWorkingDays: 3,
          cutoffHour: 17,
          lateGraceMinutes: 5,
          officeShift: { startsAt: "08:00", endsAt: "17:00", breakStartsAt: "12:00", breakEndsAt: "13:00" },
          approvalRequiredFor: ["leave", "overtime", "correction"],
          selfApprovalAllowed: false,
        } as never}
      />,
    );
    const panel = await screen.findByRole("region", { name: "Quy tắc chấm công" });
    expect(panel).toHaveTextContent("Kỳ công");
    expect(panel).toHaveTextContent("Tính theo từng tháng.");
    expect(panel).toHaveTextContent("08:00–17:00, nghỉ trưa 12:00–13:00");
    expect(panel).toHaveTextContent("không quá 5 phút được ghi là trong mức cho phép");
    expect(panel).toHaveTextContent("ngày làm việc thứ 3 sau khi hết tháng");
    expect(panel).toHaveTextContent("phải được người khác duyệt");
    expect(panel).not.toHaveTextContent(/GMT|múi giờ|Ân hạn/);
  });

});
