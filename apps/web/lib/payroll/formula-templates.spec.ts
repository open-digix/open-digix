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
import {
  buildFormula,
  describeFormula,
  sanitizeAmountInput,
} from "./formula-templates";
import { inputLabel } from "./labels";

const all = ["base_salary", "work_days", "standard_days", "ot_hours"];

describe("mẫu công thức", () => {
  it.each([
    ["by_days", "", "base_salary * work_days / standard_days"],
    ["value", "", "base_salary"],
    ["percent", "10", "base_salary * 10 / 100"],
    ["fixed", "500000", "500000"],
    ["cap", "1000000", "min(base_salary, 1000000)"],
    ["overtime", "1,5", "base_salary / standard_days / 8 * 1.5 * ot_hours"],
  ] as const)("%s sinh đúng một công thức", (template, amount, formula) => {
    expect(
      buildFormula({ template, source: "Lương cơ bản", amount }, "base_salary", all, inputLabel),
    ).toEqual({ ok: true, formula });
  });

  it("báo lỗi tiếng Việt khi thiếu đầu vào, gốc tính hoặc số", () => {
    expect(
      buildFormula({ template: "overtime", source: "Lương cơ bản", amount: "1.5" }, "base_salary", ["base_salary"], inputLabel),
    ).toEqual({ ok: false, message: "Cần tích Ngày công chuẩn, Giờ làm thêm ở phần dữ liệu đầu vào." });
    expect(
      buildFormula({ template: "value", source: "", amount: "" }, null, all, inputLabel),
    ).toEqual({ ok: false, message: "Chưa chọn khoản dùng để tính." });
    expect(
      buildFormula({ template: "fixed", source: "", amount: "-1" }, null, all, inputLabel),
    ).toEqual({ ok: false, message: '"Số tiền" phải là số không âm.' });
  });

  it("mô tả công thức bằng chữ", () => {
    expect(
      describeFormula({ template: "percent", source: "Lương cơ bản", amount: "8" }, inputLabel),
    ).toBe("Lương cơ bản × 8%");
  });

  it("giới hạn ô số khi gõ và khi kiểm tra", () => {
    expect(sanitizeAmountInput("1245243333333333333333")).toBe("124524333333");
    expect(sanitizeAmountInput("1a2,34567")).toBe("12.3456");
    expect(sanitizeAmountInput("-5")).toBe("5");
    expect(
      buildFormula({ template: "percent", source: "Lương cơ bản", amount: "150" }, "base_salary", all, inputLabel),
    ).toEqual({ ok: false, message: '"Phần trăm (%)" tối đa 100.' });
    expect(
      buildFormula({ template: "fixed", source: "", amount: "200000000000" }, null, all, inputLabel),
    ).toEqual({ ok: false, message: '"Số tiền" tối đa 100.000.000.000.' });
    expect(
      buildFormula({ template: "overtime", source: "Lương cơ bản", amount: "11" }, "base_salary", all, inputLabel),
    ).toEqual({ ok: false, message: '"Hệ số" tối đa 10.' });
  });
});
