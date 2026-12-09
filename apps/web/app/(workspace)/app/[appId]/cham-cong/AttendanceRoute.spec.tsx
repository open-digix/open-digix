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
import AttendanceRoute from "./AttendanceRoute";

const mocks = vi.hoisted(() => ({
  runtime: vi.fn(),
  period: vi.fn(),
  inbox: vi.fn(),
  access: vi.fn(),
  self: vi.fn(),
  policy: vi.fn(),
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("@/lib/app-config/client", () => ({ getRuntimeDetailed: mocks.runtime }));
vi.mock("@/lib/attendance/availability", () => ({ attendanceUiEnabled: () => true }));
vi.mock("@/lib/attendance/actions", () => ({
  getSelfAttendanceEmployee: mocks.self,
  getAttendancePolicy: mocks.policy,
  listAttendanceApprovalInbox: mocks.inbox,
  listAttendancePeriods: mocks.period,
}));
vi.mock("@/lib/payroll/actions", () => ({ getPayrollAccessAction: mocks.access }));
vi.mock("@/lib/app-runtime/permissions", () => ({
  deriveRuntimeAccessRole: () => ({ permissions: [] }),
}));
vi.mock("../../../../../components/attendance/AttendanceWorkspace", () => ({
  default: ({ initialMonth, view, canCreateShift, canAssignShift, canCreatePeriod, canReviewPeriod,
    canConfirmPeriod, canReconcilePeriod }: {
    initialMonth?: string; view?: string; canCreateShift?: boolean; canAssignShift?: boolean;
    canCreatePeriod?: boolean; canReviewPeriod?: boolean;
    canConfirmPeriod?: boolean; canReconcilePeriod?: boolean;
  }) => <p data-testid="attendance-route">
    {view} · {initialMonth} · {[canCreateShift, canAssignShift, canCreatePeriod, canReviewPeriod,
      canConfirmPeriod, canReconcilePeriod].map(String).join(",")}
  </p>,
}));

describe("attendance route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.period.mockResolvedValue({ ok: false, status: 403 });
    mocks.inbox.mockResolvedValue({ ok: false, status: 403 });
    mocks.self.mockResolvedValue(null);
    mocks.policy.mockResolvedValue({ ok: true, data: { timeZone: "Asia/Ho_Chi_Minh" } });
  });

  it("opens approvals for an inbox-only member with no generic runtime page", async () => {
    mocks.runtime.mockResolvedValue({ ok: false, reason: "forbidden" });
    mocks.inbox.mockResolvedValue({ ok: true, data: [] });
    render(await AttendanceRoute({ appId: "app-a", requestedView: "approvals" }));
    expect(screen.getByTestId("attendance-route")).toHaveTextContent("approvals");
  });

  it("opens periods for a period-only member with no generic runtime page", async () => {
    mocks.runtime.mockResolvedValue({ ok: false, reason: "forbidden" });
    mocks.period.mockResolvedValue({ ok: true, data: [] });
    render(await AttendanceRoute({ appId: "app-a", requestedView: "periods" }));
    expect(screen.getByTestId("attendance-route")).toHaveTextContent("periods");
  });

  it("opens periods with an empty-page published runtime only after period API access succeeds", async () => {
    mocks.runtime.mockResolvedValue({ ok: true, app: {
      features: [], pages: [], effectivePermissions: ["hr.attendance.periods.read"],
    } });
    mocks.period.mockResolvedValue({ ok: true, data: [] });
    render(await AttendanceRoute({ appId: "app-a", requestedView: "periods" }));
    expect(screen.getByTestId("attendance-route")).toHaveTextContent("periods");
    mocks.period.mockResolvedValue({ ok: false, status: 403 });
    await expect(AttendanceRoute({ appId: "app-a", requestedView: "periods" }))
      .rejects.toThrow("NOT_FOUND");
  });

  it("does not open an attendance route without runtime or domain API authorization", async () => {
    mocks.runtime.mockResolvedValue({ ok: false, reason: "forbidden" });
    await expect(AttendanceRoute({ appId: "app-a", requestedView: "approvals" }))
      .rejects.toThrow("NOT_FOUND");
  });
  it("loads the linked period's month rather than the browser's current month", async () => {
    mocks.runtime.mockResolvedValue({
      ok: true,
      app: { features: [{ id: "hr.attendance" }], pages: [] },
    });
    mocks.period.mockResolvedValue({
      ok: true, data: [{ id: "period-a", startsAt: "2026-01-01T00:00:00+07:00" }],
    });
    render(await AttendanceRoute({
      appId: "app-a", requestedView: "periods", initialPeriodId: "period-a",
    }));
    expect(screen.getByTestId("attendance-route")).toHaveTextContent(
      "periods · 2026-01 · false,false,false,false,false,false",
    );
    expect(mocks.access).not.toHaveBeenCalled();
  });

  it("rejects unknown sub-screens before accessing domain data", async () => {
    await expect(AttendanceRoute({ appId: "app-a", requestedView: "hidden" }))
      .rejects.toThrow("NOT_FOUND");
  });

  it("uses independent effective permissions for each period control", async () => {
    mocks.runtime.mockResolvedValue({
      ok: true,
      app: {
        features: [{ id: "hr.attendance" }],
        pages: [],
        effectivePermissions: [
          "hr.attendance.periods.create",
          "hr.attendance.periods.review",
          "hr.attendance.periods.confirm",
        ],
      },
    });
    render(await AttendanceRoute({ appId: "app-a", requestedView: "periods" }));
    expect(screen.getByTestId("attendance-route")).toHaveTextContent(
      "periods · · false,false,true,true,true,false",
    );
  });

  it.each([
    ["hr.attendance.shifts.create", "true,false"],
    ["hr.attendance.assignments.create", "false,true"],
  ])("passes %s independently to shift controls", async (permission, expected) => {
    mocks.runtime.mockResolvedValue({
      ok: true,
      app: {
        features: [{ id: "hr.attendance" }],
        pages: [],
        effectivePermissions: [permission],
      },
    });
    render(await AttendanceRoute({ appId: "app-a", requestedView: "shifts" }));
    expect(screen.getByTestId("attendance-route")).toHaveTextContent(
      `shifts · · ${expected},false,false,false,false`,
    );
  });

  it("avoids unrelated identity, inbox and payroll reads on the shifts screen", async () => {
    mocks.runtime.mockResolvedValue({ ok: true, app: {
      features: [{ id: "hr.attendance" }, { id: "hr.payroll" }],
      pages: [],
      effectivePermissions: ["hr.attendance.shifts.read"],
    } });

    render(await AttendanceRoute({ appId: "app-a", requestedView: "shifts" }));

    expect(screen.getByTestId("attendance-route")).toHaveTextContent("shifts");
    expect(mocks.self).not.toHaveBeenCalled();
    expect(mocks.inbox).not.toHaveBeenCalled();
    expect(mocks.access).not.toHaveBeenCalled();
    expect(mocks.policy).toHaveBeenCalledWith("app-a");
  });
});
