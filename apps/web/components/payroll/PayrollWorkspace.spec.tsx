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
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PayrollWorkspace from "./PayrollWorkspace";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  access: vi.fn(),
  periods: vi.fn(),
  detail: vi.fn(),
  run: vi.fn(),
  rules: vi.fn(),
  payslips: vi.fn(),
  members: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("../../lib/payroll/actions", () => ({
  getPayrollAccessAction: mocks.access,
  listPeriodsAction: mocks.periods,
  getPeriodDetailAction: mocks.detail,
  getPayrollRunAction: mocks.run,
  listRuleSetsAction: mocks.rules,
  listMyPayslipsAction: mocks.payslips,
  listPayrollTenantMembersAction: mocks.members,
}));
vi.mock("./PayrollPeriodsTab", () => ({ default: () => <p>Kỳ lương đã mở</p> }));
vi.mock("./PayrollManualInputTab", () => ({ default: () => <p>Nhập liệu đã mở</p> }));
vi.mock("./PayrollRunDetailTab", () => ({
  default: ({ runDetail }: { runDetail?: { id: string } | null }) =>
    <p>Lần tính đã mở {runDetail?.id}</p>,
}));
vi.mock("./PayrollRuleSetsTab", () => ({ default: () => <p>Quy tắc đã mở</p> }));
vi.mock("./PayrollMyPayslipsTab", () => ({ default: () => <p>Phiếu đã mở</p> }));

