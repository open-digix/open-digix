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
 * Cấu hình mặc định "đầy đủ" cho ứng dụng mới tạo từ Builder.
 *
 * Từ các chức năng đã chọn, tạo sẵn:
 * - vai trò nghiệp vụ theo mảng (ERP: buyer, approver, warehouse; CRM: sales) với quyền
 *   tick sẵn theo bảng vai trò mẫu (`presetPermissions`) và quyền hệ thống "Dùng trợ lý AI";
 * - mỗi tài nguyên của chức năng là một trang, có bảng xem + form/nút cho từng thao tác ghi;
 * - ẩn/hiện theo quyền: khối chỉ hiện với vai trò có quyền tương ứng, trang hiện với vai trò
 *   thấy được ít nhất một khối (tick sẵn ở "Vai trò được xem" của Cấu hình trang).
 *
 * Thao tác không vai trò nào có quyền không tạo khối, vì backend báo lỗi NO_VISIBLE_ROLE.
 * Tài nguyên con (người liên hệ) không có trang riêng: thao tác trong chi tiết khách hàng.
 * Vai trò hệ thống (designer, publisher) không đưa vào: backend không cho gán quyền nghiệp vụ.
 */

import { presetPermissions } from "./role-presets";
import type {
  AppDraftComponent,
  AppDraftPage,
  AppDraftRole,
  CatalogFeature,
  FeatureDomain,
} from "./types";

/** Vai trò mẫu thuộc mảng nghiệp vụ nào (sales có quyền xem vật tư nhưng không phải vai trò ERP). */
const DEFAULT_ROLE_DOMAINS: ReadonlyArray<{
  id: string;
  domain: FeatureDomain;
}> = [
  { id: "buyer", domain: "erp" },
  { id: "approver", domain: "erp" },
  { id: "warehouse", domain: "erp" },
  { id: "sales", domain: "crm" },
  { id: "payroll_maker", domain: "hr" },
  { id: "payroll_approver", domain: "hr" },
  { id: "employee", domain: "hr" },
  { id: "hr_manager", domain: "hr" },
];

const DEFAULT_SYSTEM_PERMISSIONS = ["ai.ask", "ai.runtime_data.read"] as const;

const RESOURCE_PAGE_LABELS: Record<string, string> = {
  materials: "Vật tư",
  requests: "Yêu cầu mua",
  receipts: "Phiếu nhập kho",
  stock: "Tồn kho",
  customers: "Khách hàng",
  contacts: "Liên hệ",
  opportunities: "Cơ hội",
  rules: "Bộ quy tắc lương",
  periods: "Kỳ lương",
  payslips: "Phiếu lương của tôi",
  employees: "Nhân viên",
  shifts: "Ca làm việc",
  assignments: "Phân ca",
  events: "Sự kiện chấm công",
};

/** Nhãn tài nguyên phụ thuộc chức năng để HR không bị nhầm với yêu cầu mua/kỳ lương. */
const FEATURE_RESOURCE_PAGE_LABELS: Record<string, Record<string, string>> = {
  "hr.employees": { employees: "Hồ sơ nhân viên" },
  "hr.attendance": {
    shifts: "Ca làm việc",
    assignments: "Phân ca",
    events: "Bảng chấm công",
    requests: "Đơn chấm công",
    periods: "Kỳ công",
  },
};

/** Tài nguyên con: đã có trong màn chi tiết bản ghi cha (liên hệ nằm trong chi tiết khách hàng). */
const CHILD_RESOURCES = new Set(["contacts"]);

/**
 * Tài nguyên chỉ là quyền, chưa có màn riêng: không sinh trang mặc định
 * (vd. lịch nghỉ/lễ của Chấm công được quản lý qua API, chưa có UI).
 */
const PERMISSION_ONLY_RESOURCES: Record<string, ReadonlySet<string>> = {
  "hr.attendance": new Set(["calendar"]),
};

/** Hành động chỉ đọc theo phạm vi: là quyền xem, không sinh nút thao tác. */
const READ_SCOPE_ACTIONS = new Set(["read_self", "read_team"]);

/** Nhãn tiếng Việt cho nút thao tác, để người dùng không thấy tên kỹ thuật. */
const ACTION_COMPONENT_LABELS: Record<string, string> = {
  submit: "Gửi duyệt",
  approve: "Phê duyệt",
  reject: "Từ chối",
  receive: "Nhập kho",
  advance: "Chuyển giai đoạn",
  update_note: "Cập nhật ghi chú",
  import: "Nhập dữ liệu",
  compute: "Tính lương",
  update: "Cập nhật",
};

