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

import type { PageConfig } from "./types";

export const PAGE_ICONS = [
  ["file", "Trang chung"],
  ["coins", "Tiền lương"],
  ["users", "Nhân sự"],
  ["id-card", "Hồ sơ nhân viên"],
  ["dashboard", "Tổng quan"],
  ["handshake", "Khách hàng"],
  ["cart", "Mua hàng"],
  ["package", "Kho hàng"],
  ["inbox", "Phiếu nhập kho"],
  ["toolbox", "Vật tư"],
  ["trending", "Cơ hội"],
  ["chart", "Báo cáo"],
  ["check", "Công việc"],
  ["form", "Biểu mẫu"],
  ["calendar", "Lịch ca"],
  ["assignment", "Phân ca"],
  ["clock", "Bảng chấm công"],
  ["timer", "Chấm công"],
  ["clipboard", "Đơn chấm công"],
  ["calendar-check", "Kỳ công"],
  ["sliders", "Bộ quy tắc lương"],
  ["receipt", "Phiếu lương"],
  ["wallet", "Kỳ lương"],
  ["file-input", "Nhập thủ công"],
] as const;

export type PageIconName = (typeof PAGE_ICONS)[number][0];

const LEGACY_EMOJI: Record<string, PageIconName> = {
  "📄": "file",
  "💰": "coins",
  "👥": "users",
  "🤝": "handshake",
  "🛒": "cart",
  "📦": "package",
  "🧰": "toolbox",
  "📈": "trending",
  "📊": "chart",
  "✅": "check",
};

const ICON_RULES: Array<[RegExp, PageIconName]> = [
  [/payroll|salary|payslip|luong|phieu_luong/i, "coins"],
  [/employee|staff|nhan_vien/i, "id-card"],
  [/nhansu|nhan_su/i, "users"],
  // Co hoi phai dung truoc khach hang: trang co hoi cung chua "crm".
  [/opportunit|deal|co_hoi/i, "trending"],
  [/customer|crm|khach_hang/i, "handshake"],
  [/purchase|request|yeu_cau_mua/i, "cart"],
  [/receipt|phieu_nhap|nhap_kho/i, "inbox"],
  [/inventory|stock|warehouse|kho|ton_kho/i, "package"],
  [/material|product|vat_tu|san_pham/i, "toolbox"],
  [/report|analytics|bao_cao|thong_ke/i, "chart"],
  [/task|workflow|cong_viec/i, "check"],
  [/form|bieu_mau/i, "form"],
];

/** Uses the explicit choice first; otherwise derives a menu icon from the page's function. */
export function getPageIcon(page: PageConfig): PageIconName {
  if (page.icon) {
    const choice = LEGACY_EMOJI[page.icon] ?? page.icon;
    if (PAGE_ICONS.some(([name]) => name === choice))
      return choice as PageIconName;
  }
  if (
    page.layout === "hpdi_overview" ||
    page.id === "tong-quan" ||
    page.path === "/tong-quan" ||
    page.path === "tong-quan"
  ) {
    return "dashboard";
  }
  const attendanceComponents = page.components.filter(
    (component) => component.featureId === "hr.attendance",
  );
  if (
    attendanceComponents.length > 0 &&
    attendanceComponents.length === page.components.length
  ) {
    const resource = attendanceComponents[0].resource;
    if (resource === "shifts") return "calendar";
    if (resource === "assignments") return "assignment";
    if (resource === "events") return "clock";
    if (resource === "requests") return "clipboard";
    if (resource === "periods") return "calendar-check";
  }
  const inventoryComponents = page.components.filter(
    (component) => component.featureId === "erp.inventory",
  );
  if (
    inventoryComponents.length > 0 &&
    inventoryComponents.length === page.components.length
  ) {
    if (inventoryComponents.every((c) => c.resource === "receipts"))
      return "inbox";
    if (inventoryComponents.every((c) => c.resource === "stock"))
      return "package";
  }
  const payrollComponents = page.components.filter(
    (component) => component.featureId === "hr.payroll",
  );
  if (
    payrollComponents.length > 0 &&
    payrollComponents.length === page.components.length
  ) {
    const resource = payrollComponents[0].resource;
    if (resource === "rules") return "sliders";
    if (resource === "periods") return "calendar";
    if (resource === "payslips") return "receipt";
  }
  const context = [
    page.label,
    page.path,
    ...page.components.flatMap((component) => [
      component.featureId,
      component.resource,
      component.type,
      component.label ?? "",
    ]),
  ].join(" ");

  return ICON_RULES.find(([pattern]) => pattern.test(context))?.[1] ?? "file";
}
