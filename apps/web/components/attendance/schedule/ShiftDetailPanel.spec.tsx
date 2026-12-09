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
import ShiftDetailPanel from "./ShiftDetailPanel";
import {
  cancelShift,
  editShift,
  getDailyShift,
  previewShiftEdit,
} from "@/lib/attendance/schedule/actions";
import {
  FIXTURE_APP_ID,
  FIXTURE_EMPLOYEES,
  FIXTURE_SHIFTS,
  fixtureDetail,
} from "@/lib/attendance/schedule/fixtures";

vi.mock("@/lib/attendance/schedule/actions", () => ({
  getDailyShift: vi.fn(),
  cancelShift: vi.fn(),
  editShift: vi.fn(),
  previewShiftEdit: vi.fn(),
}));

const detail = vi.mocked(getDailyShift);
const cancel = vi.mocked(cancelShift);
const edit = vi.mocked(editShift);
const previewEdit = vi.mocked(previewShiftEdit);
const REASON = "Hủy theo yêu cầu MẪU THỬ";

function open(
  shiftIndex: number,
  canChange = true,
  onClose = vi.fn(),
  onChanged = vi.fn(),
) {
  detail.mockResolvedValue({
    ok: true,
    data: fixtureDetail(FIXTURE_SHIFTS[shiftIndex]),
  });
  render(
    <ShiftDetailPanel
      appId={FIXTURE_APP_ID}
      shiftId={FIXTURE_SHIFTS[shiftIndex].id}
      employee={FIXTURE_EMPLOYEES[0]}
      templateName="Ca hành chính MẪU THỬ"
      canChange={canChange}
      onClose={onClose}
      onChanged={onChanged}
    />,
  );
  return { onClose, onChanged };
}

describe("ShiftDetailPanel — chi tiết và hủy một ngày", () => {
  beforeEach(() => {
    detail.mockReset();
    cancel.mockReset();
    edit.mockReset();
    previewEdit.mockReset();
  });

  it("hiện tên, mẫu ca, nguồn, giờ nghỉ tham chiếu và lịch sử", async () => {
    open(0);
    expect(await screen.findByText("Đợt phân lịch")).toBeInTheDocument();
    expect(screen.getByText(/Nhân viên MẪU THỬ 001/)).toBeInTheDocument();
    expect(screen.getByText("Ca hành chính MẪU THỬ")).toBeInTheDocument();
    expect(screen.getByText(/tham chiếu, chưa trừ công/)).toBeInTheDocument();
    expect(screen.getByText(/^Tạo ·/)).toBeInTheDocument();
  });

  it("server báo ca có chứng cứ (409 SCHEDULE_EVIDENCE_LOCKED) thì chặn, chỉ sang đơn điều chỉnh", async () => {
    cancel.mockResolvedValue({
      ok: false,
      status: 409,
      code: "SCHEDULE_EVIDENCE_LOCKED",
      message:
        "Ca đã có lượt chấm công, đơn hoặc thuộc kỳ đã chốt nên không hủy được. Hãy dùng đơn điều chỉnh.",
    });
    const { onChanged } = open(0);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Hủy ca" }));
    await user.type(screen.getByLabelText(/Lý do/), REASON);
    await user.click(screen.getByRole("button", { name: "Xác nhận hủy ca" }));
    expect(
      await screen.findByRole("link", { name: "đơn điều chỉnh" }),
    ).toHaveAttribute("href", `/app/${FIXTURE_APP_ID}/cham-cong/requests`);
    expect(
      screen.queryByRole("button", { name: "Hủy ca" }),
    ).not.toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("ca đã hủy thì không còn nút hủy", async () => {
    open(5);
    await screen.findByText("Đợt phân lịch");
    expect(
      screen.queryByRole("button", { name: "Hủy ca" }),
    ).not.toBeInTheDocument();
  });

  it("không có quyền thì không có nút sửa/hủy", async () => {
    open(0, false);
    await screen.findByText("Đợt phân lịch");
    expect(
      screen.queryByRole("button", { name: "Hủy ca" }),
    ).not.toBeInTheDocument();
  });

  it("hủy cần lý do đủ dài, gửi expectedVersion và báo đã hủy", async () => {
    cancel.mockResolvedValue({
      ok: true,
      data: { ...FIXTURE_SHIFTS[0], status: "cancelled", lockVersion: 2 },
    });
    const { onChanged } = open(0);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Hủy ca" }));
    const confirm = screen.getByRole("button", { name: "Xác nhận hủy ca" });
    await user.type(screen.getByLabelText(/Lý do/), "ngắn");
    expect(confirm).toBeDisabled();
    await user.clear(screen.getByLabelText(/Lý do/));
    await user.type(screen.getByLabelText(/Lý do/), REASON);
    await user.click(confirm);
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(cancel).toHaveBeenCalledWith(
      FIXTURE_APP_ID,
      FIXTURE_SHIFTS[0].id,
      1,
      REASON,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Đã hủy ca.");
  });

  it("409 khi hủy thì tải lại ca, không báo thành công", async () => {
    cancel.mockResolvedValue({
      ok: false,
      status: 409,
      code: "SCHEDULE_VERSION_CONFLICT",
      message:
        "Dữ liệu lịch ca đã thay đổi. Hãy xem trước hoặc tải lại rồi thử lại.",
    });
    const { onChanged } = open(0);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Hủy ca" }));
    await user.type(screen.getByLabelText(/Lý do/), REASON);
    await user.click(screen.getByRole("button", { name: "Xác nhận hủy ca" }));
    await screen.findByText(/Hãy xem trước hoặc tải lại/);
    await waitFor(() => expect(detail).toHaveBeenCalledTimes(2));
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("Esc đóng panel; lỗi 403 hiện thông báo", async () => {
    detail.mockResolvedValue({
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: "Bạn không có quyền xem hoặc thao tác lịch ca này.",
    });
    const onClose = vi.fn();
    render(
      <ShiftDetailPanel
        appId={FIXTURE_APP_ID}
        shiftId={FIXTURE_SHIFTS[0].id}
        canChange
        onClose={onClose}
        onChanged={vi.fn()}
      />,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "không có quyền",
    );
    await userEvent.setup().keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });

  it("đổi giờ phải xem tác động, gửi token + version rồi tải lại", async () => {
    previewEdit.mockResolvedValue({
      ok: true,
      data: {
        previewToken: "a".repeat(64),
        from: {
          startsAt: FIXTURE_SHIFTS[0].startsAt,
          endsAt: FIXTURE_SHIFTS[0].endsAt,
        },
        to: {
          startsAt: "2026-12-01T02:00:00.000Z",
          endsAt: "2026-12-01T10:00:00.000Z",
        },
        canApply: true,
      },
    });
    edit.mockResolvedValue({
      ok: true,
      data: { ...FIXTURE_SHIFTS[0], lockVersion: 2 },
    });
    const { onChanged } = open(0);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Đổi giờ" }));
    await user.type(screen.getByLabelText(/Lý do đổi giờ/), REASON);
    expect(screen.getByRole("button", { name: "Lưu thay đổi" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Xem tác động" }));
    expect(
      await screen.findByText(/Không chuyển ca sang nhân viên khác/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(edit).toHaveBeenCalledWith(
      FIXTURE_APP_ID,
      FIXTURE_SHIFTS[0].id,
      expect.objectContaining({
        expectedVersion: 1,
        previewToken: "a".repeat(64),
        reason: REASON,
      }),
    );
  });
});
