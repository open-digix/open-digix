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
import ScheduleBatchForm from "./ScheduleBatchForm";
import { applySchedule, previewSchedule } from "@/lib/attendance/schedule/actions";
import {
  FIXTURE_APP_ID,
  FIXTURE_EMPLOYEES,
  FIXTURE_PREVIEW,
  FIXTURE_PREVIEW_BLOCKED,
  FIXTURE_TEMPLATES,
} from "@/lib/attendance/schedule/fixtures";

vi.mock("@/lib/attendance/schedule/actions", () => ({
  previewSchedule: vi.fn(),
  applySchedule: vi.fn(),
}));

const preview = vi.mocked(previewSchedule);
const apply = vi.mocked(applySchedule);

function setup(onApplied = vi.fn()) {
  render(
    <ScheduleBatchForm
      appId={FIXTURE_APP_ID}
      templates={FIXTURE_TEMPLATES}
      employees={FIXTURE_EMPLOYEES}
      defaultMonthStart="2026-12-07"
      onApplied={onApplied}
    />,
  );
  return onApplied;
}

async function previewWithOneEmployee() {
  const user = userEvent.setup();
  await user.click(screen.getByLabelText(/Nhân viên MẪU THỬ 001/));
  await user.click(screen.getByRole("button", { name: "Xem trước" }));
  await screen.findByTestId("schedule-preview");
  return user;
}

describe("ScheduleBatchForm — xem trước rồi mới xác nhận", () => {
  beforeEach(() => {
    preview.mockReset().mockResolvedValue({ ok: true, data: FIXTURE_PREVIEW });
    apply.mockReset();
  });

  it("không cho xác nhận khi chưa xem trước, báo lỗi khi thiếu nhân viên", async () => {
    setup();
    expect(screen.getByRole("button", { name: "Xác nhận phân lịch" })).toBeDisabled();
    await userEvent.setup().click(screen.getByRole("button", { name: "Xem trước" }));
    expect(screen.getByRole("status")).toHaveTextContent("Chọn ít nhất một nhân viên.");
    expect(preview).not.toHaveBeenCalled();
  });

  it("gửi đúng đầu vào và hiện tổng hợp + từng dòng từ API", async () => {
    setup();
    await previewWithOneEmployee();
    expect(preview).toHaveBeenCalledWith(FIXTURE_APP_ID, {
      templateId: FIXTURE_TEMPLATES[0].id,
      employeeRefs: [FIXTURE_EMPLOYEES[0].employeeRef],
      fromDate: "2026-12-07",
      toDate: "2026-12-07",
      weekdays: [1, 2, 3, 4, 5],
      excludedDates: [],
    });
    expect(screen.getByText("Ca sẽ tạo").nextSibling).toHaveTextContent("2");
    expect(screen.getAllByText("Sẽ tạo", { selector: "td" })).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Xác nhận phân lịch" })).toBeEnabled();
  });

  it("đổi đầu vào sau khi xem trước thì bản xem trước hết hiệu lực", async () => {
    setup();
    const user = await previewWithOneEmployee();
    await user.click(screen.getByLabelText("T7"));
    expect(screen.getByTestId("preview-stale")).toBeInTheDocument();
    expect(screen.queryByTestId("schedule-preview")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Xác nhận phân lịch" })).toBeDisabled();
  });

  it("chặn xác nhận khi API trả canApply=false (ngày đã có ca)", async () => {
    preview.mockResolvedValue({ ok: true, data: FIXTURE_PREVIEW_BLOCKED });
    setup();
    await previewWithOneEmployee();
    expect(screen.getByText(/Còn dòng không tạo được/)).toBeInTheDocument();
    expect(screen.getByText("Ngày đã có ca", { selector: "td" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Xác nhận phân lịch" })).toBeDisabled();
  });

  it("chỉ báo đã phân sau khi API xác nhận và tải lại lịch", async () => {
    apply.mockResolvedValue({ ok: true, data: { batchId: "b", created: 4, replayed: false } });
    const onApplied = setup();
    const user = await previewWithOneEmployee();
    await user.click(screen.getByRole("button", { name: "Xác nhận phân lịch" }));
    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    expect(apply).toHaveBeenCalledWith(
      FIXTURE_APP_ID,
      expect.objectContaining({ employeeRefs: [FIXTURE_EMPLOYEES[0].employeeRef] }),
      FIXTURE_PREVIEW.previewToken,
      expect.any(String),
    );
    expect(screen.getByRole("status")).toHaveTextContent("Đã phân 4 ca");
  });

  it("409 (bản xem trước đã cũ) không coi là đã phân và bắt xem trước lại", async () => {
    apply.mockResolvedValue({
      ok: false,
      status: 409,
      code: "SCHEDULE_STALE",
      message: "Dữ liệu lịch ca đã thay đổi. Hãy xem trước hoặc tải lại rồi thử lại.",
    });
    const onApplied = setup();
    const user = await previewWithOneEmployee();
    await user.click(screen.getByRole("button", { name: "Xác nhận phân lịch" }));
    await screen.findByText(/Hãy xem trước hoặc tải lại/);
    expect(onApplied).not.toHaveBeenCalled();
    expect(screen.queryByTestId("schedule-preview")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Xác nhận phân lịch" })).toBeDisabled();
  });

  it("thử lại sau lỗi mạng dùng cùng khóa chống trùng", async () => {
    apply
      .mockResolvedValueOnce({ ok: false, status: 503, code: "X", message: "Dịch vụ lịch ca hiện chưa sẵn sàng." })
      .mockResolvedValueOnce({ ok: true, data: { batchId: "b", created: 4, replayed: true } });
    setup();
    const user = await previewWithOneEmployee();
    const confirm = screen.getByRole("button", { name: "Xác nhận phân lịch" });
    await user.click(confirm);
    await screen.findByText("Dịch vụ lịch ca hiện chưa sẵn sàng.");
    await user.click(screen.getByRole("button", { name: "Xác nhận phân lịch" }));
    await waitFor(() => expect(apply).toHaveBeenCalledTimes(2));
    expect(apply.mock.calls[0][3]).toBe(apply.mock.calls[1][3]);
    expect(screen.getByRole("status")).toHaveTextContent("đã được phân trước đó");
  });
});
