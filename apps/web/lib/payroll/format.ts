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

import { inputLabel, normalizeLabel } from "./labels";
import type {
  PayrollComponentKind,
  PayrollInputLinePayload,
  PayrollRunStatus,
} from "./types";

export const PAYROLL_DECIMAL_REGEX = /^-?\d{1,18}(\.\d{1,6})?$/;

export const PAYROLL_DEMO_NOTICE =
  "Bản tính nháp theo quy tắc demo — chưa gồm thuế, bảo hiểm, chưa chi trả";

export function isValidDecimalString(value: string): boolean {
  return PAYROLL_DECIMAL_REGEX.test(value.trim());
}

/**
 * Định dạng số tiền Việt Nam từ chuỗi thập phân (không dùng parseFloat để tránh sai số).
 * Khi giá trị là null/undefined (dòng bị chặn) trả về "—", tuyệt đối không trả về 0.
 */
export function formatVndAmount(amount: string | null | undefined): string {
  if (amount === null || amount === undefined || amount.trim() === "") {
    return "—";
  }
  const trimmed = amount.trim();
  const negative = trimmed.startsWith("-");
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [wholeRaw = "0", fracRaw = ""] = unsigned.split(".");
  const wholeDigits = wholeRaw.replace(/^0+(?=\d)/, "") || "0";
  const grouped = wholeDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const trimmedFrac = fracRaw.replace(/0+$/, "");
  const formatted = trimmedFrac ? `${grouped},${trimmedFrac}` : grouped;
  return `${negative ? "-" : ""}${formatted} đ`;
}

export function formatBlockedReasonVi(
  errorCode: string | null | undefined,
): string {
  switch (errorCode) {
    case "MISSING_INPUT":
      return "Thiếu dữ liệu đầu vào";
    case "DIVISION_BY_ZERO":
      return "Chia cho 0";
    case "VALUE_OUT_OF_RANGE":
      return "Giá trị vượt giới hạn cho phép";
    case "FORMULA_SYNTAX":
      return "Lỗi cú pháp công thức";
    case "FORMULA_TOO_COMPLEX":
      return "Công thức quá phức tạp";
    case "UNKNOWN_IDENTIFIER":
      return "Công thức dùng tên chưa được khai báo";
    default:
      return "Bị chặn khi tính toán";
  }
}

export function formatFormulaReasonVi(
  reason: string | null | undefined,
  fallbackMessage?: string,
): string {
  // Thông báo gốc từ máy chủ là tiếng Anh và có mã kỹ thuật: không hiển thị.
  void fallbackMessage;
  return reason ? `${formatBlockedReasonVi(reason)}.` : "Công thức không hợp lệ.";
}

export function formatRunStatusVi(status: PayrollRunStatus): string {
  switch (status) {
    case "draft":
      return "Bản nháp";
    case "submitted":
      return "Chờ duyệt";
    case "approved":
      return "Đã duyệt";
    case "rejected":
      return "Đã từ chối";
    case "superseded":
      return "Bản cũ (đã tính lại)";
    default:
      return status;
  }
}

export function formatComponentKindVi(kind: PayrollComponentKind): string {
  switch (kind) {
    case "earning":
      return "Thu nhập";
    case "deduction":
      return "Khấu trừ";
    case "info":
      return "Thông tin";
    default:
      return kind;
  }
}

export function formatRoundingVi(digits: number): string {
  const n = Math.max(0, Math.min(4, Math.trunc(digits) || 0));
  if (n === 0) return "Số nguyên (không lẻ)";
  return `,${"x".repeat(n)} (${n} chữ số)`;
}

/** Chuyển "2026-12-01" (hoặc ISO datetime) → "01/12/2026" dùng dấu "/". */
export function formatIsoDateVi(value: string | null | undefined): string {
  if (!value) return "—";
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return value;
}

export function formatSourceTypeVi(sourceType: string): string {
  switch (sourceType) {
    case "manual":
      return "Nhập thủ công";
    case "employee_share":
      return "Chia sẻ Nhân sự";
    case "attendance_snapshot":
      return "Snapshot Chấm công";
    default:
      return sourceType;
  }
}