describe("Payroll workspace navigation and permissions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rules.mockResolvedValue({ ok: true, data: [] });
    mocks.payslips.mockResolvedValue({ ok: true, data: [] });
    mocks.members.mockResolvedValue([]);
    mocks.periods.mockResolvedValue({ ok: true, data: [
      { id: "period-a", name: "Tháng 12", status: "open" },
    ] });
    mocks.detail.mockResolvedValue({ ok: true, data: {
      id: "period-a", inputBatches: [], runs: [],
    } });
    mocks.access.mockResolvedValue({ ok: true, data: {
      membershipId: "member-a",
      permissions: ["hr.payroll.periods.read", "hr.payroll.runs.read",
        "hr.payroll.payslips.read", "hr.payroll.rules.read"],
    } });
  });

  it("opens the deep-linked run without rendering an in-page navigation tablist", async () => {
    mocks.run.mockResolvedValue({ ok: true, data: {
      id: "run-a", periodId: "period-a", runNo: 1,
    } });
    render(<PayrollWorkspace
      appId="app-a" appName="Nhân sự" hasPayrollFeature
      initialTab="run_detail" initialPeriodId="period-a" initialRunId="run-a"
    />);

    expect(await screen.findByText("Lần tính đã mở run-a")).toBeTruthy();
    await waitFor(() => expect(mocks.run).toHaveBeenCalledWith("app-a", "run-a"));
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(document.title).toBe("Chi tiết lần tính · Nhân sự · DigiX");
  });

  it("shows a forbidden state rather than an endless spinner", async () => {
    mocks.access.mockResolvedValue({ ok: false, status: 403, message: "Bị từ chối" });
    mocks.periods.mockResolvedValue({ ok: false, status: 403 });
    render(<PayrollWorkspace appId="app-a" appName="Nhân sự" hasPayrollFeature />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Bạn chưa được cấp quyền truy cập Tiền lương",
    );
  });

  it("shows a workspace skeleton while access is pending and gates views until access succeeds", async () => {
    let resolveAccess!: (value: unknown) => void;
    mocks.access.mockReturnValue(new Promise((resolve) => { resolveAccess = resolve; }));
    render(<PayrollWorkspace appId="app-a" appName="Nhân sự" hasPayrollFeature initialTab="periods" />);

    expect(screen.getByTestId("workspace-loading-skeleton")).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByText("Đang tải quyền truy cập")).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByText("Kỳ lương đã mở")).toBeNull();

    resolveAccess({ ok: true, data: {
      membershipId: "member-a", permissions: ["hr.payroll.periods.read"],
    } });
    expect(await screen.findByText("Kỳ lương đã mở")).toBeTruthy();
    expect(screen.queryByRole("tablist")).toBeNull();
  });

  it("renders the dedicated overview on /tien-luong instead of falling back to Kỳ lương", async () => {
    render(<PayrollWorkspace appId="app-a" appName="Nhân sự MẪU THỬ" hasPayrollFeature hasAttendanceFeature />);
    expect(await screen.findByText(/Kiểm soát áp dụng:/)).toBeTruthy();
    expect(screen.getAllByText(/công lấy từ kỳ công đã xác nhận/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("region", { name: "Bộ quy tắc" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Kỳ lương" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Tính & duyệt" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Phiếu của tôi" })).toBeTruthy();
    expect(screen.queryByText("Kỳ lương đã mở")).toBeNull();
    expect(document.title).toBe("Tiền lương · Nhân sự MẪU THỬ · DigiX");
  });

  it("shows only Phiếu của tôi card on /tien-luong for payslip-only members", async () => {
    mocks.access.mockResolvedValue({
      ok: true,
      data: { membershipId: "member-emp", permissions: ["hr.payroll.payslips.read"] },
    });
    mocks.periods.mockResolvedValue({ ok: false, status: 403 });
    mocks.rules.mockResolvedValue({ ok: false, status: 403 });

    render(<PayrollWorkspace appId="app-a" appName="Nhân sự MẪU THỬ" hasPayrollFeature />);
    expect(await screen.findByRole("region", { name: "Phiếu của tôi" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Bộ quy tắc" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Kỳ lương" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Đầu vào lương" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Tính & duyệt" })).toBeNull();
  });

  it("does not display a run from a different period under a forged link", async () => {
    mocks.run.mockResolvedValue({ ok: true, data: {
      id: "run-b", periodId: "period-b", runNo: 2,
    } });
    render(<PayrollWorkspace
      appId="app-a" appName="Nhân sự" hasPayrollFeature
      initialTab="run_detail" initialPeriodId="period-a" initialRunId="run-b"
    />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Lần tính không thuộc kỳ lương đã chọn.",
    );
  });

  it("loads a linked run without period read access and rejects a mismatched period", async () => {
    mocks.access.mockResolvedValue({ ok: true, data: {
      membershipId: "member-a",
      permissions: ["hr.payroll.runs.read", "hr.payroll.runs.approve"],
    } });
    mocks.periods.mockResolvedValue({ ok: false, status: 403 });
    mocks.run.mockResolvedValue({ ok: true, data: {
      id: "run-a", periodId: "period-a", runNo: 1,
    } });
    const reviewer = render(<PayrollWorkspace appId="app-a" appName="Nhân sự"
      hasPayrollFeature initialTab="run_detail" initialPeriodId="period-a" initialRunId="run-a" />);
    expect(await screen.findByText("Lần tính đã mở run-a")).toBeTruthy();
    expect(mocks.detail).not.toHaveBeenCalled();
    expect(screen.queryByRole("tab", { name: "Kỳ lương" })).toBeNull();
    reviewer.unmount();

    render(<PayrollWorkspace appId="app-a" appName="Nhân sự"
      hasPayrollFeature initialTab="run_detail" initialPeriodId="period-b" initialRunId="run-a" />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Lần tính không thuộc kỳ lương đã chọn.",
    );
    expect(screen.queryByText("Lần tính đã mở run-a")).toBeNull();
  });

  it("accepts a run ID from the run-only entry without exposing period lists", async () => {
    mocks.access.mockResolvedValue({ ok: true, data: {
      membershipId: "member-a", permissions: ["hr.payroll.runs.read"],
    } });
    mocks.periods.mockResolvedValue({ ok: false, status: 403 });
    mocks.run.mockResolvedValue({ ok: true, data: {
      id: "run-a", periodId: "period-a", runNo: 1,
    } });
    const user = userEvent.setup();
    render(<PayrollWorkspace appId="app-a" appName="Nhân sự"
      hasPayrollFeature initialTab="run_detail" />);
    expect(await screen.findByLabelText("Mã lần tính được chia sẻ")).toBeTruthy();
    await user.type(screen.getByLabelText("Mã lần tính được chia sẻ"), "run-a");
    await user.click(screen.getByRole("button", { name: "Mở lần tính" }));
    expect(await screen.findByText("Lần tính đã mở run-a")).toBeTruthy();
    expect(mocks.push).toHaveBeenCalledWith("/app/app-a/tien-luong/ky-luong?tab=run_detail&run=run-a");
    expect(mocks.detail).not.toHaveBeenCalled();
  });
});
