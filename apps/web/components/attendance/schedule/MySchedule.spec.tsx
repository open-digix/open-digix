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

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MySchedule from "./MySchedule";
import AttendanceSchedule from "./AttendanceSchedule";
import {
  listMySchedule,
  listSchedule,
  listScheduleTeams,
  listShiftTemplates,
} from "@/lib/attendance/schedule/actions";
import {
  FIXTURE_APP_ID,
  FIXTURE_EMPLOYEES,
  FIXTURE_SHIFTS,
} from "@/lib/attendance/schedule/fixtures";

const replace = vi.fn();
let search = "";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/app/x/cham-cong/lich-ca",
  useSearchParams: () => new URLSearchParams(search),
}));

vi.mock("@/lib/attendance/schedule/actions", () => ({
  listMySchedule: vi.fn(),
  listSchedule: vi.fn(),
  listScheduleTeams: vi.fn(),
  listShiftTemplates: vi.fn(),
  previewSchedule: vi.fn(),
  applySchedule: vi.fn(),
  getDailyShift: vi
    .fn()
    .mockResolvedValue({
      ok: false,
      status: 404,
      code: "X",
      message: "Không tìm thấy lịch ca được phép xem.",
    }),
}));

const mine = vi.mocked(listMySchedule);
const team = vi.mocked(listSchedule);
const assignedTeams = vi.mocked(listScheduleTeams);
const templates = vi.mocked(listShiftTemplates);

describe("MySchedule — lịch của tôi", () => {
  beforeEach(() => mine.mockReset());

  it("mặc định là lịch tháng dạng ô T2–CN, đánh dấu hôm nay, chỉ gọi API /me", async () => {
    mine.mockResolvedValue({
      ok: true,
      data: { items: FIXTURE_SHIFTS.slice(0, 2) },
    });
    render(<MySchedule appId={FIXTURE_APP_ID} today="2026-12-09" />);
    const calendar = await screen.findByRole("table", { name: "Lịch tháng 12/2026" });
    const navigation = screen.getByRole("group", { name: "Điều hướng lịch" });
    expect(within(navigation).getByText("Tháng 12 năm 2026")).toBeInTheDocument();
    expect(within(navigation).getByText("12/2026")).toBeInTheDocument();
    expect(mine).toHaveBeenCalledWith(FIXTURE_APP_ID, "2026-12-01", "2026-12-31");
    // Tháng 12/2026 bắt đầu thứ Ba: 5 tuần, cột đầu là T2.
    expect(within(calendar).getAllByRole("columnheader").map((th) => th.textContent)).toEqual([
      "T2", "T3", "T4", "T5", "T6", "T7", "CN",
    ]);
    expect(within(calendar).getAllByRole("row")).toHaveLength(6);
    expect(within(calendar).getAllByRole("button")).toHaveLength(31);
    expect(screen.getByRole("button", { name: /^T4 09\/12/ })).toHaveAttribute("aria-current", "date");
    expect(screen.getByRole("button", { name: /^T3 01\/12: 08:00–17:00/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^T5 03\/12: không có ca/ })).toBeInTheDocument();
  });

  it("bấm vào ngày để xem ca; đơn liên quan hiện bằng tiếng Việt", async () => {
    const withRequest = {
      ...FIXTURE_SHIFTS[0],
      relatedRequests: [{ id: "req-1", type: "leave", status: "submitted" }],
    } as (typeof FIXTURE_SHIFTS)[number];
    mine.mockResolvedValue({ ok: true, data: { items: [withRequest] } });
    render(<MySchedule appId={FIXTURE_APP_ID} today="2026-12-09" />);
    const day = await screen.findByRole("button", { name: /^T3 01\/12/ });
    expect(within(day).getByText("Có đơn")).toBeInTheDocument();
    await userEvent.setup().click(day);
    expect(day).toHaveAttribute("aria-pressed", "true");
    const detail = screen.getByRole("region", { name: "Ca ngày T3 01/12" });
    expect(within(detail).getByRole("link", { name: /Nghỉ phép.*Chờ duyệt/ })).toHaveAttribute(
      "href",
      `/app/${FIXTURE_APP_ID}/cham-cong/requests`,
    );
    expect(detail).not.toHaveTextContent(/leave|submitted/);
    expect(screen.getByRole("link", { name: "Xem bảng chấm công →" })).toHaveAttribute(
      "href",
      `/app/${FIXTURE_APP_ID}/cham-cong/events`,
    );
    expect(screen.getByRole("link", { name: "Xem đơn chấm công →" })).toHaveAttribute(
      "href",
      `/app/${FIXTURE_APP_ID}/cham-cong/requests`,
    );
  });

  it("chuyển sang xem tuần và báo rỗng", async () => {
    mine.mockResolvedValue({ ok: true, data: { items: [] } });
    render(<MySchedule appId={FIXTURE_APP_ID} today="2026-12-09" />);
    await userEvent.setup().click(screen.getByText("Tuần"));
    expect(await screen.findByText(/chưa có ca nào/)).toBeInTheDocument();
    expect(mine).toHaveBeenLastCalledWith(
      FIXTURE_APP_ID,
      "2026-12-07",
      "2026-12-13",
    );
  });
});

