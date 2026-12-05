import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AttendanceWorkspace from "./AttendanceWorkspace";
import { listAttendance } from "@/lib/attendance/actions";

vi.mock("@/lib/attendance/actions", () => ({
  listAttendance: vi.fn(),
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

describe("AttendanceWorkspace", () => {
  beforeEach(() => {
    list.mockReset();
  });

  it("shows a truthful empty state without an employee login", async () => {
    list.mockResolvedValue({
      ok: true,
      data: { shifts: [], assignments: [], events: [], requests: [], periods: [] },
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
        shifts: [{
          id: "shift-a",
          name: "Ca sáng",
          startsAt: "2026-12-05T09:00:00Z",
          endsAt: "2026-12-05T17:00:00Z",
          timeZone: "Asia/Ho_Chi_Minh",
        }],
        assignments: [], events: [], requests: [], periods: [],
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
