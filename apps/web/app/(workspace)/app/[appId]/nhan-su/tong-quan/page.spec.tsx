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
import { HrOverviewBody } from "./HrOverviewBody";
import { HrModulesCard, HrProcessCard, HrTasksCard } from "./HrOverviewCards";

const mocks = vi.hoisted(() => ({
  runtime: vi.fn(),
  inbox: vi.fn(),
  attendancePeriods: vi.fn(),
  payrollAccess: vi.fn(),
  periods: vi.fn(),
  detail: vi.fn(),
  ruleSets: vi.fn(),
  attendanceMonth: vi.fn(),
}));

vi.mock("@/lib/app-config/client", () => ({ getRuntimeDetailed: mocks.runtime }));
vi.mock("@/lib/attendance/availability", () => ({ attendanceUiEnabled: () => true }));
vi.mock("@/lib/attendance/actions", () => ({
  listAttendanceApprovalInbox: mocks.inbox,
  listAttendancePeriods: mocks.attendancePeriods,
  listAttendance: mocks.attendanceMonth,
}));
vi.mock("@/lib/payroll/actions", () => ({
  getPayrollAccessAction: mocks.payrollAccess,
  listPeriodsAction: mocks.periods,
  getPeriodDetailAction: mocks.detail,
  listRuleSetsAction: mocks.ruleSets,
}));

const APP_ID = "11111111-1111-4111-8111-111111111111";
const page = async (period?: string) => {
  return HrOverviewBody({
    appId: APP_ID,
    requestedPeriod: period,
  });
};

