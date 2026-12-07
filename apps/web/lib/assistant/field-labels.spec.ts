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

import { describe, it, expect } from "vitest";
import {
  diffMarker,
  formatAssistantFieldDisplayValue,
  getAssistantFieldLabelVi,
} from "./field-labels";

describe("getAssistantFieldLabelVi", () => {
  it("dùng nhãn tiếng Việt của form bên ngoài cho các trường nhân viên", () => {
    expect(getAssistantFieldLabelVi("employeeCode")).toBe("Mã nhân viên");
    expect(getAssistantFieldLabelVi("fullName")).toBe("Họ và tên");
    expect(getAssistantFieldLabelVi("workEmail")).toBe("Email công việc");
    expect(getAssistantFieldLabelVi("workPhone")).toBe("Số điện thoại");
    expect(getAssistantFieldLabelVi("departmentRef")).toBe("Phòng ban");
    expect(getAssistantFieldLabelVi("positionRef")).toBe("Chức vụ");
    expect(getAssistantFieldLabelVi("effectiveFrom")).toBe("Hiệu lực từ");
    expect(getAssistantFieldLabelVi("effectiveTo")).toBe("Hiệu lực đến");
  });

  it("dùng chung COLUMN_LABELS cho các field của tool khác", () => {
    expect(getAssistantFieldLabelVi("sku")).toBe("Mã SKU");
    expect(getAssistantFieldLabelVi("name")).toBe("Tên");
    expect(getAssistantFieldLabelVi("unit")).toBe("Đơn vị tính");
    expect(getAssistantFieldLabelVi("customerCode")).toBe("Mã KH");
  });

  it("dùng bảng bổ sung cho các field AI mà COLUMN_LABELS không có", () => {
    expect(getAssistantFieldLabelVi("note")).toBe("Ghi chú");
    expect(getAssistantFieldLabelVi("reason")).toBe("Lý do");
    expect(getAssistantFieldLabelVi("type")).toBe("Loại");
    expect(getAssistantFieldLabelVi("startsAt")).toBe("Bắt đầu");
    expect(getAssistantFieldLabelVi("endsAt")).toBe("Kết thúc");
    expect(getAssistantFieldLabelVi("deleted")).toBe("Đã xoá");
  });

  it("trả về đúng tên field khi không có nhãn nào", () => {
    expect(getAssistantFieldLabelVi("someUnknownField")).toBe("someUnknownField");
  });
});

describe("diffMarker", () => {
  it('chỉ đánh "+" khi thêm giá trị, "−" khi bớt, trống khi sửa hoặc không đổi', () => {
    expect(diffMarker(null, "NV-TEST-01")).toBe("+");
    expect(diffMarker("0901234567", null)).toBe("−");
    expect(diffMarker("A", "B")).toBe("");
    expect(diffMarker(null, null)).toBe("");
  });
});

describe("formatAssistantFieldDisplayValue", () => {
  it("giữ nguyên giá trị thường và null thành dấu gạch ngang", () => {
    expect(formatAssistantFieldDisplayValue("fullName", "Nguyễn Văn An")).toBe(
      "Nguyễn Văn An",
    );
    expect(formatAssistantFieldDisplayValue("unit", 3)).toBe("3");
    expect(formatAssistantFieldDisplayValue("deleted", null)).toBe("—");
  });

  it("định dạng ngày ISO thành ngày Việt Nam, không giữ chuỗi thô", () => {
    expect(
      formatAssistantFieldDisplayValue("effectiveFrom", "2026-12-07T10:00:00.000Z"),
    ).toBe("07/12/2026");
    expect(formatAssistantFieldDisplayValue("startDate", "2026-12-01")).toBe(
      "01/12/2026",
    );
  });

  it("giữ giờ cho trường bắt đầu/kết thúc vì người dùng cần phân biệt bằng giờ", () => {
    expect(
      formatAssistantFieldDisplayValue("startsAt", "2026-12-09T01:00:00.000Z"),
    ).toMatch(/09\/12\/2026 \d{2}:\d{2}/);
  });
});
