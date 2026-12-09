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
 * Client-side intent detection for the unified Enter key.
 *
 * This mirrors `AiWriteIntentService` on the API (same patterns, same
 * order) and is only a routing hint: Enter calls the generic
 * `proposeAiAction` for a `write` intent, and the server re-classifies
 * the question, validates the model plan and builds the proposal.
 * Nothing here writes data — Enter never executes, it only opens the
 * preview card; the separate "Xác nhận" button is the only confirm
 * (Decision 4). A bare delete sentence is `unclear` and falls back to
 * read-only ask, never to a proposal.
 */

export type ClientAiWriteToolId =
  | "materials.create"
  | "materials.update_note"
  | "materials.soft_delete"
  | "customers.create"
  | "customers.soft_delete"
  | "contacts.create"
  | "opportunities.create"
  | "opportunities.advance"
  | "employees.create"
  | "employees.update"
  | "employees.soft_delete"
  | "purchase_requests.create_draft"
  | "receipts.receive"
  | "attendance.create_request"
  | "payroll.create_period"
  | "payroll.compute_run";

export type ClientAiIntent =
  | { readonly kind: "write"; readonly tool: ClientAiWriteToolId }
  | { readonly kind: "read" }
  | { readonly kind: "unclear" };

const CREATE_MATERIAL: readonly RegExp[] = [
  /thêm\s+vật\s+tư/i,
  /tạo\s+vật\s+tư/i,
  /tạo\s+mới\s+vật\s+tư/i,
  /nhập\s+vật\s+tư\s+mới/i,
  /add\s+material/i,
  /create\s+material/i,
];

const UPDATE_MATERIAL_NOTE: readonly RegExp[] = [
  /sửa\s+ghi\s+chú(\s+vật\s+tư)?/i,
  /cập\s+nhật\s+ghi\s+chú(\s+vật\s+tư)?/i,
  /đổi\s+ghi\s+chú(\s+vật\s+tư)?/i,
  /thay\s+đổi\s+ghi\s+chú(\s+vật\s+tư)?/i,
  /update\s+(the\s+)?material\s+note/i,
  /change\s+(the\s+)?material\s+note/i,
];

const CREATE_CUSTOMER: readonly RegExp[] = [
  /thêm\s+khách\s+hàng/i,
  /tạo\s+khách\s+hàng/i,
  /tạo\s+mới\s+khách\s+hàng/i,
  /add\s+customer/i,
  /create\s+(a\s+)?customer/i,
];

const CREATE_CONTACT: readonly RegExp[] = [
  /thêm\s+liên\s+hệ/i,
  /tạo\s+liên\s+hệ/i,
  /add\s+contact/i,
  /create\s+(a\s+)?contact/i,
];

const CREATE_OPPORTUNITY: readonly RegExp[] = [
  /thêm\s+cơ\s+hội/i,
  /tạo\s+cơ\s+hội/i,
  /add\s+opportunity/i,
  /create\s+(an?\s+)?opportunity/i,
];

const ADVANCE_OPPORTUNITY: readonly RegExp[] = [
  /chuyển\s+giai\s+đoạn\s+cơ\s+hội/i,
  /nâng\s+cấp\s+cơ\s+hội/i,
  /advance\s+(the\s+)?opportunity/i,
];

const CREATE_EMPLOYEE: readonly RegExp[] = [
  /thêm\s+nhân\s+viên/i,
  /thêm\s+(?:\d+|một)\s+nhân\s+viên/i,
  /tạo\s+(mới\s+)?nhân\s+viên/i,
  /tạo\s+(?:đề\s+xuất\s+)?(?:\d+|một)\s+nhân\s+viên/i,
  /add\s+(an?\s+)?employee/i,
  /create\s+(an?\s+)?employee/i,
];

const UPDATE_EMPLOYEE: readonly RegExp[] = [
  /sửa\s+(thông\s+tin\s+)?(liên\s+hệ\s+)?(của\s+)?nhân\s+viên/i,
  /cập\s+nhật\s+(thông\s+tin\s+)?(liên\s+hệ\s+)?(của\s+)?nhân\s+viên/i,
  /đổi\s+(email|số\s+điện\s+thoại|liên\s+hệ)\s+(của\s+)?nhân\s+viên/i,
  /cập\s+nhật\s+(email|số\s+điện\s+thoại|liên\s+hệ)\s+(của\s+)?nhân\s+viên/i,
  /update\s+(the\s+)?employee\s+(contact|email|phone)/i,
];

const CREATE_PURCHASE_REQUEST: readonly RegExp[] = [
  /tạo\s+yêu\s+cầu\s+mua/i,
  /thêm\s+yêu\s+cầu\s+mua/i,
  /create\s+(a\s+)?purchase\s+request/i,
];

const RECEIVE: readonly RegExp[] = [
  /nhập\s+kho/i,
  /nhận\s+hàng/i,
  /receive\s+(the\s+)?(purchase\s+request|goods)/i,
];

const CREATE_ATTENDANCE_REQUEST: readonly RegExp[] = [
  /tạo\s+(đơn\s+)?(xin\s+nghỉ|chấm\s+công|tăng\s+ca|điều\s+chỉnh\s+chấm\s+công)/i,
  /xin\s+nghỉ/i,
  /create\s+(an?\s+)?(leave|attendance|overtime)\s+request/i,
];

const CREATE_PAYROLL_PERIOD: readonly RegExp[] = [
  /tạo\s+kỳ\s+lương/i,
  /mở\s+kỳ\s+lương/i,
  /create\s+(a\s+)?payroll\s+period/i,
];

