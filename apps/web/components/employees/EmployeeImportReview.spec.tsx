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
import { useState } from "react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import EmployeeImportReview from "./EmployeeImportReview";

const { confirmEmployeeImportAction, getEmployeeImportAction } = vi.hoisted(() => ({
  confirmEmployeeImportAction: vi.fn(),
  getEmployeeImportAction: vi.fn(),
}));
const { notifyEmployeeRecordsChanged } = vi.hoisted(() => ({ notifyEmployeeRecordsChanged: vi.fn() }));
vi.mock("@/lib/employees/import-actions", () => ({ confirmEmployeeImportAction, getEmployeeImportAction }));
vi.mock("@/lib/employees/records-changed", () => ({ notifyEmployeeRecordsChanged }));

const preview = {
  id: "import-1",
  status: "preview" as const,
  mapping: { employeeCode: "employeeCode", fullName: "fullName", workEmail: "workEmail" },
  summary: { valid: 1, duplicate: 0, error: 1 },
  result: null,
  rows: [
    { rowNumber: 2, raw: { employeeCode: "NV-1", fullName: "Nguyen An", workEmail: "an@example.com" }, normalized: { employeeCode: "NV-1", fullName: "Nguyen An", workEmail: "an@example.com", departmentRef: null, positionRef: null }, status: "valid" as const, issues: [] },
    { rowNumber: 3, raw: { employeeCode: "NV-2", fullName: "", workEmail: "" }, normalized: null, status: "error" as const, issues: ["Missing full name"] },
  ],
};

describe("EmployeeImportReview modal", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows a table, raw values for invalid rows, filters and closes", async () => {
    const onClose = vi.fn();
    render(<EmployeeImportReview appId="app-1" importId="import-1" initialPreview={preview} onClose={onClose} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog.parentElement?.parentElement).toBe(document.body);
    expect(within(dialog).getByRole("table")).toBeInTheDocument();
    expect(within(dialog).getByText("NV-2")).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: /L\u1ed7i/ }));
    expect(within(dialog).queryByText("NV-1")).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: /\u0110\u00f3ng b\u1ea3n/ }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(getEmployeeImportAction).not.toHaveBeenCalled();
  });

  it("refreshes the list before closing after creating at least one employee", async () => {
    confirmEmployeeImportAction.mockResolvedValueOnce({ ok: true, data: { ...preview, status: "completed", result: { created: 1, skipped: 1, errors: 0 } } });
    const onClose = vi.fn();
    render(<EmployeeImportReview appId="app-1" importId="import-1" initialPreview={preview} onClose={onClose} />);
    expect(confirmEmployeeImportAction).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /^\u0110\u00f3ng$/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /X\u00e1c nh\u1eadn t\u1ea1o 1/ }));
    expect(confirmEmployeeImportAction).toHaveBeenCalledWith("app-1", "import-1");
    expect(notifyEmployeeRecordsChanged).toHaveBeenCalledTimes(1);
    expect(notifyEmployeeRecordsChanged).toHaveBeenCalledWith({ appId: "app-1", created: 1 });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(notifyEmployeeRecordsChanged.mock.invocationCallOrder[0]).toBeLessThan(onClose.mock.invocationCallOrder[0]);
  });

  it("removes the popup from the screen after a successful confirmation", async () => {
    confirmEmployeeImportAction.mockResolvedValueOnce({ ok: true, data: { ...preview, status: "completed", result: { created: 1, skipped: 1, errors: 0 } } });
    function Host() {
      const [open, setOpen] = useState(true);
      return open ? <EmployeeImportReview appId="app-1" importId="import-1" initialPreview={preview} onClose={() => setOpen(false)} /> : null;
    }
    render(<Host />);
    await userEvent.click(screen.getByRole("button", { name: /X\u00e1c nh\u1eadn t\u1ea1o 1/ }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps the popup open and reports when no employee was created", async () => {
    confirmEmployeeImportAction.mockResolvedValueOnce({ ok: true, data: { ...preview, status: "completed", result: { created: 0, skipped: 2, errors: 0 } } });
    const onClose = vi.fn();
    render(<EmployeeImportReview appId="app-1" importId="import-1" initialPreview={preview} onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: /X\u00e1c nh\u1eadn t\u1ea1o 1/ }));
    expect(await screen.findByRole("status")).toHaveTextContent(/\u0110\u00e3 t\u1ea1o 0/);
    expect(screen.getByRole("alert")).toHaveTextContent(/Kh\u00f4ng c\u00f3 nh\u00e2n vi\u00ean n\u00e0o \u0111\u01b0\u1ee3c t\u1ea1o/);
    expect(notifyEmployeeRecordsChanged).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /^\u0110\u00f3ng$/ })).toBeInTheDocument();
  });

  it("keeps the popup open on confirmation error", async () => {
    confirmEmployeeImportAction.mockResolvedValueOnce({ ok: false, error: "Không thể xác nhận nhập nhân viên." });
    const onClose = vi.fn();
    render(<EmployeeImportReview appId="app-1" importId="import-1" initialPreview={preview} onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: /X\u00e1c nh\u1eadn t\u1ea1o 1/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Kh\u00f4ng th\u1ec3 x\u00e1c nh\u1eadn/);
    expect(onClose).not.toHaveBeenCalled();
    expect(notifyEmployeeRecordsChanged).not.toHaveBeenCalled();
  });

  it("shows the close button when reopening a completed preview", async () => {
    const completed = { ...preview, status: "completed" as const, result: { created: 2, skipped: 1, errors: 1 } };
    const onClose = vi.fn();
    render(<EmployeeImportReview appId="app-1" importId="import-1" initialPreview={completed} onClose={onClose} />);
    expect(screen.getByRole("status")).toHaveTextContent("Đã tạo 2 · Bỏ qua 1");
    expect(screen.getByRole("status")).not.toHaveTextContent("Lỗi");
    await userEvent.click(screen.getByRole("button", { name: /^\u0110\u00f3ng$/ }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