export function formatPayrollErrorVi(
  code: string,
  status: number,
  fallbackMessage?: string,
  details?: { path?: string; reason?: string },
): string {
  switch (code) {
    case "PAYROLL_SOURCE_BLOCKED":
      switch (details?.reason) {
        case "not_granted":
          return "Chưa cấp quyền nguồn Nhân sự cho người thực hiện. Bạn vẫn có thể nhập thủ công.";
        case "not_closed":
          return "Kỳ công chưa được xác nhận cho kỳ lương này. Bạn vẫn có thể nhập thủ công.";
        case "not_connected":
          return "Nguồn Chấm công/Nhân sự chưa được cấu hình. Bạn vẫn có thể nhập thủ công.";
        default:
          return "Nguồn Chấm công/Nhân sự chưa sẵn sàng. Bạn vẫn có thể nhập thủ công.";
      }
    case "PAYROLL_SELF_APPROVAL":
      return "Bạn đã lập hoặc gửi lần tính này nên không thể tự duyệt";
    case "VERSION_CONFLICT":
      return "Dữ liệu vừa thay đổi";
    case "PAYROLL_PERIOD_CODE_EXISTS":
      return "Mã kỳ lương đã tồn tại.";
    case "PAYROLL_PERIOD_CLOSED":
      return "Kỳ đã chốt, không thể thêm dữ liệu hoặc tính lại.";
    case "PAYROLL_RULE_SET_NOT_DRAFT":
      return "Bộ quy tắc không còn ở trạng thái nháp.";
    case "PAYROLL_RULE_SET_NOT_APPROVED":
      return "Chỉ bộ quy tắc đã duyệt mới được dùng để tính lương.";
    case "PAYROLL_RUN_STATUS_INVALID":
      return "Trạng thái lần tính không hợp lệ cho thao tác này.";
    case "PAYROLL_RUN_HAS_BLOCKED_LINES":
      return "Còn dòng bị chặn — hãy xử lý trước khi gửi duyệt.";
    case "PAYROLL_SOURCE_EMPTY":
      return "Nguồn không có dữ liệu nhân viên cho kỳ này. Bạn vẫn có thể nhập thủ công.";
    case "PAYROLL_MEMBERSHIP_INVALID":
      return "Tài khoản liên kết không phải thành viên đang hoạt động của doanh nghiệp.";
    case "IDEMPOTENCY_KEY_REUSED":
      return "Khóa chống trùng đã được dùng cho yêu cầu khác.";
    case "INVALID_PAYROLL_FORMULA":
      return formatFormulaReasonVi(details?.reason, fallbackMessage);
    case "INVALID_PAYROLL_INPUT":
      return describeInputPath(details?.path);
    case "PAYROLL_NOT_FOUND":
      return "Ứng dụng chưa bật Tiền lương hoặc không tìm thấy dữ liệu.";
    default:
      if (status === 403) {
        return "Bạn không có quyền thực hiện thao tác này.";
      }
      if (status === 404) {
        return "Ứng dụng chưa bật Tiền lương hoặc không tìm thấy dữ liệu.";
      }
      if (status === 409) {
        return "Dữ liệu xung đột với trạng thái hiện tại. Hãy tải lại.";
      }
      return "Không thể xử lý yêu cầu Tiền lương. Vui lòng thử lại.";
  }
}

/** Mô tả vị trí lỗi bằng lời thay cho đường dẫn kỹ thuật (`lines[0].values.work_days`). */
function describeInputPath(path: string | undefined): string {
  const parsed = parseApiInputPath(path);
  if (!parsed) return "Dữ liệu đầu vào không hợp lệ.";
  const row = parsed.rowIndex + 1;
  if (parsed.field.startsWith("values.")) {
    return `Dòng ${row}, cột "${inputLabel(parsed.field.slice(7))}" không hợp lệ.`;
  }
  const names: Record<string, string> = {
    employeeCode: "mã nhân viên",
    fullName: "họ tên",
    membershipId: "tài khoản",
    employeeRecordId: "nhân viên",
  };
  return `Dòng ${row}: ${names[parsed.field] ?? "dữ liệu"} không hợp lệ.`;
}

export function shortChecksum(checksum: string | null | undefined): string {
  if (!checksum) return "—";
  return checksum.length > 12 ? `${checksum.slice(0, 12)}…` : checksum;
}

export function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export interface ParsedApiInputPath {
  rowIndex: number;
  field: string;
}

/**
 * Phân tích path lỗi từ API (ví dụ: `lines[0].values.work_days`, `lines[1].employeeCode`)
 * để đánh dấu đúng ô sai trong bảng nhập thủ công.
 */
export function parseApiInputPath(
  path: string | undefined,
): ParsedApiInputPath | null {
  if (!path) return null;
  const valuesMatch = path.match(/^lines\[(\d+)\]\.values\.([A-Za-z0-9_.-]+)$/);
  if (valuesMatch) {
    return {
      rowIndex: Number(valuesMatch[1]),
      field: `values.${valuesMatch[2]}`,
    };
  }
  const fieldMatch = path.match(/^lines\[(\d+)\]\.([A-Za-z0-9_]+)$/);
  if (fieldMatch) {
    return {
      rowIndex: Number(fieldMatch[1]),
      field: fieldMatch[2],
    };
  }
  return null;
}

export interface CsvParseError {
  rowIndex: number;
  field: string;
  message: string;
}

export interface CsvParseResult {
  rows: PayrollInputLinePayload[];
  errors: CsvParseError[];
}

