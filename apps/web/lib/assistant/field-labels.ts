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

import { COLUMN_LABELS, formatDateVi } from "../../lib/app-runtime/display";

/**
 * Nhãn tiếng Việt cho các trường trong thẻ xem trước đề xuất AI.
 *
 * Nguồn chính là COLUMN_LABELS mà các form bên ngoài đã dùng
 * (RecordDetailView, FormComponent), để thẻ xem trước hiển thị đúng
 * từ ngữ như form ngoài. Bảng bổ sung bên dưới chỉ phủ các field của
 * tool AI mà COLUMN_LABELS chưa có — không trùng lặp hay mâu thuẫn
 * với bất kỳ nhãn nào trong đó. Field không có nhãn sẽ hiển thị đúng
 * tên biến gốc.
 */
const AI_FIELD_LABELS_VI: Record<string, string> = {
  note: "Ghi chú",
  reason: "Lý do",
  type: "Loại",
  startsAt: "Bắt đầu",
  endsAt: "Kết thúc",
  expectedStage: "Giai đoạn dự kiến",
  assigneeId: "Người phụ trách",
  ruleSetId: "Bộ quy tắc",
  inputBatchId: "Mã đợt dữ liệu",
  deleted: "Đã xoá",
};

export function getAssistantFieldLabelVi(field: string): string {
  return COLUMN_LABELS[field] ?? AI_FIELD_LABELS_VI[field] ?? field;
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}/;

/**
 * Các field ngày-giờ mà người dùng cần phân biệt bằng giờ. Chỉ có 2
 * field này trong 15 tool AI mang giá trị ngày-giờ thực sự
 * (attendance.create_request); effectiveFrom/effectiveTo là ngày
 * (mức ngày), các field còn lại không có giá trị ngày-giờ.
 */
const DATETIME_FIELDS = new Set(["startsAt", "endsAt"]);

/**
 * Dấu ở cột riêng của một dòng thay đổi: "+" khi thêm giá trị mới,
 * "−" khi bỏ giá trị cũ, "" khi chỉ sửa giá trị hoặc không đổi (hàng
 * sửa đã có sẵn "trước → sau" trong ô giá trị).
 */
export function diffMarker(before: unknown, after: unknown): string {
  if (before == null && after != null) return "+";
  if (before != null && after == null) return "−";
  return "";
}

/**
 * Cách hiển thị giá trị thô trong thẻ xem trước — dùng cho cả phần hiển
 * thị chỉ-đọc lẫn giá trị giữ trong ô nhập sửa (ô nhập cần chuỗi thô để
 * payload re-propose không đổi).
 */
export function formatPreviewValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean")
    return String(value);
  return JSON.stringify(value);
}

/**
 * Giá trị hiển thị chỉ-đọc của một trường trong thẻ xem trước. Chuỗi
 * ngày ISO được định dạng như form bên ngoài (DD/MM/YYYY, kèm giờ với
 * trường bắt đầu/kết thúc); các giá trị khác giữ nguyên cách hiển thị
 * cũ. Chỉ dùng cho phần hiển thị — ô nhập sửa vẫn giữ giá trị thô để
 * payload re-propose không đổi.
 */
export function formatAssistantFieldDisplayValue(
  field: string,
  value: unknown,
): string {
  if (typeof value === "string" && ISO_DATE_PATTERN.test(value)) {
    return formatDateVi(value, DATETIME_FIELDS.has(field));
  }
  return formatPreviewValue(value);
}
