/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { employeeErrorVi } from "./errors";

describe("employee error messages", () => {
  it.each([
    ["EMPLOYEE_CODE_TAKEN", "Mã nhân viên đã tồn tại trong ứng dụng này."],
    ["EMPLOYEE_NOT_FOUND", "Không tìm thấy nhân viên trong ứng dụng này."],
    ["APP_ROLE_NOT_FOUND", "Vai trò không hợp lệ trong ứng dụng này."],
    ["VERSION_CONFLICT", "Dữ liệu nhân viên đã thay đổi. Vui lòng tải lại."],
    ["FORBIDDEN", "Bạn không có quyền thực hiện thao tác này."],
  ])("maps %s to Vietnamese", (code, expected) => {
    expect(employeeErrorVi(code)).toBe(expected);
  });
  it("does not expose an unknown server message", () => {
    expect(employeeErrorVi("UNKNOWN", "Không thể tạo nhân viên.")).toBe("Không thể tạo nhân viên.");
  });
});
