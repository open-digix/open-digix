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

export const STAGE_ORDER = ["new", "qualified", "proposal", "won"] as const;
export type OpportunityStage = (typeof STAGE_ORDER)[number];

export const STAGE_LABELS: Record<string, string> = {
  new: "Mới",
  qualified: "Đã xác định",
  proposal: "Đề xuất",
  won: "Thắng",
};

export const EMPLOYEE_STATUS_LABELS: Record<string, string> = {
  active: "Đang làm việc",
  on_leave: "Nghỉ phép",
  suspended: "Tạm ngưng",
  terminated: "Đã nghỉ việc",
  inactive: "Đã nghỉ",
};

export const EMPLOYEE_ACCOUNT_LINK_LABELS: Record<string, string> = {
  pending: "Đang liên kết",
  linked: "Đã liên kết",
  failed: "Liên kết thất bại",
  revoked: "Đã thu hồi",
};

export const REQUEST_STATUS_CONFIG: Record<string, { label: string; className: string }> = {
  draft: { label: "Nháp", className: "draft" },
  submitted: { label: "Chờ duyệt", className: "draft" },
  pending: { label: "Chờ duyệt", className: "draft" },
  approved: { label: "Đã duyệt", className: "published" },
  rejected: { label: "Từ chối", className: "draft" },
  active: { label: "Hoạt động", className: "published" },
  lead: { label: "Tiềm năng", className: "draft" },
  completed: { label: "Hoàn thành", className: "published" },
};

