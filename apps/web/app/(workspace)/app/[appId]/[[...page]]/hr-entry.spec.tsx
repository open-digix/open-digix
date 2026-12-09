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
import AppPageContent from "./AppPageContent";
import HrOverview from "../nhan-su/tong-quan/page";
import AttendanceRoute from "../cham-cong/AttendanceRoute";

const mocks = vi.hoisted(() => ({
  runtime: vi.fn(),
  access: vi.fn(),
  inbox: vi.fn(),
  attendancePeriods: vi.fn(),
  redirect: vi.fn((path: string): never => { throw new Error(`REDIRECT:${path}`); }),
}));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  notFound: () => { throw new Error("NOT_FOUND"); },
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/api/server", () => ({
  getTenantContext: async () => ({ roles: [], currentMembership: { id: "member-a" } }),
}));
vi.mock("@/lib/app-config/client", () => ({
  getRuntimeDetailed: mocks.runtime,
  listApps: async () => [],
}));
vi.mock("@/lib/payroll/actions", () => ({ getPayrollAccessAction: mocks.access }));
vi.mock("@/lib/attendance/actions", () => ({
  listAttendanceApprovalInbox: mocks.inbox,
  listAttendancePeriods: mocks.attendancePeriods,
  getSelfAttendanceEmployee: async () => null,
  getAttendancePolicy: async () => ({ ok: false, status: 403 }),
}));
vi.mock("@/lib/attendance/availability", () => ({ attendanceUiEnabled: () => true }));
vi.mock("../../../../../components/attendance/AttendanceWorkspace", () => ({
  default: ({ view, initialPeriodId }: { view?: string; initialPeriodId?: string }) =>
    <p data-testid="period-reader-route">{view} · {initialPeriodId}</p>,
}));

const APP_ID = "33333333-3333-4333-8333-333333333333";

async function renderHrOverview() {
  const page = HrOverview({
    params: Promise.resolve({ appId: APP_ID }),
    searchParams: Promise.resolve({}),
  });
  const content = page.props.children;
  const body = await content.type(content.props);
  render(await body.type(body.props));
}

