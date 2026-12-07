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