const RESOURCE_PAGE_PATHS: Record<string, string> = {
  materials: "vat-tu",
  requests: "yeu-cau-mua",
  receipts: "nhap-kho",
  stock: "ton-kho",
  customers: "khach-hang",
  contacts: "lien-he",
  opportunities: "co-hoi",
  rules: "quy-tac-luong",
  periods: "ky-luong",
  payslips: "phieu-luong",
  employees: "nhan-su",
  shifts: "ca-lam-viec",
  assignments: "phan-ca",
  events: "bang-cham-cong",
};

const FEATURE_RESOURCE_PAGE_PATHS: Record<string, Record<string, string>> = {
  "hr.attendance": {
    requests: "don-cham-cong",
    periods: "ky-cong",
  },
};

/**
 * Chức năng có màn nghiệp vụ riêng (ví dụ Tiền lương ở /app/<id>/tien-luong):
 * trang mặc định chỉ có bảng xem cho các tài nguyên đã có endpoint runtime,
 * còn thao tác ghi làm ở màn riêng.
 */
const READ_ONLY_FEATURE_RESOURCES: Record<string, ReadonlySet<string>> = {
  "hr.payroll": new Set(["periods", "rules", "payslips"]),
};

function toId(value: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const withLetter = /^[a-z]/.test(cleaned) ? cleaned : `p-${cleaned}`;
  return withLetter.slice(0, 64);
}

export interface DefaultAppLayout {
  roles: AppDraftRole[];
  pages: AppDraftPage[];
}

export function buildDefaultRoles(
  features: readonly CatalogFeature[],
): AppDraftRole[] {
  const domains = new Set(features.map((f) => f.domain));
  const roles: AppDraftRole[] = [];
  for (const { id, domain } of DEFAULT_ROLE_DOMAINS) {
    if (!domains.has(domain)) continue;
    const permissions = presetPermissions(id, features);
    if (permissions.length === 0) continue;
    roles.push({
      id,
      permissions: [...permissions, ...DEFAULT_SYSTEM_PERMISSIONS],
    });
  }
  if (features.some((feature) => feature.id === "hr.attendance")) {
    for (const id of ["approver", "attendance_manager"]) {
      if (roles.some((role) => role.id === id)) continue;
      const permissions = presetPermissions(id, features);
      if (permissions.length > 0) {
        roles.push({
          id,
          permissions: [...permissions, ...DEFAULT_SYSTEM_PERMISSIONS],
        });
      }
    }
  }
  return roles;
}

function rolesWith(
  roles: readonly AppDraftRole[],
  permission: string,
): string[] {
  return roles
    .filter((r) => r.permissions.includes(permission))
    .map((r) => r.id);
}

