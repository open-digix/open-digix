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

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AttendanceTasks from "./AttendanceTasks";
import {
  decideAttendanceRequest,
  listAttendanceApprovalInbox,
} from "@/lib/attendance/actions";

vi.mock("@/lib/attendance/actions", () => ({
  decideAttendanceRequest: vi.fn(),
  listAttendanceApprovalInbox: vi.fn(),
}));

const inbox = vi.mocked(listAttendanceApprovalInbox);
const decide = vi.mocked(decideAttendanceRequest);
const request = {
  id: "request-a",
  employee: { sourceAppId: "source-a", employeeId: "employee-a" },
  type: "leave" as const,
  status: "submitted" as const,
  startsAt: "2026-12-01T00:00:00Z",
  endsAt: "2026-12-02T00:00:00Z",
  createdByMembershipId: "member-a",
  approverMembershipId: "approver-a",
  lockVersion: 2,
};

describe("AttendanceTasks", () => {
  beforeEach(() => {
    inbox.mockReset();
    decide.mockReset();
  });

  it("loads the API-scoped inbox and requires a reason for rejection", async () => {
    inbox.mockResolvedValue({ ok: true, data: [request] });
    decide.mockResolvedValue({ ok: true, data: {} as never });
    const user = userEvent.setup();
    render(<AttendanceTasks appId="app-a" />);
    expect(await screen.findByText(/Nhân viên liên quan/)).toBeTruthy();
    expect(screen.queryByText(/employee-a/)).toBeNull();
    const reject = screen.getByRole("button", { name: "Từ chối đơn" });
    expect((reject as HTMLButtonElement).disabled).toBe(true);
    await user.type(
      screen.getByRole("textbox", { name: "Lý do từ chối" }),
      "Sai ngày",
    );
    await user.click(reject);
    expect(decide).toHaveBeenCalledWith(
      "app-a",
      "request-a",
      "reject",
      2,
      "Sai ngày",
    );
    await waitFor(() => expect(inbox).toHaveBeenCalledTimes(2));
  });

  it("fails closed on denied inbox and does not query in preview", async () => {
    inbox.mockResolvedValue({
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: "Không có quyền.",
    });
    const { rerender } = render(<AttendanceTasks appId="app-a" />);
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Không có quyền.",
    );
    expect(screen.queryByRole("button", { name: "Duyệt đơn" })).toBeNull();
    inbox.mockClear();
    rerender(<AttendanceTasks appId="app-a" readOnlyPreview />);
    expect(screen.getByText(/chỉ khả dụng/)).toBeTruthy();
    expect(inbox).not.toHaveBeenCalled();
  });
});
