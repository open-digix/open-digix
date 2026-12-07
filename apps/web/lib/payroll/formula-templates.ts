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

/**
 * Mẫu công thức cho từng khoản lương. Người dùng chọn một mẫu và điền chỗ trống,
 * không gõ công thức tự do. Mỗi mẫu sinh đúng một công thức cho API.
 */

/** Số tiền nhập tay tối đa: 100 tỷ đồng. */
export const MAX_MONEY = 100_000_000_000;

export type FormulaTemplateId =
  | "by_days"
  | "value"
  | "percent"
  | "fixed"
  | "cap"
  | "overtime";

export interface FormulaTemplate {
  id: FormulaTemplateId;
  label: string;
  /** Cần chọn khoản/đầu vào làm gốc. */
  needsSource: boolean;
  /** Nhãn ô số cần nhập, nếu có. */
  amountLabel: string | null;
  /** Đầu vào bắt buộc phải được tích. */
  requiredInputs: readonly string[];
  /** Giá trị lớn nhất cho phép của ô số. */
  maxAmount: number;
}

export const FORMULA_TEMPLATES: readonly FormulaTemplate[] = [
  {
    id: "by_days",
    label: "Tính theo ngày công",
    needsSource: true,
    amountLabel: null,
    requiredInputs: ["work_days", "standard_days"],
    maxAmount: 0,
  },
  { id: "value", label: "Lấy nguyên giá trị", needsSource: true, amountLabel: null, requiredInputs: [], maxAmount: 0 },
  { id: "percent", label: "Theo phần trăm", needsSource: true, amountLabel: "Phần trăm (%)", requiredInputs: [], maxAmount: 100 },
  { id: "fixed", label: "Số tiền cố định", needsSource: false, amountLabel: "Số tiền", requiredInputs: [], maxAmount: MAX_MONEY },
  { id: "cap", label: "Không vượt quá mức", needsSource: true, amountLabel: "Mức tối đa", requiredInputs: [], maxAmount: MAX_MONEY },
  {
    id: "overtime",
    label: "Tiền làm thêm giờ",
    needsSource: true,
    amountLabel: "Hệ số",
    requiredInputs: ["standard_days", "ot_hours"],
    maxAmount: 10,
  },
];

export interface FormulaChoice {
  template: FormulaTemplateId;
  /** Tên hiển thị của đầu vào hoặc khoản đứng trước dùng làm gốc. */
  source: string;
  /** Số nhập tay (chuỗi thập phân). */
  amount: string;
}

const NUMBER = /^\d{1,12}(\.\d{1,4})?$/;

/**
 * Lọc ký tự khi gõ ô số: chỉ chữ số và một dấu thập phân,
 * tối đa 12 chữ số phần nguyên và 4 chữ số lẻ.
 */
export function sanitizeAmountInput(raw: string): string {
  const cleaned = raw.replace(/[^\d.,]/g, "").replace(",", ".");
  const [whole = "", ...rest] = cleaned.split(".");
  const fraction = rest.join("").slice(0, 4);
  const intPart = whole.slice(0, 12);
  return cleaned.includes(".") ? `${intPart}.${fraction}` : intPart;
}

/** 1000000 → "1.000.000"; 1.5 → "1,5". */
export function formatAmountVi(amount: string): string {
  if (!amount) return "…";
  const [whole, fraction] = amount.split(".");
  const grouped = (whole || "0").replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return fraction ? `${grouped},${fraction}` : grouped;
}

export function templateById(id: FormulaTemplateId): FormulaTemplate {
  return FORMULA_TEMPLATES.find((t) => t.id === id) ?? FORMULA_TEMPLATES[0];
}

