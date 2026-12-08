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
import { render, screen } from "@testing-library/react";
import HrOverview from "./page";

const mocks = vi.hoisted(() => ({
  runtime: vi.fn(),
  inbox: vi.fn(),
  attendancePeriods: vi.fn(),
  payrollAccess: vi.fn(),
  periods: vi.fn(),
  detail: vi.fn(),
}));

vi.mock("@/lib/app-config/client", () => ({ getRuntimeDetailed: mocks.runtime }));
vi.mock("@/lib/attendance/availability", () => ({ attendanceUiEnabled: () => true }));
vi.mock("@/lib/attendance/actions", () => ({
  listAttendanceApprovalInbox: mocks.inbox,
  listAttendancePeriods: mocks.attendancePeriods,
}));
vi.mock("@/lib/payroll/actions", () => ({
  getPayrollAccessAction: mocks.payrollAccess,
  listPeriodsAction: mocks.periods,
  getPeriodDetailAction: mocks.detail,
}));

const APP_ID = "11111111-1111-4111-8111-111111111111";
const page = (period?: string) => {
  const boundary = HrOverview({
    params: Promise.resolve({ appId: APP_ID }),
    searchParams: Promise.resolve({ period }),
  });
  const content = boundary.props.children;
  return content.type(content.props);
};

describe("HR overview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.attendancePeriods.mockResolvedValue({ ok: false, status: 403 });
  });

  it("offers only the employee's own payslips even without runtime pages", async () => {
    mocks.runtime.mockResolvedValue({ ok: false, reason: "forbidden" });
    mocks.payrollAccess.mockResolvedValue({
      ok: true, data: { membershipId: "member-a", permissions: ["hr.payroll.payslips.read"] },
    });
    mocks.inbox.mockResolvedValue({ ok: false, status: 403 });

    render(await page());

    expect(screen.getByRole("link", { name: "Phiếu của tôi" }))
      .toHaveAttribute("href", `/app/${APP_ID}/tien-luong?tab=my_payslips`);
    expect(screen.queryByText(/kỳ lương được phép xem/)).toBeNull();
    expect(mocks.periods).not.toHaveBeenCalled();
    expect(mocks.inbox).toHaveBeenCalledWith(APP_ID);
    expect(mocks.attendancePeriods).toHaveBeenCalledWith(APP_ID);
  });

  it("opens the inbox from HR for an approver with no generic runtime page", async () => {
    mocks.runtime.mockResolvedValue({ ok: false, reason: "forbidden" });
    mocks.inbox.mockResolvedValue({ ok: true, data: [] });
    mocks.payrollAccess.mockResolvedValue({ ok: false, status: 403 });
    render(await page());
    expect(screen.getByRole("link", { name: "Xử lý đơn" }))
      .toHaveAttribute("href", `/app/${APP_ID}/cham-cong/approvals`);
    expect(mocks.attendancePeriods).toHaveBeenCalledWith(APP_ID);
    expect(mocks.periods).not.toHaveBeenCalled();
  });

  it("offers a run-only reviewer a direct entry without listing payroll periods", async () => {
    mocks.runtime.mockResolvedValue({ ok: false, reason: "forbidden" });
    mocks.inbox.mockResolvedValue({ ok: false, status: 403 });
    mocks.payrollAccess.mockResolvedValue({
      ok: true, data: { membershipId: "member-a", permissions: [
        "hr.payroll.runs.read", "hr.payroll.runs.approve",
      ] },
    });
    render(await page());
    expect(screen.getByRole("link", { name: "Mở lần tính theo mã" }))
      .toHaveAttribute("href", `/app/${APP_ID}/tien-luong?tab=run_detail`);
    expect(mocks.periods).not.toHaveBeenCalled();
    expect(mocks.detail).not.toHaveBeenCalled();
  });

  it("links a period-only reader to attendance periods without other domain access", async () => {
    mocks.runtime.mockResolvedValue({ ok: false, reason: "forbidden" });
    mocks.inbox.mockResolvedValue({ ok: false, status: 403 });
    mocks.attendancePeriods.mockResolvedValue({
      ok: true, data: [{ id: "attendance-a", latestRevision: 1 }],
    });
    mocks.payrollAccess.mockResolvedValue({ ok: false, status: 403 });
    render(await page());
    expect(screen.getByRole("link", { name: "Mở kỳ công" }))
      .toHaveAttribute("href", `/app/${APP_ID}/cham-cong/periods`);
    expect(screen.getByText(/1 kỳ công đã có phiên xác nhận/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Xử lý đơn" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Tiền lương" })).toBeNull();
  });

  it("links an authorized reviewer to the selected period's submitted run", async () => {
    mocks.runtime.mockResolvedValue({
      ok: true,
      app: {
        name: "Nhân sự A", features: [
          { id: "hr.attendance" }, { id: "hr.payroll" },
        ], pages: [],
      },
    });
    mocks.inbox.mockResolvedValue({ ok: true, data: [{ id: "request-a" }] });
    mocks.attendancePeriods.mockResolvedValue({
      ok: true, data: [{ id: "attendance-a", latestRevision: 1 }],
    });
    mocks.payrollAccess.mockResolvedValue({
      ok: true,
      data: { membershipId: "member-a", permissions: [
        "hr.payroll.periods.read", "hr.payroll.runs.read", "hr.payroll.runs.approve",
      ] },
    });
    mocks.periods.mockResolvedValue({
      ok: true, data: [{
        id: "period-a", name: "Tháng 12", status: "open",
      }],
    });
    mocks.detail.mockResolvedValue({
      ok: true, data: {
        inputBatches: [{ id: "batch-a" }],
        runs: [{ id: "run-a", runNo: 2, status: "submitted", blockedCount: 0 }],
      },
    });

    render(await page("period-a"));

    expect(screen.getByText(/1 đơn đang chờ bạn duyệt/)).toBeTruthy();
    expect(screen.getByText(/1 kỳ công đã có phiên xác nhận/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Rà soát lần tính đang chờ duyệt" }))
      .toHaveAttribute("href", `/app/${APP_ID}/tien-luong?tab=run_detail&period=period-a&run=run-a`);
    expect(mocks.detail).toHaveBeenCalledWith(APP_ID, "period-a");
  });
});
