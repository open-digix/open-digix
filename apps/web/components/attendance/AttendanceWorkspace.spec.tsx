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

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AttendanceWorkspace from "./AttendanceWorkspace";
import { listShiftTemplates, createShiftTemplate, scheduleShiftTemplate } from "@/lib/attendance/scheduling-actions";
import {
  assignAttendanceShift,
  decideAttendanceRequest,
  decideAttendanceEvent,
  listAttendance,
  listAttendanceEventPage,
  listAttendanceRequestPage,
  getAttendanceRequestDetail,
  getAttendanceEventDetail,
  getAttendanceTimesheetPage,
  getAttendanceTimesheetMatrix,
  createAttendanceAdjustment,
  listAttendanceApprovalInbox,
  listAttendanceEmployees,
  reviewAttendancePeriod,
  confirmAttendancePeriod,
  reconcileAttendancePeriod,
} from "@/lib/attendance/actions";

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
  listAttendanceApprovalInbox: vi.fn(),
  createAttendanceShift: vi.fn(),
  assignAttendanceShift: vi.fn(),
  recordAttendance: vi.fn(),
  createAttendanceRequest: vi.fn(),
  decideAttendanceRequest: vi.fn(),
  decideAttendanceEvent: vi.fn(),
  createAttendancePeriod: vi.fn(),
  reviewAttendancePeriod: vi.fn(),
  confirmAttendancePeriod: vi.fn(),
  reconcileAttendancePeriod: vi.fn(),
}));
vi.mock("@/lib/attendance/scheduling-actions", () => ({
  listShiftTemplates: vi.fn(),
  createShiftTemplate: vi.fn(),
  scheduleShiftTemplate: vi.fn(),
}));

const list = vi.mocked(listAttendance);
const eventPage = vi.mocked(listAttendanceEventPage);
const requestPage = vi.mocked(listAttendanceRequestPage);
const requestDetail = vi.mocked(getAttendanceRequestDetail);
const eventDetail = vi.mocked(getAttendanceEventDetail);
const timesheetPage = vi.mocked(getAttendanceTimesheetPage);
const timesheetMatrix = vi.mocked(getAttendanceTimesheetMatrix);
const createAdjustment = vi.mocked(createAttendanceAdjustment);
const inbox = vi.mocked(listAttendanceApprovalInbox);
const decide = vi.mocked(decideAttendanceRequest);
const employees = vi.mocked(listAttendanceEmployees);
const assign = vi.mocked(assignAttendanceShift);
const templates = vi.mocked(listShiftTemplates);
const createTemplate = vi.mocked(createShiftTemplate);
const scheduleTemplate = vi.mocked(scheduleShiftTemplate);
const readable = {
  shifts: true, assignments: true, events: true, requests: true, periods: true,
};

