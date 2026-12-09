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

import type { FeatureAction } from "./types";

export interface FeatureLabelInfo {
  label: string;
  description: string;
  domainLabel: string;
}

export const FEATURE_LABELS: Record<string, FeatureLabelInfo> = {
  "erp.materials": {
    label: "Quản lý vật tư",
    description:
      "Quản lý danh mục vật tư, đơn vị tính, quy cách và chia sẻ ghi chú giữa các ứng dụng.",
    domainLabel: "Quản lý nguồn lực (ERP)",
  },
  "erp.purchase_requests": {
    label: "Yêu cầu mua hàng",
    description:
      "Tạo, gửi duyệt và phê duyệt đề xuất mua vật tư theo quy trình nhiều cấp.",
    domainLabel: "Quản lý nguồn lực (ERP)",
  },
  "erp.inventory": {
    label: "Quản lý kho & Nhập hàng",
    description:
      "Ghi nhận phiếu nhập kho dựa trên yêu cầu mua đã duyệt và theo dõi tồn kho tức thời.",
    domainLabel: "Quản lý nguồn lực (ERP)",
  },
  "crm.customers": {
    label: "Quản lý khách hàng & Liên hệ",
    description:
      "Lưu trữ thông tin khách hàng doanh nghiệp, người liên hệ và lịch sử tương tác.",
    domainLabel: "Quan hệ khách hàng (CRM)",
  },
  "crm.opportunities": {
    label: "Cơ hội bán hàng",
    description:
      "Theo dõi quy trình bán hàng qua từng giai đoạn từ tạo mới, đánh giá tới thành công.",
    domainLabel: "Quan hệ khách hàng (CRM)",
  },
  "hr.payroll": {
    label: "Tiền lương",
    description:
      "Quản lý bộ quy tắc tính lương, kỳ lương, lô đầu vào, chạy tính lương và xem phiếu lương cá nhân.",
    domainLabel: "Nhân sự (HR)",
  },
  "hr.employees": {
    label: "Nhân viên",
    description:
      "Quản lý hồ sơ, trạng thái và thông tin công việc của nhân viên.",
    domainLabel: "Quản lý nhân sự (HR)",
  },
  "hr.attendance": {
    label: "Chấm công",
    description:
      "Quản lý ca làm việc, phân ca, ghi nhận chấm công, đơn từ và kỳ công.",
    domainLabel: "Nhân sự (HR)",
  },
};

export const PRESET_LABELS: Record<
  string,
  { label: string; description: string }
> = {
  erp: {
    label: "Bắt đầu với ERP",
    description:
      "Gợi ý sẵn bộ 3 chức năng: Quản lý vật tư, Yêu cầu mua hàng và Quản lý kho.",
  },
  crm: {
    label: "Bắt đầu với CRM",
    description:
      "Gợi ý sẵn bộ 2 chức năng: Quản lý khách hàng và Cơ hội bán hàng.",
  },
  hr: {
    label: "Bắt đầu với HR",
    description:
      "Gợi ý hồ sơ nhân viên, chấm công và các chức năng nhân sự khả dụng.",
  },
  blank: {
    label: "Tạo từ trống",
    description:
      "Không chọn sẵn chức năng nào; tự do lựa chọn và tùy biến cấu hình theo nhu cầu riêng.",
  },
};

export const RESOURCE_LABELS: Record<string, string> = {
  materials: "Vật tư",
  requests: "Yêu cầu mua",
  receipts: "Phiếu nhập",
  stock: "Tồn kho",
  customers: "Khách hàng",
  contacts: "Người liên hệ",
  opportunities: "Cơ hội",
  employees: "Nhân viên",
  rules: "Bộ quy tắc",
  periods: "Kỳ lương",
  inputs: "Đầu vào lương",
  runs: "Lần tính lương",
  payslips: "Phiếu lương",
};

const ATTENDANCE_RESOURCE_LABELS: Record<string, string> = {
  shifts: "Ca làm việc",
  assignments: "Phân ca",
  calendar: "Lịch nghỉ/lễ",
  events: "Sự kiện chấm công",
  requests: "Đơn chấm công",
  periods: "Kỳ công",
};

export const ACTION_LABELS: Record<string, string> = {
  read: "xem",
  create: "tạo",
  update_note: "sửa ghi chú",
  submit: "gửi duyệt",
  approve: "phê duyệt",
  reject: "từ chối",
  receive: "nhận",
  create_contact: "thêm liên hệ",
  advance: "chuyển bước",
  import: "nhập dữ liệu",
  compute: "tính lương",
  update: "cập nhật",
  delete: "xóa",
  restore: "khôi phục",
  list: "xem danh sách",
  export: "xuất dữ liệu",
  close: "đóng",
  reopen: "mở lại",
  link_account: "liên kết tài khoản",
  provision_account: "tạo tài khoản đăng nhập",
  sync: "đồng bộ",
  record_self: "ghi nhận công của mình",
  read_self: "xem dữ liệu của mình",
  read_team: "xem lịch đội",
  change: "sửa ca",
  manage: "quản lý",
  create_self: "tạo đơn của mình",
  review: "đối soát",
  confirm: "xác nhận công",
  reconcile: "lập phiên đối soát",
};

export function formatResourceLabel(
  resource: string,
  featureId?: string,
): string {
  if (featureId === "hr.attendance") {
    return ATTENDANCE_RESOURCE_LABELS[resource] || "Dữ liệu chấm công";
  }
  return RESOURCE_LABELS[resource] || resource;
}

export function formatActionLabel(action: string): string {
  return ACTION_LABELS[action] || action;
}

/**
 * Định dạng danh sách hành động gom nhóm theo từng resource:
 * Ví dụ: "Phiếu nhập: nhận, xem · Tồn kho: xem"
 */
export function formatFeatureActionsByResource(
  actions: FeatureAction[],
  featureId?: string,
): string {
  if (!actions || actions.length === 0) return "";
  const groups = new Map<string, string[]>();
  for (const a of actions) {
    const list = groups.get(a.resource) || [];
    list.push(formatActionLabel(a.action));
    groups.set(a.resource, list);
  }
  return Array.from(groups.entries())
    .map(
      ([resource, actionLabels]) =>
        `${formatResourceLabel(resource, featureId)}: ${actionLabels.join(", ")}`,
    )
    .join(" · ");
}

/**
 * Returns user-friendly Vietnamese label for a feature id.
 * Falls back to feature id if not found in dictionary.
 */
export function getFeatureLabel(featureId: string): string {
  return FEATURE_LABELS[featureId]?.label ?? featureId;
}

/**
 * Returns description for a feature id, falling back to empty string.
 */
export function getFeatureDescription(featureId: string): string {
  return FEATURE_LABELS[featureId]?.description ?? "";
}

/**
 * Returns domain label for a domain code.
 */
export function getDomainLabel(domain: string): string {
  if (domain === "erp") return "Quản lý nguồn lực (ERP)";
  if (domain === "crm") return "Quan hệ khách hàng (CRM)";
  if (domain === "hr") return "Nhân sự (HR)";
  return domain.toUpperCase();
}