export function buildDefaultPages(
  features: readonly CatalogFeature[],
  roles: readonly AppDraftRole[],
): AppDraftPage[] {
  const pages: AppDraftPage[] = [];
  const usedPageIds = new Set<string>();

  // Tạo trang Tổng quan HPDI (menuOrder: 0) cho ERP / CRM theo các feature đã chọn
  const overviewComponents: AppDraftComponent[] = [];
  const addOverviewBlock = (
    id: string,
    type: AppDraftComponent["type"],
    zone: "H" | "P" | "D" | "I",
    featureId: string,
    resource: string,
    label: string,
    permission: string,
  ) => {
    const visible = rolesWith(roles, permission);
    if (visible.length === 0) return;
    overviewComponents.push({
      id,
      type,
      componentVersion: 1,
      featureId,
      resource,
      zone,
      label,
      order: overviewComponents.length,
      visibleToRoles: visible,
      hidden: false,
    });
  };

  const hasErpPr = features.some((f) => f.id === "erp.purchase_requests");
  const hasErpInv = features.some((f) => f.id === "erp.inventory");
  const hasErpMat = features.some((f) => f.id === "erp.materials");
  const hasCrmOpp = features.some((f) => f.id === "crm.opportunities");
  const hasCrmCust = features.some((f) => f.id === "crm.customers");

  if (hasErpPr) {
    addOverviewBlock(
      "erp_my_tasks",
      "my_tasks",
      "H",
      "erp.purchase_requests",
      "requests",
      "Việc của tôi (Mua hàng)",
      "erp.purchase_requests.requests.read",
    );
    addOverviewBlock(
      "erp_process_guard",
      "process_guard",
      "P",
      "erp.purchase_requests",
      "requests",
      "Quy trình & Kiểm soát mua hàng",
      "erp.purchase_requests.requests.read",
    );
    addOverviewBlock(
      "erp_requests_metric",
      "metric",
      "D",
      "erp.purchase_requests",
      "requests",
      "Yêu cầu mua hàng",
      "erp.purchase_requests.requests.read",
    );
    addOverviewBlock(
      "erp_context_ai",
      "context_assistant",
      "I",
      "erp.purchase_requests",
      "requests",
      "Trợ lý ngữ cảnh ERP",
      "erp.purchase_requests.requests.read",
    );
  } else if (hasErpInv) {
    addOverviewBlock(
      "erp_stock_metric",
      "metric",
      "D",
      "erp.inventory",
      "stock",
      "Tồn kho vật tư",
      "erp.inventory.stock.read",
    );
    addOverviewBlock(
      "erp_inv_ai",
      "context_assistant",
      "I",
      "erp.inventory",
      "stock",
      "Trợ lý ngữ cảnh Kho",
      "erp.inventory.stock.read",
    );
  } else if (hasErpMat) {
    addOverviewBlock(
      "erp_mat_metric",
      "metric",
      "D",
      "erp.materials",
      "materials",
      "Danh mục vật tư",
      "erp.materials.materials.read",
    );
    addOverviewBlock(
      "erp_mat_ai",
      "context_assistant",
      "I",
      "erp.materials",
      "materials",
      "Trợ lý ngữ cảnh Vật tư",
      "erp.materials.materials.read",
    );
  }
  if (hasErpInv && hasErpPr) {
    addOverviewBlock(
      "erp_stock_metric",
      "metric",
      "D",
      "erp.inventory",
      "stock",
      "Tồn kho vật tư",
      "erp.inventory.stock.read",
    );
  }

  if (hasCrmOpp) {
    addOverviewBlock(
      "crm_my_tasks",
      "my_tasks",
      "H",
      "crm.opportunities",
      "opportunities",
      "Việc của tôi (Cơ hội)",
      "crm.opportunities.opportunities.read",
    );
    addOverviewBlock(
      "crm_process_guard",
      "process_guard",
      "P",
      "crm.opportunities",
      "opportunities",
      "Pipeline & Rào chắn chuyển bước",
      "crm.opportunities.opportunities.read",
    );
    addOverviewBlock(
      "crm_opp_metric",
      "metric",
      "D",
      "crm.opportunities",
      "opportunities",
      "Cơ hội bán hàng",
      "crm.opportunities.opportunities.read",
    );
    addOverviewBlock(
      "crm_context_ai",
      "context_assistant",
      "I",
      "crm.opportunities",
      "opportunities",
      "Trợ lý ngữ cảnh CRM",
      "crm.opportunities.opportunities.read",
    );
  }
  if (hasCrmCust) {
    addOverviewBlock(
      "crm_cust_metric",
      "metric",
      "D",
      "crm.customers",
      "customers",
      "Khách hàng",
      "crm.customers.customers.read",
    );
    if (!hasCrmOpp) {
      addOverviewBlock(
        "crm_cust_ai",
        "context_assistant",
        "I",
        "crm.customers",
        "customers",
        "Trợ lý ngữ cảnh CRM",
        "crm.customers.customers.read",
      );
    }
  }
  if (features.some((feature) => feature.id.startsWith("hr."))) {
    const hrFeature = features.find((f) => f.id.startsWith("hr."))!;
    const hrReadPerm =
      hrFeature.actions.find((a) => a.action === "read")?.permission ??
      hrFeature.permissions[0];
    if (hrReadPerm) {
      addOverviewBlock(
        "hr_overview_ai",
        "context_assistant",
        "I",
        hrFeature.id,
        hrFeature.resources[0] || "employees",
        "Trợ lý ngữ cảnh Nhân sự",
        hrReadPerm,
      );
    }
  }

  if (overviewComponents.length > 0 || features.length > 0) {
    const overviewRoles =
      overviewComponents.length > 0
        ? [...new Set(overviewComponents.flatMap((c) => c.visibleToRoles ?? []))]
        : roles.map((r) => r.id);
    usedPageIds.add("tong-quan");
    pages.push({
      id: "tong-quan",
      label: "Tổng quan",
      path: "tong-quan",
      layout: "hpdi_overview",
      menuOrder: 0,
      visibleToRoles: overviewRoles,
      hidden: false,
      components: overviewComponents,
    });
  }

  for (const feature of features) {
    const readOnly = READ_ONLY_FEATURE_RESOURCES[feature.id];
    for (const resource of feature.resources) {
      if (CHILD_RESOURCES.has(resource)) continue;
      if (PERMISSION_ONLY_RESOURCES[feature.id]?.has(resource)) continue;
      if (readOnly && !readOnly.has(resource)) continue;
      const actions = feature.actions.filter((a) => a.resource === resource);
      const components: AppDraftComponent[] = [];
      const pushComponent = (
        type: AppDraftComponent["type"],
        action: string | undefined,
        permission: string,
      ) => {
        if (!feature.components.includes(type)) return;
        const visible = rolesWith(roles, permission);
        if (visible.length === 0) return;
        components.push({
          id: toId(`${resource}_${type}${action ? `_${action}` : ""}`),
          type,
          componentVersion: 1,
          featureId: feature.id,
          resource,
          ...(action ? { action } : {}),
          ...(type === "action" && action && ACTION_COMPONENT_LABELS[action]
            ? { label: ACTION_COMPONENT_LABELS[action] }
            : {}),
          zone: "main",
          order: components.length,
          visibleToRoles: visible,
          hidden: false,
        });
      };

      // Thao tác ghi: "create*" dùng form, còn lại dùng nút thao tác.
      for (const act of actions) {
        if (act.action === "read" || READ_SCOPE_ACTIONS.has(act.action) || readOnly) continue;
        const type =
          act.action.startsWith("create") && feature.components.includes("form")
            ? "form"
            : "action";
        pushComponent(type, act.action, act.permission);
      }
      const read = actions.find((a) => a.action === "read");
      if (read) {
        pushComponent("table", undefined, read.permission);
      }

      if (components.length === 0) continue;

      const pageRoles = [
        ...new Set(components.flatMap((c) => c.visibleToRoles ?? [])),
      ];
      let pageId = toId(
        FEATURE_RESOURCE_PAGE_PATHS[feature.id]?.[resource] ??
          RESOURCE_PAGE_PATHS[resource] ??
          `${feature.id.split(".").pop()}-${resource}`,
      );
      while (usedPageIds.has(pageId))
        pageId = toId(`${pageId}-${feature.id.split(".")[0]}`);
      usedPageIds.add(pageId);

      pages.push({
        id: pageId,
        label:
          FEATURE_RESOURCE_PAGE_LABELS[feature.id]?.[resource] ??
          RESOURCE_PAGE_LABELS[resource] ??
          resource,
        path: pageId,
        layout: components.some((c) => c.type === "action")
          ? "two_columns"
          : "single",
        menuOrder: pages.length,
        visibleToRoles: pageRoles,
        hidden: false,
        components: components.map((c) =>
          c.type === "action" ? { ...c, zone: "side" } : c,
        ),
      });
    }
  }
  return pages;
}

