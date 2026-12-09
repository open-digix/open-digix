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
 * Nhãn tiếng Việt cho các mã kỹ thuật của Tiền lương.
 * Giao diện chỉ hiện nhãn; mã (base_salary, salary_by_days…) chỉ dùng khi gọi API.
 */

/** Danh mục đầu vào có sẵn. Người dùng chọn theo tên, không gõ mã. */
export const PAYROLL_INPUT_CATALOG: ReadonlyArray<{ code: string; label: string }> = [
  { code: "base_salary", label: "Lương cơ bản" },
  { code: "work_days", label: "Ngày công thực tế" },
  { code: "standard_days", label: "Ngày công chuẩn" },
  { code: "ot_hours", label: "Giờ làm thêm" },
  { code: "allowance", label: "Phụ cấp" },
  { code: "bonus", label: "Thưởng" },
  { code: "advance", label: "Tạm ứng" },
  { code: "other_deduction", label: "Khấu trừ khác" },
];

const INPUT_LABELS = new Map([
  ...PAYROLL_INPUT_CATALOG.map((i) => [i.code, i.label] as const),
  ["observed_shift_days", "Ngày có ca ghi nhận"] as const,
  ["observed_minutes", "Phút chấm công"] as const,
]);

/** Mã đầu vào lạ (bộ quy tắc cũ) → chữ thường dễ đọc, không hiện dấu gạch dưới. */
export function inputLabel(code: string): string {
  const known = INPUT_LABELS.get(code);
  if (known) return known;
  const words = code.replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function ruleSetLabel(ruleSet: { name: string; revision: number }): string {
  return `${ruleSet.name} · phiên bản ${ruleSet.revision}`;
}

/** Bỏ dấu, chữ thường, bỏ khoảng trắng/ký tự đặc biệt — để so khớp tiêu đề cột CSV. */
export function normalizeLabel(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

const RESERVED_CODES = new Set(["min", "max", "round", "gross", "deductions", "net"]);

/** Sinh mã kỹ thuật ẩn từ tên thành phần ("Lương theo công" → "luong_theo_cong"). */
export function codeFromName(name: string, taken: ReadonlySet<string>): string {
  let base = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 56);
  if (!/^[a-z]/.test(base)) base = `tp_${base}`.replace(/_+$/, "");
  if (base === "tp") base = "thanh_phan";
  let candidate = base;
  let n = 2;
  while (taken.has(candidate) || RESERVED_CODES.has(candidate)) {
    candidate = `${base}_${n}`;
    n += 1;
  }
  return candidate;
}

/** Sinh mã bộ quy tắc ẩn từ tên tiếng Việt ("Bảng Lương Chuẩn" → "BANG-LUONG-CHUAN"). */
export function ruleSetCodeFromName(name: string, taken: ReadonlySet<string>): string {
  const takenUpper = new Set([...taken].map((c) => c.toUpperCase()));
  let base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56);
  if (!/^[A-Z0-9]/.test(base)) base = "BO-QUY-TAC";
  let candidate = base;
  let n = 2;
  while (takenUpper.has(candidate)) {
    candidate = `${base}-${n}`;
    n += 1;
  }
  return candidate;
}

/** Mã → nhãn cho cả đầu vào và thành phần của một bộ quy tắc. */
export function ruleSetLabelMap(ruleSet: {
  inputs: readonly string[];
  components: ReadonlyArray<{ code: string; name: string }>;
}): Map<string, string> {
  const map = new Map<string, string>();
  for (const code of ruleSet.inputs) map.set(code, inputLabel(code));
  for (const c of ruleSet.components) map.set(c.code, c.name);
  return map;
}

/** Hiển thị công thức bằng tên: `base_salary * work_days` → `Lương cơ bản × Ngày công thực tế`. */
export function formulaToLabels(formula: string, labels: ReadonlyMap<string, string>): string {
  const functionNames: Record<string, string> = {
    min: "Nhỏ nhất",
    max: "Lớn nhất",
    round: "Làm tròn",
  };
  return formula
    .replace(/[a-z][a-z0-9_]*/g, (token, offset: number, whole: string) => {
      if (whole[offset + token.length] === "(") return functionNames[token] ?? token;
      return labels.get(token) ?? token;
    })
    .replace(/\*/g, "×")
    .replace(/\//g, "÷");
}

/**
 * Đổi công thức viết bằng tên về mã để gửi API.
 * Trả về lỗi tiếng Việt nếu có tên trong [ ] không khớp.
 */
export function formulaToCodes(
  formula: string,
  labelToCode: ReadonlyMap<string, string>,
): { ok: true; formula: string } | { ok: false; message: string } {
  let unknown: string | null = null;
  const replaced = formula
    .replace(/\[([^\]]+)\]/g, (_m, label: string) => {
      const code = labelToCode.get(normalizeLabel(label));
      if (!code) {
        unknown = unknown ?? label.trim();
        return "0";
      }
      return code;
    })
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-");
  if (unknown) {
    return { ok: false, message: `Công thức có "${unknown}" chưa được khai báo.` };
  }
  return { ok: true, formula: replaced };
}