describe("AttendanceWorkspace", () => {
  beforeEach(() => {
    list.mockReset();
    eventPage.mockReset();
    requestPage.mockReset();
    requestDetail.mockReset();
    eventDetail.mockReset();
    timesheetPage.mockReset();
    timesheetMatrix.mockReset();
    createAdjustment.mockReset();
    inbox.mockReset();
    decide.mockReset();
    employees.mockReset();
    employees.mockResolvedValue({ ok: true, data: [] });
    assign.mockReset();
    templates.mockReset();
    templates.mockResolvedValue({ ok: true, data: [] });
    createTemplate.mockReset();
    scheduleTemplate.mockReset();
    vi.mocked(reviewAttendancePeriod).mockReset();
    vi.mocked(decideAttendanceEvent).mockReset();
    vi.mocked(confirmAttendancePeriod).mockReset();
    vi.mocked(reconcileAttendancePeriod).mockReset();
  });

  it("hiển thị skeleton khi đang tải dữ liệu ứng dụng", () => {
    list.mockReturnValue(new Promise(() => {}) as ReturnType<typeof listAttendance>);

    render(<AttendanceWorkspace appId="app-a" view="shifts" />);

    expect(screen.getByTestId("workspace-loading-skeleton")).toHaveAttribute(
      "aria-busy",
      "true",
    );
    expect(screen.queryByText("Đang tải dữ liệu ứng dụng…")).toBeNull();
  });

  it("keeps the loaded attendance data while refresh is pending", async () => {
    list.mockResolvedValueOnce({ ok: true, data: {
      readable, shifts: [{ id: "shift-a", name: "Ca sáng", startsAt: "09:00", endsAt: "17:00", timeZone: "Asia/Ho_Chi_Minh" }],
      assignments: [], events: [], requests: [], periods: [],
    } });
    list.mockReturnValueOnce(new Promise(() => {}) as ReturnType<typeof listAttendance>);
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="shifts" />);

    expect(await screen.findByText(/Ca sáng/)).toBeTruthy();
    expect(screen.getByText("Tháng 12 năm 2026")).toBeTruthy();
    expect(screen.queryByText("December 2026")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Tải lại" }));
    expect(screen.getByTestId("workspace-loading-skeleton")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText(/Ca sáng/)).toBeTruthy();
    expect(screen.queryByText("Đang tải dữ liệu có quyền…")).toBeNull();
  });

  it("loads the next page of own events without replacing the first page", async () => {
    const first = {
      id: "event-1", employee: { sourceAppId: "hr-a", employeeId: "person-a" },
      kind: "in" as const, source: "web" as const, sourceKey: "key-1",
      eventAt: "2026-12-09T01:00:00.000Z", receivedAt: "2026-12-09T01:00:01.000Z",
    };
    list.mockResolvedValue({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [first], requests: [], periods: [],
      eventNextCursor: "cursor-1", eventScope: "me",
    } });
    eventPage.mockResolvedValue({ ok: true, data: {
      items: [{ ...first, id: "event-2", kind: "out", eventAt: "2026-12-09T09:00:00.000Z" }],
      nextCursor: null,
    } });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="events" />);

    expect(await screen.findByText(/Đang hiển thị 1 sự kiện của bạn/)).toBeTruthy();
    expect(screen.queryByRole("status", { name: "Không có sự kiện chấm công" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Xem thêm sự kiện" }));
    expect(await screen.findByText(/Đang hiển thị 2 sự kiện của bạn/)).toBeTruthy();
    expect(eventPage).toHaveBeenCalledWith(
      "app-a", expect.any(String), expect.any(String), "me", "cursor-1", undefined, undefined,
    );
    expect(screen.queryByRole("button", { name: "Xem thêm sự kiện" })).toBeNull();
  });

  it("shows an empty state instead of the count when there are no events", async () => {
    list.mockResolvedValue({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [], requests: [], periods: [],
      eventNextCursor: null, eventScope: "me",
    } });
    render(<AttendanceWorkspace appId="app-a" view="events" />);

    const empty = await screen.findByRole("status", { name: "Không có sự kiện chấm công" });
    expect(empty).toHaveTextContent("Chưa có lượt chấm công để hiển thị");
    expect(empty).toHaveTextContent("Không có sự kiện không đồng nghĩa với vắng mặt.");
    expect(screen.queryByText(/Đang hiển thị 0 sự kiện/)).toBeNull();
  });

  it("filters event pages by a day in the selected month and source", async () => {
    list.mockResolvedValue({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [], requests: [], periods: [],
      eventNextCursor: null, eventScope: "all",
    } });
    eventPage.mockResolvedValue({ ok: true, data: { items: [], nextCursor: null } });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="events" initialMonth="2026-12" />);
    expect(await screen.findByRole("button", { name: "Lọc sự kiện" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Ngày trong kỳ"), {
      target: { value: "2026-12-09" },
    });
    await user.selectOptions(screen.getByLabelText("Nguồn"), "device");
    await user.click(screen.getByRole("button", { name: "Lọc sự kiện" }));
    expect(eventPage).toHaveBeenCalledWith(
      "app-a", "2026-12-08T17:00:00.000Z", "2026-12-09T17:00:00.000Z",
      "all", null, "device", undefined,
    );
  });

  it("narrows a team event page to one employee and keeps that filter when paging", async () => {
    const employee = { sourceAppId: "hr-a", employeeId: "employee-a" };
    const event = { id: "event-a", employee, kind: "in" as const,
      eventAt: "2026-12-09T01:00:00Z", receivedAt: "2026-12-09T01:00:05Z",
      source: "web" as const, sourceKey: "key-a" };
    list.mockResolvedValue({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [event], requests: [], periods: [],
      eventNextCursor: null, eventScope: "all",
    } });
    eventPage.mockResolvedValue({ ok: true, data: { items: [event], nextCursor: "cursor-2" } });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="events" initialMonth="2026-12" />);
    await user.click(await screen.findByRole("button", { name: "Chỉ nhân viên này" }));
    expect(eventPage).toHaveBeenLastCalledWith(
      "app-a", expect.any(String), expect.any(String), "all", null, undefined, employee,
    );
    expect(await screen.findByText("Đang lọc sự kiện của một nhân viên.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Xem thêm sự kiện" }));
    expect(eventPage).toHaveBeenLastCalledWith(
      "app-a", expect.any(String), expect.any(String), "all", "cursor-2", undefined, employee,
    );
    await user.click(screen.getByRole("button", { name: "Bỏ lọc nhân viên" }));
    expect(eventPage).toHaveBeenLastCalledWith(
      "app-a", expect.any(String), expect.any(String), "all", null, undefined, undefined,
    );
  });

  it("shows each employee's name and code in the admin event table", async () => {
    const first = { sourceAppId: "app-a", employeeId: "employee-a" };
    const second = { sourceAppId: "app-a", employeeId: "employee-b" };
    const event = {
      id: "event-a", employee: first, kind: "in" as const,
      eventAt: "2026-12-09T01:00:00Z", receivedAt: "2026-12-09T01:00:05Z",
      source: "web" as const, sourceKey: "key-a",
    };
    list.mockResolvedValue({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [event, { ...event, id: "event-b", employee: second }],
      requests: [], periods: [], eventScope: "all",
    } });
    employees.mockResolvedValue({ ok: true, data: [
      { id: "employee-a", employeeCode: "NV001", fullName: "Nguyễn Văn A" },
      { id: "employee-b", employeeCode: "NV002", fullName: "Trần Thị B" },
    ] });
    render(<AttendanceWorkspace appId="app-a" view="events" initialMonth="2026-12" />);

    expect(await screen.findByRole("columnheader", { name: "Nhân viên" })).toBeInTheDocument();
    expect(await screen.findByText("Nguyễn Văn A · NV001")).toBeInTheDocument();
    expect(screen.getByText("Trần Thị B · NV002")).toBeInTheDocument();
    expect(employees).toHaveBeenCalledWith("app-a");
  });

  it("identifies an event by employee ID if the employee list cannot be read", async () => {
    const event = {
      id: "event-a", employee: { sourceAppId: "app-a", employeeId: "employee-a" },
      kind: "in" as const, eventAt: "2026-12-09T01:00:00Z",
      receivedAt: "2026-12-09T01:00:05Z", source: "web" as const, sourceKey: "key-a",
    };
    list.mockResolvedValue({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [event], requests: [], periods: [],
      eventScope: "all",
    } });
    employees.mockResolvedValue({ ok: false, status: 403, code: "FORBIDDEN", message: "Không có quyền" });
    render(<AttendanceWorkspace appId="app-a" view="events" initialMonth="2026-12" />);

    expect(await screen.findByRole("columnheader", { name: "Nhân viên" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "employee-a" })).toBeInTheDocument();
  });

  it("opens a clock event's related shift through the self scope", async () => {
    const event = {
      id: "event-1", employee: { sourceAppId: "hr-a", employeeId: "person-a" },
      kind: "in" as const, source: "web" as const, sourceKey: "key-1",
      eventAt: "2026-12-09T01:00:00.000Z", receivedAt: "2026-12-09T01:00:01.000Z",
    };
    list.mockResolvedValue({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [event], requests: [], periods: [],
      eventNextCursor: null, eventScope: "me",
    } });
    eventDetail.mockResolvedValue({ ok: true, data: {
      ...event,
      relatedShifts: [{
        id: "assignment-1", shiftId: "shift-1", employee: event.employee,
        startsAt: event.eventAt, endsAt: "2026-12-09T09:00:00.000Z",
      }],
    } });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="events" />);
    await user.click(await screen.findByText("Xem ca liên quan"));
    expect(eventDetail).toHaveBeenCalledWith("app-a", "event-1", "me");
    expect(await screen.findByText(/08:00 9\/12\/26 → 16:00 9\/12\/26/)).toBeTruthy();
  });

  it("loads another page of requests without discarding the first page", async () => {
    const first = {
      id: "request-1", employee: { sourceAppId: "hr-a", employeeId: "person-a" },
      type: "leave" as const, status: "submitted" as const,
      startsAt: "2026-12-09T01:00:00.000Z", endsAt: "2026-12-09T09:00:00.000Z",
      createdByMembershipId: "member-a", approverMembershipId: "manager-a",
      lockVersion: 2,
    };
    list.mockResolvedValue({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [], requests: [first], periods: [],
      requestNextCursor: "request-cursor",
    } });
    requestPage.mockResolvedValue({ ok: true, data: {
      items: [{ ...first, id: "request-2", type: "overtime" }], nextCursor: null,
    } });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="requests" />);

    expect(await screen.findByText("Đang hiển thị 1 đơn.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Xem thêm đơn" }));
    expect(await screen.findByText("Đang hiển thị 2 đơn.")).toBeTruthy();
    expect(requestPage).toHaveBeenCalledWith(
      "app-a", expect.any(String), expect.any(String), "request-cursor", undefined, undefined,
    );
    expect(screen.queryByRole("button", { name: "Xem thêm đơn" })).toBeNull();
  });

  it("filters request pages by status and type on the server", async () => {
    list.mockResolvedValue({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [], requests: [], periods: [],
      requestNextCursor: null,
    } });
    requestPage.mockResolvedValue({ ok: true, data: {
      items: [], nextCursor: "filtered-cursor",
    } });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="requests" />);
    await user.selectOptions(await screen.findByLabelText("Trạng thái đơn"), "approved");
    await user.selectOptions(screen.getByLabelText("Loại đơn"), "correction");
    await user.click(screen.getByRole("button", { name: "Lọc đơn" }));
    expect(requestPage).toHaveBeenCalledWith(
      "app-a", expect.any(String), expect.any(String), null, "approved", "correction",
    );
    await user.click(await screen.findByRole("button", { name: "Xem thêm đơn" }));
    expect(requestPage).toHaveBeenLastCalledWith(
      "app-a", expect.any(String), expect.any(String), "filtered-cursor", "approved", "correction",
    );
  });

  it("shows the related shift when opening a request", async () => {
    const request = {
      id: "request-1", employee: { sourceAppId: "hr-a", employeeId: "person-a" },
      type: "correction" as const, status: "submitted" as const,
      startsAt: "2026-12-09T01:00:00.000Z", endsAt: "2026-12-09T09:00:00.000Z",
      createdByMembershipId: "member-a", approverMembershipId: "manager-a",
      lockVersion: 2, reason: "Thiếu giờ ra",
    };
    list.mockResolvedValue({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [], requests: [request], periods: [],
    } });
    requestDetail.mockResolvedValue({ ok: true, data: {
      ...request,
      history: [],
      relatedShifts: [{
        id: "assignment-1", shiftId: "shift-1", employee: request.employee,
        startsAt: request.startsAt, endsAt: request.endsAt,
      }],
    } });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="requests" />);
    expect(await screen.findByText("Lý do: Thiếu giờ ra")).toBeTruthy();
    expect(screen.getByText("08:00 9/12/26 → 16:00 9/12/26")).toBeTruthy();
    expect(screen.queryByText(/Chưa có hồ sơ nhân viên/)).toBeNull();
    await user.click(await screen.findByText("Xem chi tiết đơn"));
    expect(await screen.findByRole("heading", { name: "Ca liên quan" })).toBeTruthy();
    expect(requestDetail).toHaveBeenCalledWith("app-a", "request-1");
  });

  it("keeps leave details focused on the decision and hides another employee's draft action", async () => {
    const request = {
      id: "request-1", employee: { sourceAppId: "hr-a", employeeId: "person-a" },
      type: "leave" as const, status: "draft" as const,
      startsAt: "2026-12-09T01:00:00.000Z", endsAt: "2026-12-09T09:00:00.000Z",
      createdByMembershipId: "member-a", approverMembershipId: "manager-a",
      lockVersion: 1, reason: "Việc gia đình",
    };
    list.mockResolvedValue({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [], requests: [request], periods: [],
    } });
    requestDetail.mockResolvedValue({ ok: true, data: {
      ...request, history: [], relatedShifts: [], adjustments: [],
    } });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="requests" />);
    expect(await screen.findByText("Lý do: Việc gia đình")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Gửi đơn" })).toBeNull();
    await user.click(screen.getByText("Xem chi tiết đơn"));
    expect(await screen.findByRole("heading", { name: "Thông tin đơn" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Bút toán điều chỉnh" })).toBeNull();
  });

  it("separates sent requests from drafts and shows the decision without opening details", async () => {
    const base = {
      employee: { sourceAppId: "hr-a", employeeId: "person-a" },
      type: "leave" as const, startsAt: "2026-12-09T01:00:00.000Z",
      endsAt: "2026-12-09T09:00:00.000Z",
      createdByMembershipId: "member-a", approverMembershipId: "manager-a", lockVersion: 2,
    };
    list.mockResolvedValue({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [], periods: [],
      requests: [
        { ...base, id: "draft-a", status: "draft" },
        { ...base, id: "sent-a", status: "submitted", reason: "Việc gia đình" },
        { ...base, id: "rejected-a", status: "rejected", decisionReason: "Chưa đủ ngày phép" },
      ],
    } });
    render(<AttendanceWorkspace appId="app-a" view="requests"
      myEmployee={{ sourceAppId: "hr-a", employeeId: "person-a" }} />);
    const sent = await screen.findByRole("heading", { name: "Đơn đã gửi 2" });
    const drafts = screen.getByRole("region", { name: "Đơn nháp" });
    expect(sent).toBeTruthy();
    expect(drafts).toHaveTextContent("Gửi đơn");
    expect(screen.getByText("Đã từ chối: Chưa đủ ngày phép")).toBeTruthy();
    expect(screen.getByText("Lý do: Việc gia đình")).toBeTruthy();
    expect(screen.getByText("Tạo đơn mới")).toBeTruthy();
  });

  it("lets an approver add a versioned correction ledger entry", async () => {
    const request = {
      id: "request-1", employee: { sourceAppId: "hr-a", employeeId: "person-a" },
      type: "correction" as const, status: "approved" as const,
      startsAt: "2026-12-09T01:00:00.000Z", endsAt: "2026-12-09T09:00:00.000Z",
      createdByMembershipId: "member-a", approverMembershipId: "manager-a",
      lockVersion: 3,
    };
    list.mockResolvedValue({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [], requests: [request], periods: [],
    } });
    requestDetail.mockResolvedValue({ ok: true, data: {
      ...request, history: [], relatedShifts: [{
        id: "assignment-1", shiftId: "shift-1", employee: request.employee,
        startsAt: request.startsAt, endsAt: request.endsAt,
      }], adjustments: [],
    } });
    createAdjustment.mockResolvedValue({ ok: true, data: { id: "adjustment-1" } });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="requests" canApprove />);
    await user.click(await screen.findByText("Xem chi tiết đơn"));
    await user.selectOptions(await screen.findByLabelText("Loại bút toán"), "out");
    fireEvent.change(screen.getByLabelText("Thời điểm (giờ Việt Nam, UTC+07)"), {
      target: { value: "2026-12-09T16:00" },
    });
    await user.type(screen.getByLabelText("Bằng chứng"), "Nhật ký cửa ra");
    await user.type(screen.getByLabelText("Lý do điều chỉnh"), "Quên chấm giờ ra");
    await user.click(screen.getByRole("button", { name: "Lưu bút toán" }));
    expect(createAdjustment).toHaveBeenCalledWith("app-a", "request-1", expect.objectContaining({
      expectedVersion: 3, assignmentId: "assignment-1", kind: "out",
      evidence: "Nhật ký cửa ra", reason: "Quên chấm giờ ra",
    }));
    expect(await screen.findByText("Đã lưu bút toán điều chỉnh.")).toBeTruthy();
  });

  it("lets a period reader open a linked period without management controls", async () => {
    list.mockResolvedValue({
      ok: true,
      data: {
        readable,
        shifts: [],
        assignments: [],
        events: [],
        requests: [],
        periods: [{
          id: "period-a",
          startsAt: "2026-01-01T00:00:00+07:00",
          endsAt: "2026-02-01T00:00:00+07:00",
          ruleVersion: "v1",
          latestRevision: 0,
        }],
      },
    });
    render(<AttendanceWorkspace appId="app-a" view="periods"
      initialMonth="2026-01" initialPeriodId="period-a" />);
    expect(await screen.findByRole("link", { name: "Liên kết tới kỳ công này" }))
      .toHaveAttribute("href", "/app/app-a/cham-cong/periods?period=period-a");
    expect(screen.queryByRole("button", { name: "Tạo kỳ công" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Đối soát" })).toBeNull();
  });

  it("removes period data on a partial revoke without pretending the list is empty", async () => {
    const period = { id: "period-a", startsAt: "2026-01-01T00:00:00Z",
      endsAt: "2026-02-01T00:00:00Z", ruleVersion: "v1", latestRevision: 0 };
    list.mockResolvedValueOnce({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [], requests: [], periods: [period],
    } });
    list.mockResolvedValueOnce({ ok: true, data: {
      readable: { ...readable, periods: false },
      shifts: [], assignments: [], events: [], requests: [], periods: [],
    } });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="periods" />);
    await user.selectOptions(await screen.findByLabelText("Kỳ công"), "period-a");
    await user.click(screen.getByRole("button", { name: "Tải lại" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Bạn không có quyền xem kỳ công trong ứng dụng này.",
    );
    expect(screen.queryByLabelText("Kỳ công")).toBeNull();
    expect(screen.queryByText(/0 kỳ công được phép xem/)).toBeNull();
  });

  it.each([
    ["shifts", "shifts", "Bạn không có quyền xem ca làm việc.", "Chưa có ca"],
    ["assignments", "assignments", "Bạn không có quyền xem phân ca.", "0 phân ca"],
    ["events", "events", "Bạn không có quyền xem sự kiện chấm công.", "0 sự kiện"],
    ["requests", "requests", "Bạn không có quyền xem đơn chấm công.", "0 đơn"],
  ] as const)("shows a denied %s source rather than an empty list", async (
    view, resource, warning, emptyText,
  ) => {
    list.mockResolvedValue({
      ok: true, data: {
        readable: { ...readable, [resource]: false },
        shifts: [], assignments: [], events: [], requests: [], periods: [],
      },
    });
    render(<AttendanceWorkspace appId="app-a" view={view} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(warning);
    expect(screen.queryByText(new RegExp(emptyText))).toBeNull();
  });

  it("separates shift creation from assignment creation", async () => {
    list.mockResolvedValue({
      ok: true, data: {
        readable,
        shifts: [{ id: "shift-a", name: "Ca sáng", startsAt: "2026-12-05T09:00:00Z",
          endsAt: "2026-12-05T17:00:00Z", timeZone: "Asia/Ho_Chi_Minh" }],
        assignments: [], events: [], requests: [], periods: [],
      },
    });
    const creator = render(<AttendanceWorkspace appId="app-a" view="shifts" canCreateShift />);
    await screen.findByText(/Ca sáng/);
    expect(screen.getByText("Tạo mẫu ca", { selector: "summary" })).toBeTruthy();
    expect(screen.queryByText("Phân ca", { selector: "summary" })).toBeNull();
    expect(employees).not.toHaveBeenCalled();
    creator.unmount();

    render(<AttendanceWorkspace appId="app-a" view="assignments" canAssignShift />);
    expect(await screen.findByText("Phân lịch", { selector: "summary" })).toBeTruthy();
    expect(screen.queryByText("Tạo mẫu ca", { selector: "summary" })).toBeNull();
    await waitFor(() => expect(employees).toHaveBeenCalledWith("app-a"));
  });

  it("ca qua đêm thì khóa giờ nghỉ và gửi trống; ca trong ngày kiểm tra giờ nghỉ trước khi gửi", async () => {
    list.mockResolvedValue({
      ok: true, data: { readable, shifts: [], assignments: [], events: [], requests: [], periods: [] },
    });
    createTemplate.mockResolvedValue({
      ok: true,
      data: { id: "tpl-night", name: "Ca đêm MẪU THỬ", startsAt: "18:00", endsAt: "06:00",
        timeZone: "Asia/Ho_Chi_Minh", breakStartsAt: null, breakEndsAt: null },
    });
    render(<AttendanceWorkspace appId="app-a" view="shifts" canCreateShift />);
    await screen.findByText("Tạo mẫu ca", { selector: "summary" });
    fireEvent.change(screen.getByLabelText("Tên mẫu ca"), { target: { value: "Ca đêm MẪU THỬ" } });
    fireEvent.change(screen.getByLabelText("Bắt đầu nghỉ"), { target: { value: "13:00" } });
    fireEvent.change(screen.getByLabelText("Kết thúc nghỉ"), { target: { value: "12:30" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Giờ nghỉ phải nằm trong giờ ca");
    expect(screen.getByRole("button", { name: "Lưu mẫu ca" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Giờ vào"), { target: { value: "18:00" } });
    fireEvent.change(screen.getByLabelText("Giờ ra"), { target: { value: "06:00" } });
    expect(screen.getByLabelText("Bắt đầu nghỉ")).toBeDisabled();
    expect(screen.getByText(/Ca qua đêm \(kết thúc ngày hôm sau\)/)).toBeTruthy();
    await userEvent.setup().click(screen.getByRole("button", { name: "Lưu mẫu ca" }));
    await waitFor(() => expect(createTemplate).toHaveBeenCalledWith("app-a", expect.objectContaining({
      startsAt: "18:00", endsAt: "06:00", breakStartsAt: null, breakEndsAt: null,
    })));
  });

  it("previews weekdays and requires confirmation before scheduling daily shifts", async () => {
    list.mockResolvedValue({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [], requests: [], periods: [],
    } });
    templates.mockResolvedValue({ ok: true, data: [{
      id: "template-a", name: "Ca hành chính", startsAt: "08:00",
      endsAt: "17:00", timeZone: "Asia/Ho_Chi_Minh",
      breakStartsAt: "12:00", breakEndsAt: "13:00",
    }] });
    employees.mockResolvedValue({ ok: true, data: [
      { id: "employee-a", employeeCode: "A", fullName: "Nhân viên A" },
    ] });
    scheduleTemplate.mockResolvedValue({ ok: true, data: { count: 4, assignments: [] } });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="assignments" canAssignShift />);
    await screen.findByRole("option", { name: /Ca hành chính/ });
    await user.click(screen.getByText("Phân lịch", { selector: "summary" }));
    await user.selectOptions(screen.getByLabelText("Mẫu ca"), "template-a");
    await user.selectOptions(screen.getByLabelText("Nhân viên"), "employee-a");
    await user.type(screen.getByLabelText("Từ ngày"), "2026-12-01");
    await user.type(screen.getByLabelText("Đến ngày"), "2026-12-07");
    expect(screen.getByLabelText("Thứ Hai")).toBeChecked();
    expect(screen.getByLabelText("Thứ Bảy")).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Phân lịch 5 ngày" })).toBeDisabled();
    await user.type(screen.getByLabelText(/Ngày loại trừ/), "2026-12-03");
    expect(screen.getByRole("button", { name: "Phân lịch 4 ngày" })).toBeDisabled();
    await user.click(screen.getByLabelText(/Tôi đã kiểm tra/));
    await user.click(screen.getByRole("button", { name: "Phân lịch 4 ngày" }));
    await waitFor(() => expect(scheduleTemplate).toHaveBeenCalledWith(
      "app-a", "template-a", {
        employee: { sourceAppId: "app-a", employeeId: "employee-a" },
        fromDate: "2026-12-01", toDate: "2026-12-07",
        weekdays: [1, 2, 3, 4, 5], excludedDates: ["2026-12-03"],
      },
    ));
  });

  it("shows period creation without requiring confirmation permission", async () => {
    list.mockResolvedValue({
      ok: true,
      data: { readable, shifts: [], assignments: [], events: [], requests: [], periods: [] },
    });
    render(<AttendanceWorkspace appId="app-a" view="periods" canCreatePeriod />);
    expect(await screen.findByText("Tạo kỳ công mới")).toBeTruthy();
    expect(screen.getByText("Tạo kỳ công mới").closest("details")).not.toHaveAttribute("open");
    await userEvent.setup().click(screen.getByText("Tạo kỳ công mới"));
    expect(screen.getByText("Tạo kỳ công mới").closest("details")).toHaveAttribute("open");
    expect(screen.getByRole("button", { name: "Tạo kỳ công" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Đối soát" })).toBeNull();
  });

  it("allows confirmation without review permission; API remains the exception gate", async () => {
    list.mockResolvedValue({
      ok: true,
      data: {
        readable,
        shifts: [], assignments: [], events: [], requests: [],
        periods: [{ id: "period-a", startsAt: "2026-01-01T00:00:00Z",
          endsAt: "2026-02-01T00:00:00Z", ruleVersion: "v1", latestRevision: 0 }],
      },
    });
    vi.mocked(confirmAttendancePeriod).mockResolvedValue({
      ok: false, status: 422, code: "UNRESOLVED_EXCEPTIONS",
      message: "Còn ngoại lệ cần xử lý.",
    });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="periods"
      canConfirmPeriod initialMonth="2026-01" initialPeriodId="period-a" />);
    await user.click(await screen.findByRole("button", { name: "Xác nhận bảng công" }));
    expect(confirmAttendancePeriod).toHaveBeenCalledWith("app-a", "period-a");
    expect(await screen.findByText("Còn ngoại lệ cần xử lý.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Đối soát" })).toBeNull();
  });

  it("shows the cutoff error while the reconciliation results are open", async () => {
    list.mockResolvedValue({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [], requests: [],
      periods: [{ id: "period-a", startsAt: "2026-12-01T00:00:00Z",
        endsAt: "2027-01-01T00:00:00Z", ruleVersion: "vn-office-v1", latestRevision: 0 }],
    } });
    vi.mocked(reviewAttendancePeriod).mockResolvedValue({
      ok: true, data: { lines: [], exceptions: [] },
    });
    vi.mocked(confirmAttendancePeriod).mockResolvedValue({
      ok: false, status: 409, code: "PERIOD_CUTOFF_PENDING",
      message: "Chưa qua hạn bổ sung công của kỳ nên chưa thể xác nhận kỳ công.",
    });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="periods"
      canReviewPeriod canConfirmPeriod initialMonth="2026-12" initialPeriodId="period-a" />);
    await user.click(await screen.findByRole("button", { name: "Đối soát" }));
    await user.click(screen.getByRole("button", { name: "Xác nhận bảng công" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Chưa qua hạn bổ sung công");
  });

  it("allows reconciliation without review permission with a reason and revision", async () => {
    list.mockResolvedValue({
      ok: true,
      data: {
        readable,
        shifts: [], assignments: [], events: [], requests: [],
        periods: [{ id: "period-a", startsAt: "2026-01-01T00:00:00Z",
          endsAt: "2026-02-01T00:00:00Z", ruleVersion: "v1", latestRevision: 2 }],
      },
    });
    vi.mocked(reconcileAttendancePeriod).mockResolvedValue({
      ok: true, data: { revision: 3, checksum: "checksum" },
    });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="periods"
      canReconcilePeriod initialMonth="2026-01" initialPeriodId="period-a" />);
    const button = await screen.findByRole("button", { name: "Lập phiên đối soát" });
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText("Lý do đối soát kỳ đã chốt"), "Nguồn bổ sung được duyệt");
    await user.click(button);
    expect(reconcileAttendancePeriod).toHaveBeenCalledWith("app-a", "period-a", {
      expectedRevision: 2, reason: "Nguồn bổ sung được duyệt",
    });
    expect(screen.queryByRole("button", { name: "Đối soát" })).toBeNull();
  });

  it("blocks a reviewer from confirming when the review has exceptions", async () => {
    list.mockResolvedValue({
      ok: true,
      data: {
        readable,
        shifts: [], assignments: [], events: [], requests: [],
        periods: [{ id: "period-a", startsAt: "2026-01-01T00:00:00Z",
          endsAt: "2026-02-01T00:00:00Z", ruleVersion: "v1", latestRevision: 0 }],
      },
    });
    vi.mocked(reviewAttendancePeriod).mockResolvedValue({
      ok: true, data: { lines: [], exceptions: [{
        code: "MISSING_OUT",
        employee: { sourceAppId: "app-a", employeeId: "employee-a" },
      }] },
    });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="periods"
      canReviewPeriod canConfirmPeriod initialMonth="2026-01" initialPeriodId="period-a" />);
    const confirm = await screen.findByRole("button", { name: "Xác nhận bảng công" });
    expect(confirm).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Đối soát" }));
    expect(await screen.findByRole("button", { name: "Kết quả đối soát (1 ngoại lệ)" })).toBeTruthy();
    expect(screen.getByText("Chưa thể xác nhận bảng công")).toBeTruthy();
    expect(screen.getByText("Chưa thể xác nhận bảng công").closest('[role="status"]')?.querySelector("svg"))
      .toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText(/Phút quan sát chưa quy đổi thành ngày công/).closest("p")?.querySelector("svg"))
      .toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("region", { name: "Ngoại lệ cần xử lý" })).toHaveTextContent("Thiếu giờ ra");
    const exception = screen.getByRole("list", { name: "Ngoại lệ" }).querySelector("li");
    expect(exception?.querySelector("strong")).toHaveTextContent("Thiếu giờ ra");
    expect(exception?.querySelector("strong + span")).toHaveTextContent("Nhân viên liên quan");
    expect(screen.getByRole("link", { name: "Xem sự kiện" })).toHaveAttribute("href", "/app/app-a/cham-cong/events");
    expect(screen.getByRole("link", { name: "Xem đơn chấm công" })).toHaveAttribute("href", "/app/app-a/cham-cong/requests");
    expect(confirm).toBeDisabled();
    expect(confirmAttendancePeriod).not.toHaveBeenCalled();
  });

  it("requires a reason to exclude a stray punch and re-reviews before confirmation", async () => {
    const employee = { sourceAppId: "hr-a", employeeId: "employee-a" };
    const event = {
      id: "event-a", employee, kind: "in" as const,
      eventAt: "2026-01-05T01:00:00Z", receivedAt: "2026-01-05T01:00:00Z",
      source: "web" as const, sourceKey: "source-a",
    };
    list.mockResolvedValue({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [event], requests: [],
      periods: [{ id: "period-a", startsAt: "2026-01-01T00:00:00Z",
        endsAt: "2026-02-01T00:00:00Z", ruleVersion: "v1", latestRevision: 0 }],
    } });
    vi.mocked(reviewAttendancePeriod)
      .mockResolvedValueOnce({ ok: true, data: {
        lines: [], exceptions: [{ code: "UNSCHEDULED", employee, eventId: event.id }],
      } })
      .mockResolvedValueOnce({ ok: true, data: {
        lines: [], exceptions: [], excludedEvents: [{
          event, decision: { id: "decision-a", eventId: event.id, action: "exclude",
            reason: "Lượt chấm nhầm ngoài ca", actorMembershipId: "manager-a",
            createdAt: "2026-01-06T00:00:00Z" },
        }],
      } });
    vi.mocked(decideAttendanceEvent).mockResolvedValue({
      ok: true, data: { eventId: event.id, action: "exclude" },
    });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="periods" canReviewPeriod canConfirmPeriod
      initialMonth="2026-01" initialPeriodId="period-a" />);
    await user.click(await screen.findByRole("button", { name: "Đối soát" }));
    expect(screen.getByRole("button", { name: "Xác nhận bảng công" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "bổ sung phân ca" }))
      .toHaveAttribute("href", "/app/app-a/cham-cong/assignments");
    const exclude = screen.getByRole("button", { name: "Loại trừ lượt chấm nhầm" });
    expect(exclude.parentElement).toContainElement(screen.getByRole("link", { name: "Xem sự kiện" }));
    expect(exclude.parentElement).toContainElement(screen.getByRole("link", { name: "Xem đơn chấm công" }));
    await user.click(exclude);
    const submit = screen.getByRole("button", { name: "Xác nhận loại trừ" });
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText(/Lý do loại trừ/), "Lượt chấm nhầm ngoài ca");
    await user.click(submit);
    expect(decideAttendanceEvent).toHaveBeenCalledWith(
      "app-a", "period-a", "event-a", "exclude", "Lượt chấm nhầm ngoài ca",
    );
    expect(await screen.findByRole("region", { name: "Lượt chấm đã loại trừ" }))
      .toHaveTextContent("Lượt chấm nhầm ngoài ca");
    expect(screen.getByRole("button", { name: "Xác nhận bảng công" })).toBeEnabled();
  });

  it("shows a paged timesheet and checks source detail permissions separately", async () => {
    list.mockResolvedValue({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [], requests: [],
      periods: [{ id: "period-a", startsAt: "2026-01-01T00:00:00Z",
        endsAt: "2026-02-01T00:00:00Z", ruleVersion: "v1", latestRevision: 0 }],
    } });
    timesheetPage.mockResolvedValue({ ok: true, data: {
      items: [{
        assignment: { id: "assignment-a", shiftId: "shift-a",
          employee: { sourceAppId: "hr-a", employeeId: "employee-a" },
          startsAt: "2026-01-05T01:00:00Z", endsAt: "2026-01-05T09:00:00Z" },
        line: { assignmentId: "assignment-a",
          employee: { sourceAppId: "hr-a", employeeId: "employee-a" },
          eventIds: ["event-a"], approvedRequestIds: [], observedMinutes: 480 },
        exceptions: [],
      }], nextOffset: null, ruleVersion: "v1", sourceComplete: true,
    } });
    eventDetail.mockResolvedValue({ ok: false, status: 403, code: "FORBIDDEN",
      message: "Bạn không có quyền xem sự kiện." });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="periods" canReviewPeriod
      initialMonth="2026-01" initialPeriodId="period-a" />);
    await user.click(await screen.findByRole("button", { name: "Xem bảng công chi tiết" }));
    expect(await screen.findByText("480")).toBeTruthy();
    const pagination = screen.getByRole("navigation", { name: "Phân trang bảng công chi tiết" });
    expect(pagination).toHaveTextContent("Trang 1");
    expect(within(pagination).getByRole("button", { name: /Trang trước/ })).toBeDisabled();
    expect(within(pagination).getByRole("button", { name: /Trang sau/ })).toBeDisabled();
    expect(screen.getByRole("note")).toHaveTextContent("Phút quan sát chưa phải công được công nhận.");
    expect(timesheetPage).toHaveBeenCalledWith("app-a", "period-a", 0);
    await user.click(screen.getByText("Xem nguồn"));
    const sourceButton = screen.getByRole("button", { name: "Xem sự kiện 1" });
    await user.click(sourceButton);
    expect(await screen.findByText("Bạn không có quyền xem sự kiện.")).toBeTruthy();
    expect(sourceButton.parentElement?.querySelector('[role="status"]'))
      .toHaveTextContent("Bạn không có quyền xem sự kiện.");
    expect(eventDetail).toHaveBeenCalledWith("app-a", "event-a", "all");
  });

  it("shows an employee × day matrix with adjustment evidence and per-employee totals", async () => {
    const employee = { sourceAppId: "hr-a", employeeId: "employee-a" };
    list.mockResolvedValue({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [], requests: [],
      periods: [{ id: "period-a", startsAt: "2026-01-01T00:00:00Z",
        endsAt: "2026-01-03T00:00:00Z", ruleVersion: "v1", latestRevision: 0 }],
    } });
    const item = {
      assignment: { id: "assignment-a", shiftId: "shift-a", employee,
        startsAt: "2026-01-02T01:00:00Z", endsAt: "2026-01-02T10:00:00Z" },
      line: { assignmentId: "assignment-a", employee, eventIds: ["event-a"],
        approvedRequestIds: ["request-a"], observedMinutes: 0, adjustedMinutes: 540,
        adjustmentIds: ["adjustment-a"] },
      exceptions: [],
      adjustments: [{ id: "adjustment-a", assignmentId: "assignment-a", kind: "out" as const,
        eventAt: "2026-01-02T10:00:00Z", evidence: "Camera cổng ra", reason: "Quên chấm ra ca",
        requestVersion: 3, approvedByMembershipId: "manager" }],
    };
    timesheetMatrix.mockResolvedValue({ ok: true, data: {
      days: ["2026-01-01", "2026-01-02"],
      rows: [{ employee, cells: [
        { date: "2026-01-01", status: "no_shift", shifts: [] },
        { date: "2026-01-02", status: "ok", shifts: [item] },
      ], totals: { shiftCount: 1, observedMinutes: 0, adjustedMinutes: 540, exceptionCount: 0 } }],
      nextOffset: null, ruleVersion: "v1", timeZone: "UTC", sourceComplete: true,
    } });
    vi.mocked(reviewAttendancePeriod).mockResolvedValue({ ok: true, data: {
      lines: [item.line], exceptions: [],
      summary: { lineCount: 1, observedMinutes: 0, adjustedMinutes: 540, exceptionCount: 0,
        ruleVersion: "v1", employees: [{ employee, shiftCount: 1, observedMinutes: 0,
          adjustedMinutes: 540, exceptionCount: 0 }] },
    } });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="periods" canReviewPeriod
      initialMonth="2026-01" initialPeriodId="period-a" />);
    const matrix = await screen.findByRole("table", { name: "Ma trận bảng công" });
    const notes = screen.getByRole("note", { name: "Cách đọc ma trận" });
    expect(notes).toHaveTextContent("Chú giải");
    expect(notes).toHaveTextContent("Cuộn ngang trong bảng");
    expect(notes).toHaveTextContent("Chưa quy đổi thành ngày công hoặc tiền lương");
    expect(matrix.closest('[role="region"]')).toHaveAttribute("aria-label", "Bảng ma trận cuộn ngang");
    expect(matrix.closest('[role="region"]')).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("navigation", { name: "Phân trang ma trận bảng công" }))
      .toHaveTextContent("Trang 1");
    expect(screen.getByRole("button", { name: "Xem ma trận nhân viên × ngày" })).toHaveAttribute("aria-current", "page");
    expect(timesheetMatrix).toHaveBeenCalledWith("app-a", "period-a", 0);
    expect(matrix.textContent).toContain("–");
    await user.click(screen.getByText("0 → 540"));
    const detail = screen.getByRole("complementary", { name: "Chi tiết ô bảng công" });
    expect(within(detail).getByText("Ngày 02/01/2026")).toBeTruthy();
    expect(within(detail).getByRole("heading", { name: "Nguồn đối soát" })).toBeTruthy();
    expect(within(detail).getByRole("button", { name: "Xem sự kiện 1" })).toBeTruthy();
    expect(screen.getByText(/Camera cổng ra/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Đối soát" }));
    const totals = await screen.findByRole("region", { name: "Tổng hợp theo nhân viên" });
    expect(totals.textContent).toContain("540");
    expect(screen.queryByRole("table", { name: "Tổng hợp theo nhân viên" })).toBeNull();
  });

  it("keeps the employee summary as a table when a period has several employees", async () => {
    list.mockResolvedValue({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [], requests: [],
      periods: [{ id: "period-a", startsAt: "2026-01-01T00:00:00Z",
        endsAt: "2026-02-01T00:00:00Z", ruleVersion: "v1", latestRevision: 0 }],
    } });
    vi.mocked(reviewAttendancePeriod).mockResolvedValue({ ok: true, data: {
      lines: [], exceptions: [],
      summary: { lineCount: 2, observedMinutes: 960, adjustedMinutes: null,
        exceptionCount: 0, ruleVersion: "v1", employees: [
          { employee: { sourceAppId: "app-a", employeeId: "employee-a" },
            shiftCount: 1, observedMinutes: 480, adjustedMinutes: null, exceptionCount: 0 },
          { employee: { sourceAppId: "app-a", employeeId: "employee-b" },
            shiftCount: 1, observedMinutes: 480, adjustedMinutes: null, exceptionCount: 0 },
        ] },
    } });
    render(<AttendanceWorkspace appId="app-a" view="periods" canReviewPeriod
      initialMonth="2026-01" initialPeriodId="period-a" />);
    await userEvent.setup().click(await screen.findByRole("button", { name: "Đối soát" }));

    const table = await screen.findByRole("table", { name: "Tổng hợp theo nhân viên" });
    expect(table.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(screen.getByLabelText("Tổng hợp toàn kỳ")).toHaveTextContent("960");
  });

  it("shows a compact notice when the matrix cannot be loaded", async () => {
    list.mockResolvedValue({ ok: true, data: {
      readable, shifts: [], assignments: [], events: [], requests: [],
      periods: [{ id: "period-a", startsAt: "2026-01-01T00:00:00Z",
        endsAt: "2026-02-01T00:00:00Z", ruleVersion: "v1", latestRevision: 0 }],
    } });
    timesheetMatrix.mockResolvedValue({
      ok: false, status: 403, code: "FORBIDDEN", message: "Không tìm thấy dữ liệu được phép xem.",
    });
    render(<AttendanceWorkspace appId="app-a" view="periods" canReviewPeriod
      initialMonth="2026-01" initialPeriodId="period-a" />);

    const notice = await screen.findByRole("alert");
    expect(notice).toHaveTextContent("Không tìm thấy dữ liệu được phép xem.");
    expect(notice.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("renders exception cells in matrix without forbidden emoji symbols", async () => {
    list.mockResolvedValue({
      ok: true,
      data: {
        readable,
        shifts: [],
        assignments: [],
        events: [],
        requests: [],
        periods: [{
          id: "period-a",
          startsAt: "2026-01-01T00:00:00+07:00",
          endsAt: "2026-02-01T00:00:00+07:00",
          ruleVersion: "vn-office-v1",
          latestRevision: 0,
        }],
      },
    });
    timesheetMatrix.mockResolvedValue({
      ok: true,
      data: {
        ruleVersion: "vn-office-v1",
        days: ["2026-01-02"],
        timeZone: "UTC",
        sourceComplete: true,
        nextOffset: null,
        rows: [{
          employee: { sourceAppId: "app-a", employeeId: "emp-1" },
          cells: [{
            date: "2026-01-02",
            status: "exception",
            shifts: [{
              assignment: {
                id: "assign-1",
                shiftId: "shift-1",
                employee: { sourceAppId: "app-a", employeeId: "emp-1" },
                startsAt: "2026-01-02T01:00:00Z",
                endsAt: "2026-01-02T10:00:00Z",
              },
              line: {
                assignmentId: "assign-1",
                employee: { sourceAppId: "app-a", employeeId: "emp-1" },
                eventIds: [],
                approvedRequestIds: [],
                observedMinutes: 0,
              },
              exceptions: [{ code: "MISSING_IN", employee: { sourceAppId: "app-a", employeeId: "emp-1" } }],
              adjustments: [],
            }],
          }],
          totals: {
            shiftCount: 1,
            observedMinutes: 0,
            adjustedMinutes: null,
            exceptionCount: 1,
          },
        }],
      },
    });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="periods" canReviewPeriod
      initialMonth="2026-01" initialPeriodId="period-a" />);
    await user.click(await screen.findByRole("button", { name: "Xem ma trận nhân viên × ngày" }));
    const matrix = await screen.findByRole("table", { name: "Ma trận bảng công" });
    expect(matrix.textContent).not.toContain("⚠");
    expect(screen.getByLabelText("Còn ngoại lệ")).toBeTruthy();
  });

  it("displays employee code and full name in period matrix when employee directory is readable", async () => {
    list.mockResolvedValue({
      ok: true,
      data: {
        readable,
        shifts: [],
        assignments: [],
        events: [],
        requests: [],
        periods: [{
          id: "period-a",
          startsAt: "2026-01-01T00:00:00+07:00",
          endsAt: "2026-02-01T00:00:00+07:00",
          ruleVersion: "vn-office-v1",
          latestRevision: 0,
        }],
      },
    });
    employees.mockResolvedValue({
      ok: true,
      data: [{ id: "emp-1", employeeCode: "NV01", fullName: "Nguyễn Văn An MẪU THỬ" }],
    });
    timesheetMatrix.mockResolvedValue({
      ok: true,
      data: {
        ruleVersion: "vn-office-v1",
        days: ["2026-01-02"],
        timeZone: "UTC",
        sourceComplete: true,
        nextOffset: null,
        rows: [{
          employee: { sourceAppId: "app-a", employeeId: "emp-1" },
          cells: [{ date: "2026-01-02", status: "no_shift", shifts: [] }],
          totals: { shiftCount: 0, observedMinutes: 0, adjustedMinutes: null, exceptionCount: 0 },
        }],
      },
    });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="periods" canReviewPeriod
      initialMonth="2026-01" initialPeriodId="period-a" />);
    await user.click(await screen.findByRole("button", { name: "Xem ma trận nhân viên × ngày" }));
    const matrix = await screen.findByRole("table", { name: "Ma trận bảng công" });
    expect(matrix.textContent).toContain("NV01 · Nguyễn Văn An MẪU THỬ");
  });

  it("selects an HR employee and assigns without asking for app or employee UUIDs", async () => {
    list.mockResolvedValue({
      ok: true,
      data: {
        readable,
        shifts: [{
          id: "shift-a",
          name: "Ca sáng",
          startsAt: "2026-12-05T09:00:00Z",
          endsAt: "2026-12-05T17:00:00Z",
          timeZone: "Asia/Ho_Chi_Minh",
        }],
        assignments: [],
        events: [],
        requests: [],
        periods: [],
      },
    });
    employees.mockResolvedValue({
      ok: true,
      data: [{ id: "employee-a", employeeCode: "NV001", fullName: "Nguyễn Văn A" }],
    });
    assign.mockResolvedValue({ ok: true, data: {} as never });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="assignments" canAssignShift />);
    await user.click(await screen.findByText("Phân lịch", { selector: "summary" }));
    await screen.findByRole("option", { name: "NV001 · Nguyễn Văn A" });
    expect(screen.queryByLabelText(/App nhân viên/)).toBeNull();
    await user.selectOptions(screen.getByLabelText("Ca có sẵn"), "shift-a");
    await user.selectOptions(screen.getByLabelText("Nhân viên"), "employee-a");
    await user.click(screen.getByRole("button", { name: "Gán ca đơn lẻ cho nhân viên đã chọn" }));
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith("app-a", "shift-a", {
        sourceAppId: "app-a",
        employeeId: "employee-a",
      }),
    );
  });

  it("shows only the authorized inbox and sends the current lock version", async () => {
    list.mockResolvedValue({
      ok: true,
      data: {
        readable,
        shifts: [],
        assignments: [],
        events: [],
        requests: [],
        periods: [],
      },
    });
    inbox.mockResolvedValue({
      ok: true,
      data: [
        {
          id: "request-a",
          employee: { sourceAppId: "source-a", employeeId: "employee-a" },
          type: "leave",
          status: "submitted",
          startsAt: "2026-12-01T00:00:00Z",
          endsAt: "2026-12-02T00:00:00Z",
          createdByMembershipId: "member-a",
          approverMembershipId: "approver-a",
          lockVersion: 2,
        },
      ],
    });
    decide.mockResolvedValue({ ok: true, data: {} as never });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" canApprove />);
    expect(await screen.findByText(/Nhân viên liên quan/)).toBeTruthy();
    expect(screen.queryByText(/employee-a/)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Phê duyệt" }));
    expect(decide).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Xác nhận duyệt" }));
    expect(decide).toHaveBeenCalledWith("app-a", "request-a", "approve", 2);
  });

  it("requires a reason before rejecting an inbox request", async () => {
    inbox.mockResolvedValue({ ok: true, data: [{
      id: "request-a", employee: { sourceAppId: "source-a", employeeId: "employee-a" },
      type: "leave", status: "submitted", startsAt: "2026-12-01T00:00:00Z",
      endsAt: "2026-12-02T00:00:00Z", reason: "Việc gia đình",
      createdByMembershipId: "member-a", approverMembershipId: "approver-a", lockVersion: 2,
    }] });
    decide.mockResolvedValue({ ok: true, data: {} as never });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="approvals" canApprove />);
    expect(await screen.findByText("Lý do: Việc gia đình")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Từ chối" }));
    expect(screen.getByRole("button", { name: "Xác nhận từ chối" })).toBeDisabled();
    await user.type(screen.getByLabelText("Lý do từ chối"), "Không đủ ngày phép");
    await user.click(screen.getByRole("button", { name: "Xác nhận từ chối" }));
    expect(decide).toHaveBeenCalledWith("app-a", "request-a", "reject", 2, "Không đủ ngày phép");
  });

  it.each([
    ["shifts", "Ca làm việc", "Ca làm việc"],
    ["assignments", "Phân ca", "Phân ca"],
    ["events", "Bảng chấm công", "Sự kiện chấm công"],
    ["requests", "Đơn chấm công", "Đơn chấm công"],
    ["approvals", "Việc cần duyệt", "Hộp việc duyệt"],
    ["periods", "Kỳ công", "Kỳ công và đối soát"],
  ] as const)(
    "opens the dedicated %s attendance view",
    async (view, title, heading) => {
      list.mockResolvedValue({
        ok: true,
        data: {
          readable,
          shifts: [],
          assignments: [],
          events: [],
          requests: [],
          periods: [],
        },
      });
      render(<AttendanceWorkspace appId="app-a" view={view} />);

      expect(
        await screen.findByRole("heading", { level: 1, name: title }),
      ).toBeTruthy();
      expect(
        screen.getByRole("heading", { level: 2, name: heading }),
      ).toBeTruthy();
    },
  );

  it("loads only the authorized inbox for an approver without attendance read access", async () => {
    inbox.mockResolvedValue({ ok: true, data: [{
      id: "request-a", employee: { sourceAppId: "source-a", employeeId: "employee-a" },
      type: "leave", status: "submitted", startsAt: "2026-12-01T00:00:00Z",
      endsAt: "2026-12-02T00:00:00Z", createdByMembershipId: "member-a",
      approverMembershipId: "approver-a", lockVersion: 1,
    }] });
    render(<AttendanceWorkspace appId="app-a" view="approvals" canApprove />);
    expect(await screen.findByText(/Nhân viên liên quan/)).toBeTruthy();
    expect(screen.queryByText(/employee-a/)).toBeNull();
    expect(list).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "Đơn chấm công" })).toBeNull();
  });

  it("does not expose approval controls without inbox permission", async () => {
    list.mockResolvedValue({
      ok: true,
      data: {
        readable,
        shifts: [],
        assignments: [],
        events: [],
        requests: [],
        periods: [],
      },
    });
    render(<AttendanceWorkspace appId="app-a" />);
    await screen.findByText(/Chưa có ca/);
    expect(screen.queryByText("Hộp việc duyệt")).toBeNull();
    expect(inbox).not.toHaveBeenCalled();
  });

  it("shows a truthful empty state without an employee login", async () => {
    list.mockResolvedValue({
      ok: true,
      data: {
        readable,
        shifts: [],
        assignments: [],
        events: [],
        requests: [],
        periods: [],
      },
    });
    render(<AttendanceWorkspace appId="app-a" />);
    expect(await screen.findByText(/Chưa có ca/)).toBeTruthy();
    expect(screen.getByText(/Chưa có hồ sơ nhân viên/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Chấm vào" })).toBeNull();
  });

  it("drops cached personnel data after a revoked grant", async () => {
    list.mockResolvedValueOnce({
      ok: true,
      data: {
        readable,
        shifts: [
          {
            id: "shift-a",
            name: "Ca sáng",
            startsAt: "2026-12-05T09:00:00Z",
            endsAt: "2026-12-05T17:00:00Z",
            timeZone: "Asia/Ho_Chi_Minh",
          },
        ],
        assignments: [],
        events: [],
        requests: [],
        periods: [],
      },
    });
    list.mockResolvedValueOnce({
      ok: false,
      status: 403,
      code: "SHARE_REVOKED",
      message: "Bạn không có quyền xem dữ liệu.",
    });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" />);
    expect(await screen.findByText(/Ca sáng/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Tải lại" }));
    await waitFor(() => {
      expect(screen.queryByText(/Ca sáng/)).toBeNull();
      expect(screen.getByText("Bạn không có quyền xem dữ liệu.")).toBeTruthy();
    });
  });

  it("unmounts employee selection and request forms when attendance access is revoked", async () => {
    list.mockResolvedValueOnce({ ok: true, data: {
      readable,
      shifts: [{ id: "shift-a", name: "Ca sáng", startsAt: "2026-12-05T09:00:00Z",
        endsAt: "2026-12-05T17:00:00Z", timeZone: "Asia/Ho_Chi_Minh" }],
      assignments: [], events: [], requests: [], periods: [],
    } });
    list.mockResolvedValueOnce({ ok: false, status: 403,
      code: "SHARE_REVOKED", message: "Bạn không có quyền xem dữ liệu." });
    employees.mockResolvedValue({ ok: true, data: [
      { id: "employee-a", employeeCode: "NV001", fullName: "Nguyễn Văn A" },
    ] });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="assignments" canAssignShift />);
    await user.click(await screen.findByText("Phân lịch", { selector: "summary" }));
    expect(await screen.findByRole("option", { name: "NV001 · Nguyễn Văn A" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Tải lại" }));
    await waitFor(() => {
      expect(screen.queryByRole("option", { name: "NV001 · Nguyễn Văn A" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Phân ca" })).toBeNull();
    });
  });

  it("shows the evidence behind a period review without calling it payroll", async () => {
    const period = {
      id: "period-a", startsAt: "2026-12-01T00:00:00Z",
      endsAt: "2027-01-01T00:00:00Z", ruleVersion: "v1", latestRevision: 1,
    };
    list.mockResolvedValue({
      ok: true,
      data: {
        readable,
        shifts: [], assignments: [], periods: [period],
        events: [{ id: "event-a", employee: { sourceAppId: "app-a", employeeId: "employee-a" },
          kind: "in", eventAt: "2026-12-02T01:00:00Z", receivedAt: "2026-12-02T01:01:00Z",
          source: "web", sourceKey: "event-a-key" }],
        requests: [],
      },
    });
    vi.mocked(reviewAttendancePeriod).mockResolvedValue({
      ok: true,
      data: { exceptions: [], lines: [{
        assignmentId: "assignment-a", employee: { sourceAppId: "app-a", employeeId: "employee-a" },
        observedMinutes: 480, eventIds: ["event-a"], approvedRequestIds: [],
      }] },
    });
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId="app-a" view="periods"
      canReviewPeriod canReconcilePeriod canOpenPayroll />);
    await user.selectOptions(await screen.findByLabelText("Kỳ công"), "period-a");
    expect(screen.getByRole("link", { name: /Xem kỳ lương/ }))
      .toHaveAttribute("href", "/app/app-a/tien-luong?tab=periods");
    await user.click(screen.getByRole("button", { name: "Đối soát" }));
    expect(await screen.findByText(/480 phút quan sát/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Lập phiên đối soát" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Xác nhận bảng công" })).toBeNull();
    await user.click(screen.getByText(/480 phút quan sát/));
    expect(screen.getByText(/Sự kiện 1: Vào ca lúc/)).toBeTruthy();
    expect(screen.queryByText(/event-a/)).toBeNull();
    expect(screen.queryByText(/assignment-a/)).toBeNull();
    expect(screen.getByText(/Quy tắc: Phiên bản 1/)).toBeTruthy();
  });
});