describe("entry for members with no generic HR pages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.inbox.mockResolvedValue({ ok: false, status: 403 });
    mocks.attendancePeriods.mockResolvedValue({ ok: false, status: 403 });
  });
  it("routes a payslip-only member to HR after payroll authorizes the app", async () => {
    mocks.runtime.mockResolvedValue({ ok: false, reason: "forbidden" });
    mocks.access.mockResolvedValue({
      ok: true, data: { permissions: ["hr.payroll.payslips.read"] },
    });
    await expect(AppPageContent({ params: Promise.resolve({ appId: APP_ID }) }))
      .rejects.toThrow(`REDIRECT:/app/${APP_ID}/nhan-su/tong-quan`);
  });

  it("keeps the generic forbidden screen when payroll access is denied", async () => {
    mocks.runtime.mockResolvedValue({ ok: false, reason: "forbidden" });
    mocks.access.mockResolvedValue({ ok: false, status: 403 });
    render(await AppPageContent({ params: Promise.resolve({ appId: APP_ID }) }));
    expect(screen.getByTestId("app-not-found-page")).toBeTruthy();
  });

  it("does not treat unrelated payroll permissions as payslip access", async () => {
    mocks.runtime.mockResolvedValue({ ok: false, reason: "forbidden" });
    mocks.access.mockResolvedValue({
      ok: true, data: { permissions: ["hr.payroll.runs.submit"] },
    });
    render(await AppPageContent({ params: Promise.resolve({ appId: APP_ID }) }));
    expect(screen.getByTestId("app-not-found-page")).toBeTruthy();
  });

  it("routes an inbox-only approver to HR only after the domain API authorizes it", async () => {
    mocks.runtime.mockResolvedValue({ ok: false, reason: "forbidden" });
    mocks.access.mockResolvedValue({ ok: false, status: 403 });
    mocks.inbox.mockResolvedValue({ ok: true, data: [] });
    await expect(AppPageContent({ params: Promise.resolve({ appId: APP_ID }) }))
      .rejects.toThrow(`REDIRECT:/app/${APP_ID}/nhan-su/tong-quan`);
    expect(mocks.inbox).toHaveBeenCalledWith(APP_ID);
  });

  it("routes a run-only reviewer into HR without requiring period access", async () => {
    mocks.runtime.mockResolvedValue({ ok: false, reason: "forbidden" });
    mocks.access.mockResolvedValue({
      ok: true, data: { permissions: ["hr.payroll.runs.read", "hr.payroll.runs.approve"] },
    });
    await expect(AppPageContent({ params: Promise.resolve({ appId: APP_ID }) }))
      .rejects.toThrow(`REDIRECT:/app/${APP_ID}/nhan-su/tong-quan`);
    expect(mocks.inbox).not.toHaveBeenCalled();
  });

  it("routes a period-only reader from the app catalog after attendance authorizes it", async () => {
    mocks.runtime.mockResolvedValue({ ok: false, reason: "forbidden" });
    mocks.access.mockResolvedValue({ ok: false, status: 403 });
    mocks.attendancePeriods.mockResolvedValue({ ok: true, data: [] });
    await expect(AppPageContent({ params: Promise.resolve({ appId: APP_ID }) }))
      .rejects.toThrow(`REDIRECT:/app/${APP_ID}/nhan-su/tong-quan`);
    expect(mocks.attendancePeriods).toHaveBeenCalledWith(APP_ID);
  });

  it("routes a period-only reader when the API returns an empty-page published runtime", async () => {
    mocks.runtime.mockResolvedValue({ ok: true, app: {
      appId: APP_ID, name: "Attendance", features: [], pages: [],
      effectivePermissions: ["hr.attendance.periods.read"],
    } });
    mocks.access.mockResolvedValue({ ok: false, status: 403 });
    mocks.attendancePeriods.mockResolvedValue({ ok: true, data: [] });
    await expect(AppPageContent({ params: Promise.resolve({ appId: APP_ID }) }))
      .rejects.toThrow(`REDIRECT:/app/${APP_ID}/nhan-su/tong-quan`);
    await renderHrOverview();
    expect(screen.getByRole("link", { name: "Mở kỳ công" }))
      .toHaveAttribute("href", `/app/${APP_ID}/cham-cong/periods`);
  });

  it("sends the legacy app landing and its old overview URL to the HR overview", async () => {
    mocks.runtime.mockResolvedValue({ ok: true, app: {
      appId: APP_ID,
      name: "HR3",
      features: [{ id: "hr.attendance" }],
      pages: [{
        id: "overview", label: "Tổng quan", path: "overview",
        components: [{ id: "summary", type: "table", featureId: "hr.employees",
          resource: "employees", zone: "main" }],
      }],
      effectivePermissions: ["hr.attendance.periods.read"],
    } });
    await expect(AppPageContent({ params: Promise.resolve({ appId: APP_ID }) }))
      .rejects.toThrow(`REDIRECT:/app/${APP_ID}/nhan-su/tong-quan`);
    await expect(AppPageContent({
      params: Promise.resolve({ appId: APP_ID, page: ["overview"] }),
    })).rejects.toThrow(`REDIRECT:/app/${APP_ID}/nhan-su/tong-quan`);
  });

  it("continues from /apps through HR overview to the authorized period route", async () => {
    mocks.runtime.mockResolvedValue({ ok: false, reason: "forbidden" });
    mocks.access.mockResolvedValue({ ok: false, status: 403 });
    mocks.attendancePeriods.mockResolvedValue({
      ok: true, data: [{
        id: "period-a", startsAt: "2026-01-01T00:00:00+07:00", latestRevision: 1,
      }],
    });
    await expect(AppPageContent({ params: Promise.resolve({ appId: APP_ID }) }))
      .rejects.toThrow(`REDIRECT:/app/${APP_ID}/nhan-su/tong-quan`);
    await renderHrOverview();
    expect(screen.getByRole("link", { name: "Mở kỳ công" }))
      .toHaveAttribute("href", `/app/${APP_ID}/cham-cong/periods`);
    render(await AttendanceRoute({
      appId: APP_ID, requestedView: "periods", initialPeriodId: "period-a",
    }));
    expect(screen.getByTestId("period-reader-route")).toHaveTextContent("periods · period-a");
    expect(mocks.attendancePeriods).toHaveBeenCalledWith(APP_ID);
  });

  it("keeps the forbidden page when both attendance reads are denied", async () => {
    mocks.runtime.mockResolvedValue({ ok: false, reason: "forbidden" });
    mocks.access.mockResolvedValue({ ok: false, status: 403 });
    render(await AppPageContent({ params: Promise.resolve({ appId: APP_ID }) }));
    expect(screen.getByTestId("app-not-found-page")).toBeTruthy();
    expect(mocks.attendancePeriods).toHaveBeenCalledWith(APP_ID);
  });

  it("does not redirect an inaccessible legacy page through the root fallback", async () => {
    mocks.runtime.mockResolvedValue({ ok: false, reason: "forbidden" });
    mocks.access.mockResolvedValue({
      ok: true, data: { permissions: ["hr.payroll.payslips.read"] },
    });
    render(await AppPageContent({
      params: Promise.resolve({ appId: APP_ID, page: ["private-page"] }),
    }));
    expect(screen.getByTestId("app-not-found-page")).toBeTruthy();
    expect(mocks.access).not.toHaveBeenCalled();
    expect(mocks.attendancePeriods).not.toHaveBeenCalled();
  });
});
