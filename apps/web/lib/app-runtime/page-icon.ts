import type { PageConfig } from "./types";

export const PAGE_ICONS = [
  ["file", "Trang chung"],
  ["coins", "Tiền lương"],
  ["users", "Nhân sự"],
  ["handshake", "Khách hàng"],
  ["cart", "Mua hàng"],
  ["package", "Kho hàng"],
  ["toolbox", "Vật tư"],
  ["trending", "Cơ hội"],
  ["chart", "Báo cáo"],
  ["check", "Công việc"],
  ["form", "Biểu mẫu"],
] as const;

export type PageIconName = (typeof PAGE_ICONS)[number][0];

const LEGACY_EMOJI: Record<string, PageIconName> = {
  "📄": "file", "💰": "coins", "👥": "users", "🤝": "handshake",
  "🛒": "cart", "📦": "package", "🧰": "toolbox", "📈": "trending",
  "📊": "chart", "✅": "check",
};

const ICON_RULES: Array<[RegExp, PageIconName]> = [
  [/payroll|salary|payslip|luong|phieu_luong/i, "coins"],
  [/employee|staff|nhan_vien|nhansu|nhan_su/i, "users"],
  [/customer|crm|khach_hang/i, "handshake"],
  [/purchase|request|yeu_cau_mua/i, "cart"],
  [/inventory|stock|warehouse|kho|ton_kho/i, "package"],
  [/material|product|vat_tu|san_pham/i, "toolbox"],
  [/opportunit|deal|co_hoi/i, "trending"],
  [/report|analytics|bao_cao|thong_ke/i, "chart"],
  [/task|workflow|cong_viec/i, "check"],
  [/form|bieu_mau/i, "form"],
];

/** Uses the explicit choice first; otherwise derives a menu icon from the page's function. */
export function getPageIcon(page: PageConfig): PageIconName {
  if (page.icon) {
    const choice = LEGACY_EMOJI[page.icon] ?? page.icon;
    if (PAGE_ICONS.some(([name]) => name === choice)) return choice as PageIconName;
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