describe("AttendanceSchedule — lịch của đội", () => {
  beforeEach(() => {
    team.mockReset();
    templates.mockReset().mockResolvedValue({ ok: true, data: [] });
    assignedTeams.mockReset().mockResolvedValue({
      ok: true,
      data: { items: [], allTeams: false },
    });
    replace.mockReset();
    search = "";
  });

  it("hiện bảng khung khi lịch đang tải", () => {
    team.mockReturnValue(new Promise(() => {}));
    render(
      <AttendanceSchedule
        appId={FIXTURE_APP_ID}
        today="2026-12-09"
        canChange={false}
      />,
    );
    const loading = screen.getByRole("status", { name: "Đang tải lịch ca" });
    expect(within(loading).getByRole("table", { hidden: true })).toBeInTheDocument();
    expect(screen.queryByText("Đang tải lịch ca…")).not.toBeInTheDocument();
  });

  it("chỉ tải khoảng đang nhìn thấy và hiện lưới", async () => {
    team.mockResolvedValue({
      ok: true,
      data: {
        items: FIXTURE_SHIFTS,
        employees: FIXTURE_EMPLOYEES,
        nextCursor: null,
      },
    });
    render(
      <AttendanceSchedule
        appId={FIXTURE_APP_ID}
        today="2026-12-09"
        canChange={false}
      />,
    );
    expect(await screen.findByRole("grid")).toBeInTheDocument();
    expect(team).toHaveBeenCalledWith(
      FIXTURE_APP_ID,
      "2026-12-01",
      "2026-12-31",
      undefined,
    );
    expect(screen.queryByText("Phân lịch theo mẫu ca")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Xem trước" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Nhóm được giao")).not.toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Điều hướng lịch" })).getByText("Tháng 12/2026")).toBeInTheDocument();
    expect(screen.queryByText(/Chưa có ca được phép xem/)).not.toBeInTheDocument();
  });

  it("mất quyền (403) thì không giữ dữ liệu cũ", async () => {
    team.mockResolvedValue({
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: "Bạn không có quyền xem hoặc thao tác lịch ca này.",
    });
    render(
      <AttendanceSchedule
        appId={FIXTURE_APP_ID}
        today="2026-12-09"
        canChange
      />,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "không có quyền",
    );
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
  });

  it("báo phạm vi người duyệt khi chưa có ca và chưa được giao nhóm", async () => {
    team.mockResolvedValue({
      ok: true,
      data: { items: [], employees: [], nextCursor: null },
    });
    render(
      <AttendanceSchedule
        appId={FIXTURE_APP_ID}
        today="2026-12-09"
        canChange={false}
      />,
    );
    expect(await screen.findByText(/Chưa có ca được phép xem/)).toHaveTextContent(
      "nhân viên chọn bạn làm người duyệt hoặc nhóm được quản trị cấp quyền",
    );
  });

  it("quản trị xem toàn bộ lịch dù chưa có nhóm được giao", async () => {
    assignedTeams.mockResolvedValue({
      ok: true,
      data: { items: [], allTeams: true },
    });
    team.mockResolvedValue({
      ok: true,
      data: {
        items: FIXTURE_SHIFTS,
        employees: FIXTURE_EMPLOYEES,
        nextCursor: null,
      },
    });
    render(
      <AttendanceSchedule
        appId={FIXTURE_APP_ID}
        today="2026-12-09"
        canChange={false}
      />,
    );
    expect(await screen.findByRole("grid")).toBeInTheDocument();
    expect(await screen.findByRole("option", { name: "Tất cả nhóm" })).toBeInTheDocument();
    expect(screen.queryByText(/Chưa có ca được phép xem/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/\+1 ngày/).length).toBeGreaterThan(0);
  });

  it("đổi bộ lọc danh sách ghi vào URL", async () => {
    team.mockResolvedValue({
      ok: true,
      data: {
        items: FIXTURE_SHIFTS,
        employees: FIXTURE_EMPLOYEES,
        nextCursor: null,
      },
    });
    search = "view=danh-sach";
    render(
      <AttendanceSchedule
        appId={FIXTURE_APP_ID}
        today="2026-12-09"
        canChange={false}
      />,
    );
    await screen.findByText(/6 ca/);
    await userEvent
      .setup()
      .selectOptions(screen.getByLabelText("Trạng thái"), "cancelled");
    expect(replace).toHaveBeenLastCalledWith(
      expect.stringContaining("trang-thai=cancelled"),
      { scroll: false },
    );
  });

  it("chỉ chọn nhóm được cấp và tải lại lịch theo nhóm", async () => {
    assignedTeams.mockResolvedValue({
      ok: true,
      data: {
        items: [{ teamId: "dept-1", sourceAppId: FIXTURE_APP_ID }],
        allTeams: false,
      },
    });
    team.mockResolvedValue({
      ok: true,
      data: {
        items: FIXTURE_SHIFTS,
        employees: FIXTURE_EMPLOYEES,
        nextCursor: null,
      },
    });
    render(
      <AttendanceSchedule
        appId={FIXTURE_APP_ID}
        today="2026-12-09"
        canChange={false}
      />,
    );
    await screen.findByRole("option", { name: "dept-1" });
    expect(screen.queryByText(/Chưa có ca được phép xem/)).not.toBeInTheDocument();
    await userEvent
      .setup()
      .selectOptions(screen.getByLabelText("Nhóm được giao"), "dept-1");
    await waitFor(() =>
      expect(team).toHaveBeenLastCalledWith(
        FIXTURE_APP_ID,
        "2026-12-01",
        "2026-12-31",
        "dept-1",
      ),
    );
    expect(
      screen.queryByRole("option", { name: "dept-2" }),
    ).not.toBeInTheDocument();
  });
});
