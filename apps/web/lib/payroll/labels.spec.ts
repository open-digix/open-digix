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
  maskPeriodCode,
  parsePayrollCsv,
  payrollCsvHeader,
  periodFromCode,
} from "./format";
import {
  codeFromName,
  formulaToCodes,
  formulaToLabels,
  inputLabel,
  normalizeLabel,
  ruleSetCodeFromName,
  ruleSetLabel,
} from "./labels";

describe("nhãn Tiền lương", () => {
  it("hiện tên tiếng Việt thay cho mã", () => {
    expect(inputLabel("base_salary")).toBe("Lương cơ bản");
    expect(inputLabel("meal_support")).toBe("Meal support");
    expect(ruleSetLabel({ name: "Quy tắc MẪU THỬ", revision: 2 })).toBe(
      "Quy tắc MẪU THỬ · phiên bản 2",
    );
  });

  it("đổi qua lại công thức giữa tên và mã", () => {
    const labels = new Map([
      ["base_salary", "Lương cơ bản"],
      ["work_days", "Ngày công thực tế"],
      ["luong_theo_cong", "Lương theo công"],
    ]);
    expect(formulaToLabels("round(base_salary * work_days / 22, 0)", labels)).toBe(
      "Làm tròn(Lương cơ bản × Ngày công thực tế ÷ 22, 0)",
    );
    const toCode = new Map(
      [...labels].map(([code, label]) => [normalizeLabel(label), code]),
    );
    expect(
      formulaToCodes("min([lương THEO công], 1000000) − [Lương cơ bản]", toCode),
    ).toEqual({
      ok: true,
      formula: "min(luong_theo_cong, 1000000) - base_salary",
    });
    expect(formulaToCodes("[Thưởng] + 1", toCode)).toEqual({
      ok: false,
      message: 'Công thức có "Thưởng" chưa được khai báo.',
    });
  });

  it("sinh mã ẩn không trùng và không dùng tên dành riêng", () => {
    const taken = new Set(["luong_theo_cong"]);
    expect(codeFromName("Lương theo công", taken)).toBe("luong_theo_cong_2");
    expect(codeFromName("Đơn giá giờ", new Set())).toBe("don_gia_gio");
    expect(codeFromName("13 tháng", new Set())).toBe("tp_13_thang");
    expect(codeFromName("Net", new Set())).toBe("net_2");
  });

  it("CSV dùng tiêu đề tiếng Việt và vẫn nhận mã cũ", () => {
    const inputs = ["base_salary", "work_days"];
    expect(payrollCsvHeader(inputs)).toBe("Mã NV,Họ tên,Lương cơ bản,Ngày công thực tế");
    const vi = parsePayrollCsv(
      "Mã NV,Họ tên,Lương cơ bản,Ngày công thực tế\nNV01,Nguyễn Văn A (MẪU THỬ),15000000,22",
      inputs,
      () => "id-1",
    );
    expect(vi.errors).toEqual([]);
    expect(vi.rows[0]).toEqual({
      employeeRecordId: "id-1",
      employeeCode: "NV01",
      fullName: "Nguyễn Văn A (MẪU THỬ)",
      values: { base_salary: "15000000", work_days: "22" },
    });
    const old = parsePayrollCsv(
      "employeeCode,fullName,base_salary\nNV02,B,abc",
      inputs,
      () => "id-2",
    );
    expect(old.errors[0].message).toBe(
      'Dòng 1, cột "base_salary": "abc" không phải số hợp lệ.',
    );
  });

  it("mã kỳ tự thêm gạch và tự điền tên, ngày", () => {
    expect(maskPeriodCode("2026")).toBe("2026");
    expect(maskPeriodCode("20261")).toBe("2026-1");
    expect(maskPeriodCode("202612")).toBe("2026-12");
    expect(maskPeriodCode("2026-12abc9")).toBe("2026-12");
    expect(periodFromCode("2026-02")).toEqual({
      name: "Kỳ lương tháng 02/2026",
      startDate: "2026-02-01",
      endDate: "2026-02-28",
    });
    expect(periodFromCode("2028-02")?.endDate).toBe("2028-02-29");
    expect(periodFromCode("2026-13")).toBeNull();
  });

  it("sinh mã bộ quy tắc ẩn từ tên tiếng Việt và tránh trùng", () => {
    const taken = new Set(["BANG-LUONG-CHUAN"]);
    expect(ruleSetCodeFromName("Bảng Lương Chuẩn", new Set())).toBe("BANG-LUONG-CHUAN");
    expect(ruleSetCodeFromName("Bảng Lương Chuẩn", taken)).toBe("BANG-LUONG-CHUAN-2");
    expect(ruleSetCodeFromName("!!!", new Set())).toBe("BO-QUY-TAC");
  });
});
