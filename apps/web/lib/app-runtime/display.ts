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

export const COLUMN_LABELS: Record<string, string> = {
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

export function renderMembershipText(id: unknown, currentId?: string): string {
  if (!id) return "—";
  const str = String(id).trim();
  if (!str) return "—";
  if (currentId && str === currentId) return "Bạn";
  const isUuidOrLongId =
    /^[0-9a-f]{8}-[0-9a-f]{4}/i.test(str) || (str.length > 20 && !str.includes(" "));
  if (isUuidOrLongId) {
    return `${str.slice(0, 8)}...`;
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