/** Câu mô tả công thức cho người dùng, chỉ dùng tên tiếng Việt. */
export function describeFormula(choice: FormulaChoice, inputLabel: (code: string) => string): string {
  const src = choice.source || "…";
  const amount = formatAmountVi(choice.amount.trim().replace(",", "."));
  switch (choice.template) {
    case "by_days":
      return `${src} × ${inputLabel("work_days")} ÷ ${inputLabel("standard_days")}`;
    case "value":
      return src;
    case "percent":
      return `${src} × ${amount}%`;
    case "fixed":
      return `${amount}`;
    case "cap":
      return `${src}, nhưng không quá ${amount}`;
    case "overtime":
      return `${src} ÷ ${inputLabel("standard_days")} ÷ 8 × ${amount} × ${inputLabel("ot_hours")}`;
  }
}

/**
 * Sinh công thức (dạng mã) cho API.
 * `sourceCode` là mã của đầu vào/khoản gốc; `inputs` là các đầu vào đã tích.
 */
export function buildFormula(
  choice: FormulaChoice,
  sourceCode: string | null,
  inputs: readonly string[],
  inputLabel: (code: string) => string,
): { ok: true; formula: string } | { ok: false; message: string } {
  const template = templateById(choice.template);
  const missing = template.requiredInputs.filter((c) => !inputs.includes(c));
  if (missing.length > 0)
    return {
      ok: false,
      message: `Cần tích ${missing.map(inputLabel).join(", ")} ở phần dữ liệu đầu vào.`,
    };
  if (template.needsSource && !sourceCode)
    return { ok: false, message: "Chưa chọn khoản dùng để tính." };
  const amount = choice.amount.trim().replace(",", ".");
  if (template.amountLabel && !NUMBER.test(amount))
    return { ok: false, message: `"${template.amountLabel}" phải là số không âm.` };
  if (template.amountLabel && Number(amount) > template.maxAmount)
    return {
      ok: false,
      message: `"${template.amountLabel}" tối đa ${formatAmountVi(String(template.maxAmount))}.`,
    };
  switch (choice.template) {
    case "by_days":
      return { ok: true, formula: `${sourceCode} * work_days / standard_days` };
    case "value":
      return { ok: true, formula: `${sourceCode}` };
    case "percent":
      return { ok: true, formula: `${sourceCode} * ${amount} / 100` };
    case "fixed":
      return { ok: true, formula: amount };
    case "cap":
      return { ok: true, formula: `min(${sourceCode}, ${amount})` };
    case "overtime":
      return {
        ok: true,
        formula: `${sourceCode} / standard_days / 8 * ${amount} * ot_hours`,
      };
  }
}

/** Khôi phục lựa chọn mẫu công thức từ chuỗi công thức API (dùng khi tạo phiên bản mới). */
export function formulaToChoice(
  formula: string,
  labelOfCode: (code: string) => string,
): FormulaChoice {
  const f = formula.trim();
  const byDays = f.match(/^([a-z][a-z0-9_]*)\s*\*\s*work_days\s*\/\s*standard_days$/);
  if (byDays) {
    return { template: "by_days", source: labelOfCode(byDays[1]), amount: "" };
  }
  const percent = f.match(/^([a-z][a-z0-9_]*)\s*\*\s*(\d+(?:\.\d+)?)\s*\/\s*100$/);
  if (percent) {
    return { template: "percent", source: labelOfCode(percent[1]), amount: percent[2] };
  }
  const cap = f.match(/^min\(\s*([a-z][a-z0-9_]*)\s*,\s*(\d+(?:\.\d+)?)\s*\)$/);
  if (cap) {
    return { template: "cap", source: labelOfCode(cap[1]), amount: cap[2] };
  }
  const overtime = f.match(
    /^([a-z][a-z0-9_]*)\s*\/\s*standard_days\s*\/\s*8\s*\*\s*(\d+(?:\.\d+)?)\s*\*\s*ot_hours$/,
  );
  if (overtime) {
    return { template: "overtime", source: labelOfCode(overtime[1]), amount: overtime[2] };
  }
  if (/^\d+(?:\.\d+)?$/.test(f)) {
    return { template: "fixed", source: "", amount: f };
  }
  if (/^[a-z][a-z0-9_]*$/.test(f)) {
    return { template: "value", source: labelOfCode(f), amount: "" };
  }
  return { template: "value", source: labelOfCode("base_salary"), amount: "" };
}