const RUNTIME_STATUS_LABELS: Record<string, string> = {
  draft: "Nháp",
  pending: "Chờ duyệt",
  submitted: "Chờ duyệt",
  approved: "Đã duyệt",
  rejected: "Từ chối",
  active: "Hoạt động",
  inactive: "Không hoạt động",
  open: "Đang mở",
  closed: "Đã chốt",
  lead: "Tiềm năng",
  new: "Mới",
  qualified: "Đã xác định",
  proposal: "Đề xuất",
  won: "Thắng",
  negotiation: "Đàm phán",
  qualification: "Đánh giá",
  completed: "Hoàn thành",
  blocked: "Bị chặn",
  failed: "Thất bại",
  error: "Lỗi",
  superseded: "Đã thay thế",
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Returns a human label for runtime enum values without leaking backend codes. */
export function formatRuntimeStatusVi(value: unknown, fallback = "Đang xử lý"): string {
  const key = String(value ?? "").trim().toLowerCase();
  return key ? RUNTIME_STATUS_LABELS[key] ?? fallback : fallback;
}

/** Hides UUID-like identifiers while preserving business codes such as PR-001 or NV-001. */
export function formatRuntimeIdentifier(value: unknown, fallback = "—"): string {
  const text = String(value ?? "").trim();
  if (!text || UUID_PATTERN.test(text)) return fallback;
  return text;
}

/** Picks a safe title for generic runtime cards and task lists. */
export function formatRuntimeRecordTitle(
  item: Record<string, unknown>,
  resource: string,
): string {
  const candidates = [
    item.fullName,
    item.full_name,
    item.name,
    item.title,
    item.customerName,
    item.customer_name,
    item.customer_code,
    item.sku,
    item.code,
    item.businessRecordId,
    item.business_record_id,
  ];
  for (const candidate of candidates) {
    const display = formatRuntimeIdentifier(candidate, "");
    if (display) return display;
  }
  if (resource === "requests" || resource === "purchase-requests" || resource === "purchase_requests") {
    return "Yêu cầu mua";
  }
  if (resource === "receipts") return "Phiếu nhập kho";
  if (resource === "tasks" || resource === "workflow_tasks" || resource === "workflow-tasks") {
    return "Công việc cần xử lý";
  }
  if (resource === "opportunities" || resource === "deals") return "Cơ hội bán hàng";
  return "Bản ghi";
}

export function formatRuntimeRoleVi(value: unknown): string {
  const labels: Record<string, string> = {
    buyer: "Người mua hàng",
    approver: "Người duyệt",
    warehouse: "Thủ kho",
    sales: "Nhân viên kinh doanh",
    manager: "Quản lý",
    hr_manager: "Quản lý nhân sự",
    payroll_maker: "Người lập lương",
    payroll_approver: "Người duyệt lương",
  };
  return labels[String(value ?? "").trim().toLowerCase()] ?? "Người xử lý";
}

export const COLUMN_LABELS: Record<string, string> = {
  employeeCode: "Mã nhân viên",
  employee_code: "Mã nhân viên",
  fullName: "Họ và tên",
  full_name: "Họ và tên",
  workEmail: "Email công việc",
  work_email: "Email công việc",
  workPhone: "Số điện thoại",
  work_phone: "Số điện thoại",
  departmentRef: "Phòng ban",
  department_ref: "Phòng ban",
  positionRef: "Chức vụ",
  position_ref: "Chức vụ",
  employmentStatus: "Trạng thái làm việc",
  employment_status: "Trạng thái làm việc",
  accountLinked: "Tài khoản đăng nhập",
  account_linked: "Tài khoản đăng nhập",
  effectiveFrom: "Hiệu lực từ",
  effective_from: "Hiệu lực từ",
  effectiveTo: "Hiệu lực đến",
  effective_to: "Hiệu lực đến",
  startDate: "Từ ngày",
  endDate: "Đến ngày",
  revision: "Phiên bản",
  approvedAt: "Ngày duyệt",
  periodCode: "Kỳ",
  periodName: "Tên kỳ",
  gross: "Tổng thu nhập",
  deductions: "Khấu trừ",
  net: "Thực lĩnh",
  id: "Mã",
  code: "Mã",
  customer_code: "Mã KH",
  customerCode: "Mã KH",
  customer_id: "Mã KH",
  customerId: "Mã KH",
  sku: "Mã SKU",
  businessRecordId: "Mã chứng từ",
  business_record_id: "Mã chứng từ",
  purchaseRequestId: "Mã yêu cầu",
  purchase_request_id: "Mã yêu cầu",
  materialsSummary: "Vật tư",
  materials: "Vật tư",
  lines: "Vật tư",
  requesterMembershipId: "Người tạo",
  requester_membership_id: "Người tạo",
  requester: "Người tạo",
  approverMembershipId: "Người duyệt",
  approver_membership_id: "Người duyệt",
  receivedByMembershipId: "Người nhận",
  received_by_membership_id: "Người nhận",
  createdByMembershipId: "Người tạo",
  created_by_membership_id: "Người tạo",
  assigneeMembershipId: "Người xử lý",
  assignee_membership_id: "Người xử lý",
  dueAt: "Hạn xử lý",
  due_at: "Hạn xử lý",
  taskId: "Công việc",
  roleCode: "Vai trò xử lý",
  requestStatus: "Trạng thái yêu cầu",
  rejectionReason: "Lý do từ chối",
  rejection_reason: "Lý do từ chối",
  title: "Tiêu đề",
  name: "Tên",
  unit: "Đơn vị tính",
  stock: "Tồn kho",
  unitPrice: "Đơn giá (VNĐ)",
  category: "Phân loại",
  industry: "Ngành nghề",
  contactPerson: "Người liên hệ",
  phone: "Số điện thoại",
  email: "Email",
  customerName: "Khách hàng",
  value: "Giá trị (VNĐ)",
  status: "Trạng thái",
  stage: "Giai đoạn",
  lockVersion: "Phiên bản",
  lock_version: "Phiên bản",
  probability: "Xác suất (%)",
  description: "Mô tả",
  warehouse: "Kho",
  quantity: "Số lượng",
  reserved: "Đã giữ chỗ",
  createdAt: "Ngày tạo",
  created_at: "Ngày tạo",
  date: "Ngày tạo",
  updatedAt: "Ngày cập nhật",
  updated_at: "Ngày cập nhật",
  submittedAt: "Ngày gửi duyệt",
  decidedAt: "Ngày quyết định",
};

export function formatDateVi(val: unknown, includeTime = false): string {
  if (!val) return "—";
  try {
    const d = new Date(String(val));
    if (Number.isNaN(d.getTime())) return String(val);
    const day = String(d.getDate()).padStart(2, "0");
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const year = d.getFullYear();
    if (!includeTime) {
      return `${day}/${month}/${year}`;
    }
    const hours = String(d.getHours()).padStart(2, "0");
    const minutes = String(d.getMinutes()).padStart(2, "0");
    return `${day}/${month}/${year} ${hours}:${minutes}`;
  } catch {
    return String(val);
  }
}

const MOCK_MEMBERSHIP_NAMES: Record<string, string> = {
  "membership-dung": "Dũng",
  dung: "Dũng",
  "dung.demo": "Dũng",
  "membership-khoa": "Khoa",
  khoa: "Khoa",
  "membership-tuan": "Tuấn",
  tuan: "Tuấn",
  "membership-yen": "Yến",
  yen: "Yến",
  "membership-bao": "Bảo",
  bao: "Bảo",
  "membership-an": "An",
  an: "An",
  "membership-linh": "Linh",
  linh: "Linh",
};

export function renderMembershipText(id: unknown, currentId?: string): string {
  if (!id) return "—";
  const str = String(id).trim();
  if (!str) return "—";

  // Check if current user
  if (
    str === "Bạn" ||
    (currentId && (str === currentId || str.toLowerCase() === currentId.toLowerCase()))
  ) {
    return "Bạn";
  }

  // Check mock membership names (for mock mode)
  const lower = str.toLowerCase();
  if (MOCK_MEMBERSHIP_NAMES[lower]) {
    return MOCK_MEMBERSHIP_NAMES[lower];
  }

  // Already a formatted human name (contains spaces, e.g. "Nguyễn Văn Hùng")
  if (str.includes(" ")) {
    return str;
  }

  // Already formatted TV-xxxx
  if (/^TV-[0-9a-z]{4}$/i.test(str)) {
    return str.toUpperCase();
  }

  // In API mode: technical ID, UUID or membership string -> format as TV-xxxx without membership prefix
  const clean = str.replace(/^(membership[-_]|user[-_])/i, "");
  const alnum = clean.replace(/[^0-9a-z]/gi, "");
  if (alnum.length >= 4) {
    return `TV-${alnum.slice(0, 4).toLowerCase()}`;
  }
  if (clean.length > 0) {
    return `TV-${clean.slice(0, 4).toLowerCase()}`;
  }

  return str;
}

export function getNextStage(currentStage: string): OpportunityStage | null {
  const idx = STAGE_ORDER.indexOf(currentStage as OpportunityStage);
  if (idx >= 0 && idx < STAGE_ORDER.length - 1) {
    return STAGE_ORDER[idx + 1];
  }
  return null;
}

export function getMaterialsSummary(
  row: Record<string, unknown>,
  materialsMap?: Record<string, string>
): string {
  const lines = Array.isArray(row.lines) ? (row.lines as Record<string, unknown>[]) : [];
  if (lines.length > 0) {
    const firstLine = lines[0];
    const matId = String(firstLine.materialId || firstLine.material_id || "");
    const firstName =
      String(firstLine.name || "") ||
      (materialsMap && matId ? materialsMap[matId] : "") ||
      String(firstLine.sku || "") ||
      matId ||
      "Vật tư";
    if (lines.length === 1) {
      return firstName;
    }
    return `${firstName} và ${lines.length - 1} vật tư khác`;
  }
  if (row.title) return String(row.title);
  if (row.name) return String(row.name);
  return "—";
}

const HISTORY_RESULT_MAP: Record<string, { label: string; className: string }> = {
  success: { label: "Thành công", className: "published" },
  succeeded: { label: "Thành công", className: "published" },
  ok: { label: "Thành công", className: "published" },
  "thành công": { label: "Thành công", className: "published" },
  failed: { label: "Thất bại", className: "draft" },
  failure: { label: "Thất bại", className: "draft" },
  error: { label: "Thất bại", className: "draft" },
  denied: { label: "Thất bại", className: "draft" },
  forbidden: { label: "Thất bại", className: "draft" },
  rejected: { label: "Thất bại", className: "draft" },
  "thất bại": { label: "Thất bại", className: "draft" },
};

export function formatHistoryResultVi(result: unknown): { label: string; className: string } {
  if (result === null || result === undefined || String(result).trim() === "") {
    return { label: "Thành công", className: "published" };
  }
  const raw = String(result).trim();
  const key = raw.toLowerCase();
  if (HISTORY_RESULT_MAP[key]) {
    return HISTORY_RESULT_MAP[key];
  }
  return { label: raw, className: "draft" };
}

const HISTORY_ACTION_MAP: Record<string, string> = {
  create: "Tạo yêu cầu",
  created: "Tạo yêu cầu",
  submit: "Gửi duyệt yêu cầu",
  submitted: "Gửi duyệt yêu cầu",
  approve: "Phê duyệt yêu cầu",
  approved: "Phê duyệt yêu cầu",
  reject: "Từ chối yêu cầu",
  rejected: "Từ chối yêu cầu",
  receive: "Nhập kho vật tư",
  received: "Nhập kho vật tư",
  update: "Cập nhật thông tin",
  updated: "Cập nhật thông tin",
  update_note: "Cập nhật ghi chú",
  advance: "Chuyển giai đoạn",
  advanced: "Chuyển giai đoạn",
};

export function formatHistoryActionVi(action: unknown): string {
  if (action === null || action === undefined) return "Thao tác";
  const raw = String(action).trim();
  if (!raw) return "Thao tác";

  const lower = raw.toLowerCase();
  if (HISTORY_ACTION_MAP[lower]) {
    return HISTORY_ACTION_MAP[lower];
  }

  // Handle dotted/prefixed action codes like "erp.purchase_requests.requests.approve" or "purchase_request.submit"
  const lastSegment = lower.split(/[.:/]/).pop() || lower;
  if (HISTORY_ACTION_MAP[lastSegment]) {
    return HISTORY_ACTION_MAP[lastSegment];
  }

  return raw;
}
