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

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import ScheduleGrid from "./ScheduleGrid";
import ScheduleDayView from "./ScheduleDayView";
import { buildGrid, daysBetween } from "@/lib/attendance/schedule/model";
import { FIXTURE_EMPLOYEES, FIXTURE_SHIFTS, fixtureEmployee } from "@/lib/attendance/schedule/fixtures";

const DAYS = daysBetween("2026-12-01", "2026-12-31");

describe("ScheduleGrid — lưới tháng", () => {
  it("có cột tên cố định, đủ 31 cột ngày, ghi +1 ngày và cảnh báo bằng chữ", () => {
    render(
      <ScheduleGrid rows={buildGrid(FIXTURE_EMPLOYEES, FIXTURE_SHIFTS, DAYS)} days={DAYS} caption="Lịch MẪU THỬ" onOpen={vi.fn()} />,
    );
    const grid = screen.getByRole("grid", { name: "Lịch MẪU THỬ" });
    expect(within(grid).getAllByRole("columnheader")).toHaveLength(32);
    expect(within(grid).getAllByText(/\+1 ngày/)).toHaveLength(2);
    expect(within(grid).getByText(/Đã hủy/)).toBeInTheDocument();
  });

  it("phím mũi tên di chuyển giữa các ô, Enter mở ca", async () => {
    const onOpen = vi.fn();
    render(
      <ScheduleGrid rows={buildGrid(FIXTURE_EMPLOYEES, FIXTURE_SHIFTS, DAYS)} days={DAYS} caption="Lịch" onOpen={onOpen} />,
    );
    const user = userEvent.setup();
    const cells = screen.getAllByRole("gridcell");
    cells[0].focus();
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(cells[1]);
    await user.keyboard("{ArrowLeft}{Enter}");
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ localStartDate: "2026-12-01" }), cells[0]);
  });

  it("bấm ca đêm trong ô nhân viên mở đúng ca và giữ ngày bắt đầu", async () => {
    const onOpen = vi.fn();
    render(
      <ScheduleGrid rows={buildGrid(FIXTURE_EMPLOYEES, FIXTURE_SHIFTS, DAYS)} days={DAYS} caption="Lịch" onOpen={onOpen} />,
    );
    const nightShift = screen.getAllByRole("button", { name: /22:00–06:00 \+1 ngày/ })[0];
    await userEvent.setup().click(nightShift);
    expect(onOpen).toHaveBeenCalledWith(
      expect.objectContaining({ localStartDate: "2026-12-01" }),
      nightShift,
    );
  });

  it("hiện được 120 nhân viên", () => {
    const people = Array.from({ length: 120 }, (_, index) => fixtureEmployee(index + 1));
    render(<ScheduleGrid rows={buildGrid(people, [], DAYS)} days={DAYS} caption="Lịch" onOpen={vi.fn()} />);
    expect(screen.getAllByRole("rowheader")).toHaveLength(120);
  });

  it("không có ai thì báo rỗng", () => {
    render(<ScheduleGrid rows={[]} days={DAYS} caption="Lịch" onOpen={vi.fn()} />);
    expect(screen.getByText(/Chưa có nhân viên hoặc ca nào/)).toBeInTheDocument();
  });
});

describe("ScheduleDayView — xem theo ngày", () => {
  it("ca qua đêm là một thanh, ghi +1 ngày", () => {
    const rows = buildGrid(FIXTURE_EMPLOYEES, FIXTURE_SHIFTS, ["2026-12-01"]);
    render(<ScheduleDayView rows={rows} day="2026-12-01" onOpen={vi.fn()} />);
    expect(screen.getByRole("button", { name: /22:00–06:00 \(\+1 ngày\)/ })).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });
});
