import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AttendanceWorkspace from "./AttendanceWorkspace";
import {
  assignAttendanceShift,
  decideAttendanceRequest,
  listAttendance,
  listAttendanceApprovalInbox,
  listAttendanceEmployees,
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
}));

const list = vi.mocked(listAttendance);
const inbox = vi.mocked(listAttendanceApprovalInbox);
const decide = vi.mocked(decideAttendanceRequest);
const employees = vi.mocked(listAttendanceEmployees);
const assign = vi.mocked(assignAttendanceShift);

describe("AttendanceWorkspace", () => {
  beforeEach(() => {
    list.mockReset();
    inbox.mockReset();
    decide.mockReset();
    employees.mockReset();
    employees.mockResolvedValue({ ok: true, data: [] });
    assign.mockReset();
  });

  it("selects an HR employee and assigns without asking for app or employee UUIDs", async () => {
    list.mockResolvedValue({
      ok: true,
      data: {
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
    render(<AttendanceWorkspace appId="app-a" view="assignments" canManage />);
    await user.click(await screen.findByText("Tạo ca và phân ca"));
    await screen.findByRole("option", { name: "NV001 · Nguyễn Văn A" });
    expect(screen.queryByLabelText(/App nhân viên/)).toBeNull();
    await user.selectOptions(screen.getByLabelText("Ca"), "shift-a");
    await user.selectOptions(screen.getByLabelText("Nhân viên"), "employee-a");
    await user.click(screen.getByRole("button", { name: "Phân ca" }));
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
    expect(await screen.findByText(/employee-a/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Duyệt đơn" }));
    expect(decide).toHaveBeenCalledWith("app-a", "request-a", "approve", 2);
  });

  it.each([
    ["shifts", "Ca làm việc", "Ca làm việc"],
    ["assignments", "Phân ca", "Phân ca"],
    ["events", "Bảng chấm công", "Sự kiện chấm công"],
    ["requests", "Đơn chấm công", "Đơn chấm công"],
    ["periods", "Kỳ công", "Kỳ công và đối soát"],
  ] as const)(
    "opens the dedicated %s attendance view",
    async (view, title, heading) => {
      list.mockResolvedValue({
        ok: true,
        data: {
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

  it("does not expose approval controls without inbox permission", async () => {
    list.mockResolvedValue({
      ok: true,
      data: {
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
});