/** Vai trò + trang mặc định cho các chức năng đã chọn khi tạo ứng dụng mới. */
export function buildDefaultAppLayout(
  features: readonly CatalogFeature[],
): DefaultAppLayout {
  const roles = buildDefaultRoles(features);
  return { roles, pages: buildDefaultPages(features, roles) };
}

/**
 * Vai trò có quyền thao tác của một khối (form/nút: theo action; bảng/chi tiết/số liệu: quyền xem).
 * Dùng để tick sẵn "Vai trò được xem" khi thêm hoặc đổi khối trong Cấu hình trang (#188).
 */
export function rolesForComponent(
  roles: readonly AppDraftRole[],
  feature: CatalogFeature | undefined,
  component: Pick<AppDraftComponent, "type" | "resource" | "action">,
): string[] {
  if (!feature) return [];
  const readOnly =
    component.type === "table" ||
    component.type === "detail" ||
    component.type === "metric" ||
    component.type === "my_tasks" ||
    component.type === "process_guard" ||
    component.type === "context_assistant";
  const action = readOnly ? "read" : component.action;
  if (!action) return [];
  const binding = feature.actions.find(
    (a) => a.resource === component.resource && a.action === action,
  );
  return binding ? rolesWith(roles, binding.permission) : [];
}

/**
 * Tick sẵn vai trò cho khối thứ `compIdx` và mở rộng "Vai trò được xem" của trang cho khớp.
 * Không vai trò nào có quyền thì để trống (người dùng tự cấp quyền ở thẻ Vai trò).
 */
export function applyAutoRolesToComponent(
  page: AppDraftPage,
  compIdx: number,
  roles: readonly AppDraftRole[],
  catalogFeatures: readonly CatalogFeature[],
): AppDraftPage {
  const comp = page.components[compIdx];
  if (!comp || roles.length === 0) return page;
  const feature = catalogFeatures.find((f) => f.id === comp.featureId);
  const compRoles = rolesForComponent(roles, feature, comp);
  const components = page.components.map((c, i) =>
    i === compIdx
      ? { ...c, visibleToRoles: compRoles.length > 0 ? compRoles : undefined }
      : c,
  );
  if (compRoles.length === 0) return { ...page, components };
  const pageRoles = [
    ...new Set([...(page.visibleToRoles ?? []), ...compRoles]),
  ];
  return { ...page, components, visibleToRoles: pageRoles };
}