describe("HR overview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.attendancePeriods.mockResolvedValue({ ok: false, status: 403 });
  });

  it("redirects /nhan-su/tong-quan to the unified /tong-quan route", async () => {
    await expect(
      HrOverview({
        params: Promise.resolve({ appId: APP_ID }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow(`NEXT_REDIRECT: /app/${APP_ID}/tong-quan`);
  });

  it("offers only the employee's own payslips even without runtime pages", async () => {
    mocks.runtime.mockResolvedValue({ ok: false, reason: "forbidden" });
    mocks.payrollAccess.mockResolvedValue({
      ok: true, data: { membershipId: "member-a", permissions: ["hr.payroll.payslips.read"] },
    });
    mocks.inbox.mockResolvedValue({ ok: false, status: 403 });

    render(await page());

    expect(screen.getByRole("link", { name: "Phiếu của tôi" }))
      .toHaveAttribute("href", `/app/${APP_ID}/tien-luong/phieu-cua-toi`);
    expect(screen.queryByText(/kỳ lương được phép xem/)).toBeNull();
    expect(mocks.periods).not.toHaveBeenCalled();
    expect(mocks.inbox).toHaveBeenCalledWith(APP_ID);
    expect(mocks.attendancePeriods).toHaveBeenCalledWith(APP_ID);
    expect(screen.queryByRole("heading", { name: "DUYỆT LƯƠNG" })).toBeNull();
  });

  it("opens the inbox from HR for an approver with no generic runtime page", async () => {
    mocks.runtime.mockResolvedValue({ ok: false, reason: "forbidden" });
    mocks.inbox.mockResolvedValue({ ok: true, data: [] });
    mocks.payrollAccess.mockResolvedValue({ ok: false, status: 403 });
    render(await page());
    expect(screen.getByRole("link", { name: "Xem hộp việc" }))
      .toHaveAttribute("href", `/app/${APP_ID}/cham-cong/approvals`);
    expect(screen.getByText("Không có đơn chờ duyệt")).toBeTruthy();
    expect(screen.getByText("0 đơn chấm công")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Duyệt đơn" })).toBeNull();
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
      .toHaveAttribute("href", `/app/${APP_ID}/tien-luong/ky-luong?tab=run_detail`);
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
    expect(screen.queryByRole("link", { name: "Duyệt đơn" })).toBeNull();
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

    expect(screen.getByText("1 đơn chấm công")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Duyệt đơn" }))
      .toHaveAttribute("href", `/app/${APP_ID}/cham-cong/approvals`);
    expect(screen.getByRole("link", { name: "Duyệt đơn" })).toHaveClass("primary");
    expect(screen.getByRole("heading", { name: "Chấm công" })).toBeTruthy();
    expect(screen.getByText(/1 kỳ công đã có phiên xác nhận/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Rà soát lần tính đang chờ duyệt" }))
      .toHaveAttribute("href", `/app/${APP_ID}/tien-luong/ky-luong?tab=run_detail&period=period-a&run=run-a`);
    expect(mocks.detail).toHaveBeenCalledWith(APP_ID, "period-a");
  });

  it("shows actionable work across authorized periods with direct period and run links", async () => {
    mocks.runtime.mockResolvedValue({
      ok: true,
      app: {
        name: "Nhân sự A",
        features: [{ id: "hr.attendance" }, { id: "hr.payroll" }],
        pages: [],
        effectivePermissions: ["hr.attendance.periods.read", "hr.attendance.periods.review"],
      },
    });
    mocks.inbox.mockResolvedValue({ ok: true, data: [{ id: "request-a" }] });
    mocks.attendancePeriods.mockResolvedValue({
      ok: true,
      data: [
        { id: "attendance-a", startsAt: "2026-12-01T00:00:00.000Z", latestRevision: 0 },
        { id: "attendance-b", startsAt: "2026-11-01T00:00:00.000Z", latestRevision: 1 },
      ],
    });
    mocks.payrollAccess.mockResolvedValue({
      ok: true,
      data: { membershipId: "member-a", permissions: [
        "hr.payroll.periods.read", "hr.payroll.runs.read", "hr.payroll.runs.approve",
      ] },
    });
    mocks.periods.mockResolvedValue({
      ok: true,
      data: [
        { id: "period-a", name: "Tháng 12", status: "open" },
        { id: "period-b", name: "Tháng 11", status: "open" },
      ],
    });
    mocks.detail.mockImplementation(async (_appId: string, periodId: string) => ({
      ok: true,
      data: {
        inputBatches: [],
        runs: periodId === "period-a"
          ? [{ id: "run-a", runNo: 2, status: "submitted", blockedCount: 1 }]
          : [{ id: "run-b", runNo: 1, status: "approved", blockedCount: 0 }],
      },
    }));

    render(await page("period-b"));

    expect(screen.getByRole("heading", { name: "Việc cần xử lý" })).toBeTruthy();
    expect(screen.getByText("3 việc")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Kỳ từ 1\/12\/2026/ }))
      .toHaveAttribute("href", `/app/${APP_ID}/cham-cong/periods?period=attendance-a`);
    expect(screen.getByRole("link", { name: "Tháng 12 · lần #2 →" }))
      .toHaveAttribute("href", `/app/${APP_ID}/tien-luong/ky-luong?tab=run_detail&period=period-a&run=run-a`);
    expect(screen.queryByRole("link", { name: /Tháng 11 · lần/ })).toBeNull();
    expect(mocks.detail).toHaveBeenCalledWith(APP_ID, "period-a");
    expect(mocks.detail).toHaveBeenCalledWith(APP_ID, "period-b");
  });

  it("does not infer attendance exceptions or review work from period-read access alone", async () => {
    mocks.runtime.mockResolvedValue({ ok: false, reason: "forbidden" });
    mocks.inbox.mockResolvedValue({ ok: false, status: 403 });
    mocks.attendancePeriods.mockResolvedValue({
      ok: true, data: [{ id: "attendance-a", latestRevision: 0 }],
    });
    mocks.payrollAccess.mockResolvedValue({ ok: false, status: 403 });

    render(await page());

    expect(screen.queryByText(/kỳ chưa xác nhận/)).toBeNull();
    expect(screen.queryByText(/ngoại lệ/)).toBeNull();
    expect(screen.getByRole("link", { name: "Mở kỳ công" })).toBeTruthy();
  });

  it("marks payroll work as incomplete when a period detail fails to load", async () => {
    mocks.runtime.mockResolvedValue({
      ok: true,
      app: { name: "Nhân sự A", features: [{ id: "hr.payroll" }], pages: [] },
    });
    mocks.payrollAccess.mockResolvedValue({
      ok: true,
      data: { membershipId: "member-a", permissions: [
        "hr.payroll.periods.read", "hr.payroll.runs.read", "hr.payroll.runs.reject",
      ] },
    });
    mocks.periods.mockResolvedValue({
      ok: true, data: [{ id: "period-a", name: "Tháng 12", status: "open" }],
    });
    mocks.detail.mockResolvedValue({ ok: false, status: 503, message: "Không tải được" });

    render(await page());

    expect(screen.getByText(/danh sách này có thể chưa đầy đủ/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: /lần #/ })).toBeNull();
  });

  it("renders employee access as a module row without a generic permission description", async () => {
    mocks.runtime.mockResolvedValue({
      ok: true,
      app: {
        name: "Nhân sự A",
        features: [{ id: "hr.employees" }],
        pages: [{
          id: "employees",
          path: "employees",
          components: [{ featureId: "hr.employees" }],
        }],
      },
    });
    mocks.payrollAccess.mockResolvedValue({ ok: false, status: 403 });

    render(await page());

    expect(screen.getByRole("heading", { name: "Phân hệ" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Hồ sơ nhân viên" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Mở hồ sơ" }))
      .toHaveAttribute("href", `/app/${APP_ID}/employees`);
    expect(screen.queryByText("Xem hồ sơ trong phạm vi được cấp quyền.")).toBeNull();
  });

  it("adds HPDI cards to a shared overview: tasks in H, modules in D", async () => {
    mocks.runtime.mockResolvedValue({
      ok: true,
      app: {
        name: "App trộn MẪU THỬ",
        features: [{ id: "erp.materials" }, { id: "hr.employees" }, { id: "hr.attendance" }],
        effectivePermissions: [],
        pages: [{
          id: "employees",
          path: "employees",
          components: [{ featureId: "hr.employees" }],
        }],
      },
    });
    mocks.inbox.mockResolvedValue({ ok: true, data: [{ id: "r1" }, { id: "r2" }] });
    mocks.payrollAccess.mockResolvedValue({ ok: false, status: 403 });

    render(<>{await HrTasksCard({ appId: APP_ID })}{await HrModulesCard({ appId: APP_ID })}</>);

    expect(screen.getByTestId("hpdi-h-hr-tasks")).toHaveTextContent("2 đơn chấm công chờ duyệt");
    expect(screen.getByRole("link", { name: "Duyệt đơn" }))
      .toHaveAttribute("href", `/app/${APP_ID}/cham-cong/approvals`);
    expect(screen.getByTestId("hpdi-d-hr-modules")).toHaveTextContent("Hồ sơ nhân viên");
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });

  it("does not repeat the attendance inbox when the page already has that H card", async () => {
    mocks.runtime.mockResolvedValue({
      ok: true,
      app: { name: "App trộn MẪU THỬ", features: [{ id: "hr.attendance" }], effectivePermissions: [], pages: [] },
    });
    mocks.inbox.mockResolvedValue({ ok: true, data: [{ id: "r1" }] });
    mocks.payrollAccess.mockResolvedValue({ ok: false, status: 403 });

    expect(await HrTasksCard({ appId: APP_ID, skipAttendanceInbox: true })).toBeNull();
  });

  it("renders no HR cards when the member has no HR access", async () => {
    mocks.runtime.mockResolvedValue({
      ok: true,
      app: { name: "ERP MẪU THỬ", features: [{ id: "erp.materials" }], pages: [] },
    });
    mocks.payrollAccess.mockResolvedValue({ ok: false, status: 403 });
    mocks.inbox.mockResolvedValue({ ok: false, status: 403 });

    expect(await HrTasksCard({ appId: APP_ID })).toBeNull();
    expect(await HrModulesCard({ appId: APP_ID })).toBeNull();
    expect(await HrProcessCard({ appId: APP_ID })).toBeNull();
  });

  it("shows payroll management steps with live status and links in the P card", async () => {
    mocks.runtime.mockResolvedValue({
      ok: true,
      app: { name: "Nhân sự MẪU THỬ", features: [{ id: "hr.payroll" }], effectivePermissions: [], pages: [] },
    });
    mocks.payrollAccess.mockResolvedValue({
      ok: true,
      data: {
        membershipId: "member-a",
        permissions: [
          "hr.payroll.rules.read",
          "hr.payroll.periods.read",
          "hr.payroll.inputs.read",
          "hr.payroll.runs.read",
          "hr.payroll.payslips.read",
        ],
      },
    });
    mocks.ruleSets.mockResolvedValue({
      ok: true,
      data: [{ id: "rs1", status: "approved" }, { id: "rs2", status: "draft" }],
    });
    mocks.periods.mockResolvedValue({
      ok: true,
      data: [{ id: "p1", name: "12/2026 MẪU THỬ", status: "open" }],
    });
    mocks.detail.mockResolvedValue({
      ok: true,
      data: {
        inputBatches: [{ id: "b1" }],
        runs: [{ id: "r1", runNo: 2, status: "submitted", blockedCount: 1 }],
      },
    });
    mocks.inbox.mockResolvedValue({ ok: false, status: 403 });

    render((await HrProcessCard({ appId: APP_ID }))!);

    const card = screen.getByTestId("hpdi-p-hr-process");
    expect(card).toHaveTextContent("1. Bộ quy tắc lương");
    expect(card).toHaveTextContent("1 đã duyệt · 1 chờ duyệt");
    expect(card).toHaveTextContent("Kỳ 12/2026 MẪU THỬ · đang mở");
    expect(card).toHaveTextContent("1 lô đã nạp");
    expect(card).toHaveTextContent("Lần tính #2: chờ duyệt · 1 dòng bị chặn");
    // Mọi bước dùng cùng nút "Mở" để các dòng đều nhau.
    const links = screen.getAllByRole("link", { name: "Mở" }).map((link) => link.getAttribute("href"));
    expect(links).toEqual([
      `/app/${APP_ID}/tien-luong/bo-quy-tac`,
      `/app/${APP_ID}/tien-luong/ky-luong?period=p1`,
      `/app/${APP_ID}/tien-luong/nhap-thu-cong?period=p1`,
      `/app/${APP_ID}/tien-luong/ky-luong?tab=run_detail&period=p1&run=r1`,
      `/app/${APP_ID}/tien-luong/phieu-cua-toi?period=p1`,
    ]);
  });

  it("shows attendance steps (shift → assignment → clock-in → requests → periods) in the P card", async () => {
    mocks.runtime.mockResolvedValue({
      ok: true,
      app: {
        name: "Nhân sự MẪU THỬ",
        features: [{ id: "hr.attendance" }],
        effectivePermissions: ["hr.attendance.periods.review"],
        pages: [],
      },
    });
    mocks.inbox.mockResolvedValue({ ok: true, data: [] });
    mocks.attendancePeriods.mockResolvedValue({
      ok: true,
      data: [{ id: "k1", latestRevision: 0 }, { id: "k2", latestRevision: 1 }],
    });
    mocks.attendanceMonth.mockResolvedValue({
      ok: true,
      data: {
        shifts: [{ id: "s1" }, { id: "s2" }],
        assignments: [{ id: "a1" }],
        events: [],
        requests: [{ status: "submitted" }, { status: "submitted" }, { status: "rejected" }],
        periods: [],
        readable: { shifts: true, assignments: true, events: true, requests: true, periods: true },
      },
    });
    mocks.payrollAccess.mockResolvedValue({ ok: false, status: 403 });

    render((await HrProcessCard({ appId: APP_ID }))!);

    const group = screen.getByTestId("hpdi-p-hr-process-attendance");
    expect(group).toHaveTextContent("1. Ca làm việc");
    expect(group).toHaveTextContent("2 ca");
    expect(group).toHaveTextContent("1 lượt phân ca trong tháng");
    expect(group).toHaveTextContent("Chưa có lượt chấm công trong tháng này.");
    expect(group).toHaveTextContent("2 chờ duyệt · 1 bị từ chối");
    expect(group).toHaveTextContent("5. Kỳ công");
    expect(group).toHaveTextContent("1 kỳ chưa xác nhận / 2 kỳ");
    expect(screen.queryByTestId("hpdi-p-hr-process-payroll")).toBeNull();
    expect(screen.getByTestId("hpdi-p-hr-process"))
      .toHaveTextContent("không tự duyệt đơn chấm công của chính mình");
    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(links).toEqual([
      `/app/${APP_ID}/cham-cong/shifts`,
      `/app/${APP_ID}/cham-cong/assignments`,
      `/app/${APP_ID}/cham-cong/events`,
      `/app/${APP_ID}/cham-cong/requests`,
      `/app/${APP_ID}/cham-cong/periods`,
    ]);
  });

  it("keeps every payroll step in order even before the first payroll period exists", async () => {
    mocks.runtime.mockResolvedValue({
      ok: true,
      app: { name: "Nhân sự MẪU THỬ", features: [{ id: "hr.payroll" }], effectivePermissions: [], pages: [] },
    });
    mocks.payrollAccess.mockResolvedValue({
      ok: true,
      data: {
        membershipId: "member-a",
        permissions: ["hr.payroll.rules.read", "hr.payroll.periods.read", "hr.payroll.inputs.read", "hr.payroll.runs.read"],
      },
    });
    mocks.ruleSets.mockResolvedValue({ ok: true, data: [] });
    mocks.periods.mockResolvedValue({ ok: true, data: [] });
    mocks.inbox.mockResolvedValue({ ok: false, status: 403 });

    render((await HrProcessCard({ appId: APP_ID }))!);

    const group = screen.getByTestId("hpdi-p-hr-process-payroll");
    expect(group).toHaveTextContent("1. Bộ quy tắc lương");
    expect(group).toHaveTextContent("2. Kỳ lương");
    expect(group).toHaveTextContent("3. Đầu vào lương");
    expect(group).toHaveTextContent("4. Tính & duyệt lương");
    expect(screen.getAllByText("Cần có kỳ lương trước.")).toHaveLength(2);
    expect(screen.getAllByRole("link", { name: "Mở" })).toHaveLength(2);
  });

  it("leaves a payslip-only member's P zone empty (payslips stay in the D card)", async () => {
    mocks.runtime.mockResolvedValue({
      ok: true,
      app: { name: "Nhân sự MẪU THỬ", features: [{ id: "hr.payroll" }], effectivePermissions: [], pages: [] },
    });
    mocks.payrollAccess.mockResolvedValue({
      ok: true,
      data: { membershipId: "member-a", permissions: ["hr.payroll.payslips.read"] },
    });
    mocks.inbox.mockResolvedValue({ ok: false, status: 403 });

    expect(await HrProcessCard({ appId: APP_ID })).toBeNull();
  });
});