function splitCsvRow(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

/** Dòng tiêu đề CSV mẫu bằng tiếng Việt cho các đầu vào đã chọn. */
export function payrollCsvHeader(expectedInputs: readonly string[]): string {
  return ["Mã NV", "Họ tên", ...expectedInputs.map(inputLabel)].join(",");
}

/**
 * Phân tích CSV dán vào cho bảng nhập đầu vào thủ công.
 * Dòng đầu có thể là tiêu đề tiếng Việt (`Mã NV,Họ tên,Lương cơ bản,...`) hoặc
 * không có tiêu đề (theo thứ tự Mã NV, Họ tên, rồi các đầu vào của bộ quy tắc).
 * Tài khoản nhân viên chọn trong bảng, không nhập qua CSV.
 * Mỗi dòng tự sinh `employeeRecordId` (UUID). Ô trống được bỏ qua
 * (máy chủ đánh dấu "Thiếu dữ liệu đầu vào" nếu công thức cần).
 */
export function parsePayrollCsv(
  csvText: string,
  expectedInputs: readonly string[],
  uuidFactory: () => string = generateUuid,
): CsvParseResult {
  const rawLines = csvText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length === 0) {
    return { rows: [], errors: [] };
  }

  const firstLine = rawLines[0];
  const delimiter = firstLine.includes("\t")
    ? "\t"
    : firstLine.includes(";") && !firstLine.includes(",")
      ? ";"
      : ",";

  // Tiêu đề cột (đã bỏ dấu) → trường. Nhận cả tên tiếng Việt lẫn mã cũ.
  const columnKeys = new Map<string, string>([
    ["manv", "employeeCode"],
    ["manhanvien", "employeeCode"],
    ["employeecode", "employeeCode"],
    ["hoten", "fullName"],
    ["fullname", "fullName"],
  ]);
  for (const code of expectedInputs) {
    columnKeys.set(normalizeLabel(inputLabel(code)), `values.${code}`);
    columnKeys.set(normalizeLabel(code), `values.${code}`);
  }

  const firstCells = splitCsvRow(firstLine, delimiter);
  const firstKeys = firstCells.map((c) => columnKeys.get(normalizeLabel(c)));
  const hasHeader =
    firstKeys.includes("employeeCode") || firstKeys.includes("fullName");

  const headers: (string | undefined)[] = hasHeader
    ? firstKeys
    : ["employeeCode", "fullName", ...expectedInputs.map((c) => `values.${c}`)];
  const headerLabels: string[] = hasHeader
    ? firstCells
    : ["Mã NV", "Họ tên", ...expectedInputs.map(inputLabel)];
  const dataLines = hasHeader ? rawLines.slice(1) : rawLines;

  const rows: PayrollInputLinePayload[] = [];
  const errors: CsvParseError[] = [];

  dataLines.forEach((rawLine, rowIndex) => {
    const cells = splitCsvRow(rawLine, delimiter);
    let employeeCode = "";
    let fullName = "";
    const values: Record<string, string> = {};

    headers.forEach((key, colIdx) => {
      if (!key) return;
      const cell = (cells[colIdx] ?? "").trim();
      if (key === "employeeCode") {
        employeeCode = cell;
      } else if (key === "fullName") {
        fullName = cell;
      } else if (cell !== "") {
        const code = key.slice("values.".length);
        if (!isValidDecimalString(cell)) {
          errors.push({
            rowIndex,
            field: key,
            message: `Dòng ${rowIndex + 1}, cột "${headerLabels[colIdx]}": "${cell}" không phải số hợp lệ.`,
          });
        }
        values[code] = cell;
      }
    });

    if (!employeeCode) {
      errors.push({
        rowIndex,
        field: "employeeCode",
        message: `Dòng ${rowIndex + 1}: thiếu mã nhân viên.`,
      });
    }
    if (!fullName) {
      errors.push({
        rowIndex,
        field: "fullName",
        message: `Dòng ${rowIndex + 1}: thiếu họ tên.`,
      });
    }

    rows.push({
      employeeRecordId: uuidFactory(),
      employeeCode,
      fullName,
      values,
    });
  });

  return { rows, errors };
}

/** Gõ mã kỳ: chỉ nhận số, tự thêm "-" sau 4 chữ số năm (202612 → 2026-12). */
export function maskPeriodCode(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 6);
  return digits.length > 4 ? `${digits.slice(0, 4)}-${digits.slice(4)}` : digits;
}

/** Mã kỳ hợp lệ dạng NĂM-THÁNG → tên và ngày đầu/cuối tháng; không hợp lệ → null. */
export function periodFromCode(
  code: string,
): { name: string; startDate: string; endDate: string } | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(code);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (year < 1 || year > 9999) return null;
  const end = new Date(0);
  end.setUTCFullYear(year, month, 0);
  const lastDay = end.getUTCDate();
  return {
    name: `Kỳ lương tháng ${match[2]}/${match[1]}`,
    startDate: `${match[1]}-${match[2]}-01`,
    endDate: `${match[1]}-${match[2]}-${String(lastDay).padStart(2, "0")}`,
  };
}
