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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AttendanceWorkspace from "./AttendanceWorkspace";
import { listShiftTemplates, createShiftTemplate, scheduleShiftTemplate } from "@/lib/attendance/scheduling-actions";
import {
  assignAttendanceShift,
  decideAttendanceRequest,
  listAttendance,
  listAttendanceApprovalInbox,
  listAttendanceEmployees,
  reviewAttendancePeriod,
  confirmAttendancePeriod,
  reconcileAttendancePeriod,
} from "@/lib/attendance/actions";

vi.mock("@/lib/attendance/actions", () => ({
  listAttendanceEmployees: vi.fn().mockResolvedValue({ ok: true, data: [] }),
  listAttendance: vi.fn(),
  listAttendanceApprovalInbox: vi.fn(),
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
  listShiftTemplates: vi.fn(),
  createShiftTemplate: vi.fn(),
  scheduleShiftTemplate: vi.fn(),
}));

const list = vi.mocked(listAttendance);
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
    expect(await screen.findByRole("button", { name: "Tạo kỳ công" })).toBeTruthy();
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
    expect(await screen.findByText(/1 ngoại lệ/)).toBeTruthy();
    expect(confirm).toBeDisabled();
    expect(confirmAttendancePeriod).not.toHaveBeenCalled();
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
    await user.click(screen.getByRole("button", { name: "Duyệt đơn" }));
    expect(decide).toHaveBeenCalledWith("app-a", "request-a", "approve", 2);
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
          kind: "in", eventAt: "2026-12-02T01:00:00Z", receivedAt: "2026-12-02T01:01:00Z" }],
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
    expect(await screen.findByText(/480 phút ghi nhận/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Lập phiên đối soát" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Xác nhận bảng công" })).toBeNull();
    await user.click(screen.getByText(/480 phút ghi nhận/));
    expect(screen.getByText(/Sự kiện 1: Vào ca lúc/)).toBeTruthy();
    expect(screen.queryByText(/event-a/)).toBeNull();
    expect(screen.queryByText(/assignment-a/)).toBeNull();
    expect(screen.getByText(/Quy tắc: Phiên bản 1/)).toBeTruthy();
  });
});