const COMPUTE_PAYROLL: readonly RegExp[] = [
  /tính\s+lương/i,
  /chạy\s+lương/i,
  /compute\s+(a\s+)?payroll/i,
];

export function classifyClientAiIntent(text: string): ClientAiIntent {
  const trimmed = (text ?? "").trim();
  if (!trimmed) return { kind: "unclear" };
  if (UPDATE_MATERIAL_NOTE.some((p) => p.test(trimmed)))
    return { kind: "write", tool: "materials.update_note" };
  if (CREATE_MATERIAL.some((p) => p.test(trimmed)))
    return { kind: "write", tool: "materials.create" };
  if (CREATE_CONTACT.some((p) => p.test(trimmed)))
    return { kind: "write", tool: "contacts.create" };
  if (CREATE_CUSTOMER.some((p) => p.test(trimmed)))
    return { kind: "write", tool: "customers.create" };
  if (ADVANCE_OPPORTUNITY.some((p) => p.test(trimmed)))
    return { kind: "write", tool: "opportunities.advance" };
  if (CREATE_OPPORTUNITY.some((p) => p.test(trimmed)))
    return { kind: "write", tool: "opportunities.create" };
  if (UPDATE_EMPLOYEE.some((p) => p.test(trimmed)))
    return { kind: "write", tool: "employees.update" };
  if (CREATE_EMPLOYEE.some((p) => p.test(trimmed)))
    return { kind: "write", tool: "employees.create" };
  if (CREATE_PURCHASE_REQUEST.some((p) => p.test(trimmed)))
    return { kind: "write", tool: "purchase_requests.create_draft" };
  if (RECEIVE.some((p) => p.test(trimmed)))
    return { kind: "write", tool: "receipts.receive" };
  if (CREATE_ATTENDANCE_REQUEST.some((p) => p.test(trimmed)))
    return { kind: "write", tool: "attendance.create_request" };
  if (CREATE_PAYROLL_PERIOD.some((p) => p.test(trimmed)))
    return { kind: "write", tool: "payroll.create_period" };
  if (COMPUTE_PAYROLL.some((p) => p.test(trimmed)))
    return { kind: "write", tool: "payroll.compute_run" };
  // Destructive verbs are never routed to a proposal from bare chat text.
  if (/xóa|xoá|delete|remove/i.test(trimmed)) return { kind: "unclear" };
  return { kind: "read" };
}

const TOOL_LABELS_VI: Record<ClientAiWriteToolId, string> = {
  "materials.create": "Tạo vật tư",
  "materials.update_note": "Sửa ghi chú vật tư",
  "materials.soft_delete": "Xóa vật tư",
  "customers.create": "Tạo khách hàng",
  "customers.soft_delete": "Xóa khách hàng",
  "contacts.create": "Tạo liên hệ",
  "opportunities.create": "Tạo cơ hội",
  "opportunities.advance": "Chuyển giai đoạn cơ hội",
  "employees.create": "Tạo nhân viên",
  "employees.update": "Sửa thông tin nhân viên",
  "employees.soft_delete": "Xóa nhân viên",
  "purchase_requests.create_draft": "Tạo yêu cầu mua (nháp)",
  "receipts.receive": "Nhập kho",
  "attendance.create_request": "Tạo đơn chấm công / xin nghỉ",
  "payroll.create_period": "Tạo kỳ lương",
  "payroll.compute_run": "Tính lương",
};

/** Vietnamese label for a proposal preview card. Unknown tools fall back to the raw id. */
export function aiWriteToolLabelVi(tool: string): string {
  return TOOL_LABELS_VI[tool as ClientAiWriteToolId] ?? tool;
}

const MISSING_FIELDS_HINTS: Record<string, string> = {
  "materials.create": "mã, tên và đơn vị của vật tư",
  "materials.update_note": "mã vật tư và ghi chú mới",
  "customers.create": "mã và tên khách hàng",
  "contacts.create": "mã khách hàng và tên liên hệ",
  "opportunities.create": "mã khách hàng và tên cơ hội",
  "opportunities.advance": "mã cơ hội, giai đoạn cần chuyển và phiên bản hiện tại",
  "employees.create": "mã và tên nhân viên",
  "employees.update": "mã nhân viên và thông tin liên hệ mới",
  "employees.soft_delete": "mã nhân viên và lý do xóa",
  "purchase_requests.create_draft": "mã vật tư và số lượng cần mua",
  "receipts.receive": "mã yêu cầu mua đã duyệt và phiên bản hiện tại",
  "attendance.create_request": "loại đơn, thời gian và lý do",
  "payroll.create_period": "mã, tên và khoảng thời gian của kỳ lương",
  "payroll.compute_run": "mã kỳ lương và bộ quy tắc tính lương",
};

/** What to ask the user for when a proposal fails for missing fields. */
export function aiWriteToolMissingFieldsHint(tool: string): string {
  return MISSING_FIELDS_HINTS[tool] ?? "thông tin còn thiếu";
}

/**
 * Tools that stop at `pending_approval` and need a different approver
 * (Decision 3). Mirrors `requiresSecondApprover` in ai-write-tools.ts.
 */
const SECOND_APPROVER_TOOLS: ReadonlySet<string> = new Set([
  "materials.soft_delete",
  "customers.soft_delete",
  "employees.soft_delete",
  "receipts.receive",
  "attendance.create_request",
  "payroll.create_period",
  "payroll.compute_run",
]);

export function aiWriteToolRequiresSecondApprover(tool: string): boolean {
  return SECOND_APPROVER_TOOLS.has(tool);
}
