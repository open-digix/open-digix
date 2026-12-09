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

export const OVERVIEW_DOMAIN_ORDER = ["erp", "crm", "hr", "other"] as const;
export type OverviewDomain = (typeof OVERVIEW_DOMAIN_ORDER)[number];
export type OverviewZone = "H" | "P" | "D" | "I";

export interface OverviewMetricSpec {
  readonly id: string;
  readonly featureId: string;
  readonly resource: string;
  readonly label: string;
  readonly permission: string;
}

export interface OverviewContextOption {
  readonly id: OverviewDomain;
  readonly label: string;
  readonly featureId: string;
  readonly resource: string;
}

export interface OverviewCardSpec {
  readonly id: string;
  readonly domain: OverviewDomain;
  readonly zone: OverviewZone;
  readonly kind:
    | "my_tasks"
    | "process_guard"
    | "metric_group"
    | "hr_tasks"
    | "hr_process"
    | "hr_modules"
    | "context_assistant";
  readonly title: string;
  readonly featureId: string;
  readonly resource: string;
  readonly metrics?: readonly OverviewMetricSpec[];
  readonly contexts?: readonly OverviewContextOption[];
}

export interface OverviewRegistryEntry {
  readonly id: string;
  readonly domain: OverviewDomain;
  readonly zone: OverviewZone;
  readonly kind: Exclude<OverviewCardSpec["kind"], "metric_group" | "context_assistant">;
  readonly title: string;
  readonly requiredFeatures: readonly string[];
  readonly requiredPermissions: readonly string[];
  readonly featureId: string;
  readonly resource: string;
}

export const OVERVIEW_DOMAIN_LABELS: Record<OverviewDomain, string> = {
  erp: "Mua hàng & Kho",
  crm: "Bán hàng",
  hr: "Nhân sự",
  other: "Chung",
};

export const OVERVIEW_REGISTRY: readonly OverviewRegistryEntry[] = [
  // H · Con người
  {
    id: "erp_my_tasks",
    domain: "erp",
    zone: "H",
    kind: "my_tasks",
    title: "Việc của tôi (Mua hàng)",
    requiredFeatures: ["erp.purchase_requests"],
    requiredPermissions: ["erp.purchase_requests.requests.read"],
    featureId: "erp.purchase_requests",
    resource: "requests",
  },
  {
    id: "crm_my_tasks",
    domain: "crm",
    zone: "H",
    kind: "my_tasks",
    title: "Việc của tôi (Bán hàng)",
    requiredFeatures: ["crm.opportunities"],
    requiredPermissions: ["crm.opportunities.opportunities.read"],
    featureId: "crm.opportunities",
    resource: "opportunities",
  },
  {
    id: "hr_tasks",
    domain: "hr",
    zone: "H",
    kind: "hr_tasks",
    title: "Việc nhân sự cần xử lý",
    requiredFeatures: ["hr.attendance", "hr.payroll"],
    requiredPermissions: [
      "hr.attendance.requests.approve",
      "hr.attendance.periods.read",
      "hr.payroll.runs.approve",
    ],
    featureId: "hr.payroll",
    resource: "runs",
  },

  // P · Quy trình
  {
    id: "erp_process_guard",
    domain: "erp",
    zone: "P",
    kind: "process_guard",
    title: "Quy trình & Kiểm soát mua hàng",
    requiredFeatures: ["erp.purchase_requests"],
    requiredPermissions: ["erp.purchase_requests.requests.read"],
    featureId: "erp.purchase_requests",
    resource: "requests",
  },
  {
    id: "crm_process_guard",
    domain: "crm",
    zone: "P",
    kind: "process_guard",
    title: "Quy trình & Kiểm soát bán hàng",
    requiredFeatures: ["crm.opportunities"],
    requiredPermissions: ["crm.opportunities.opportunities.read"],
    featureId: "crm.opportunities",
    resource: "opportunities",
  },
  {
    id: "hr_process_guard",
    domain: "hr",
    zone: "P",
    // Thẻ server có dữ liệu thật: bộ quy tắc → kỳ công → kỳ lương → đầu vào → tính lương → phiếu lương.
    kind: "hr_process",
    title: "Quy trình & Kiểm soát nhân sự",
    requiredFeatures: ["hr.attendance", "hr.payroll"],
    requiredPermissions: [
      "hr.attendance.shifts.read",
      "hr.attendance.assignments.read",
      "hr.attendance.events.read",
      "hr.attendance.requests.read",
      "hr.attendance.requests.approve",
      "hr.attendance.periods.read",
      "hr.payroll.rules.read",
      "hr.payroll.periods.read",
      "hr.payroll.inputs.read",
      "hr.payroll.runs.read",
    ],
    featureId: "hr.payroll",
    resource: "periods",
  },

  // D · Dữ liệu (HR)
  {
    id: "hr_modules",
    domain: "hr",
    zone: "D",
    kind: "hr_modules",
    title: "Nhân sự",
    requiredFeatures: ["hr.employees", "hr.attendance", "hr.payroll"],
    requiredPermissions: [
      "hr.employees.employees.read",
      "hr.attendance.requests.approve",
      "hr.attendance.periods.read",
      "hr.attendance.events.read",
      "hr.attendance.shifts.read",
      "hr.attendance.assignments.read",
      "hr.payroll.periods.read",
      "hr.payroll.rules.read",
      "hr.payroll.runs.read",
      "hr.payroll.payslips.read",
    ],
    featureId: "hr.employees",
    resource: "employees",
  },
];

export const ERP_METRICS_REGISTRY: readonly OverviewMetricSpec[] = [
  {
    id: "erp_requests_metric",
    featureId: "erp.purchase_requests",
    resource: "requests",
    label: "Yêu cầu mua hàng",
    permission: "erp.purchase_requests.requests.read",
  },
  {
    id: "erp_stock_metric",
    featureId: "erp.inventory",
    resource: "stock",
    label: "Tồn kho vật tư",
    permission: "erp.inventory.stock.read",
  },
  {
    id: "erp_mat_metric",
    featureId: "erp.materials",
    resource: "materials",
    label: "Danh mục vật tư",
    permission: "erp.materials.materials.read",
  },
];

export const CRM_METRICS_REGISTRY: readonly OverviewMetricSpec[] = [
  {
    id: "crm_opp_metric",
    featureId: "crm.opportunities",
    resource: "opportunities",
    label: "Cơ hội bán hàng",
    permission: "crm.opportunities.opportunities.read",
  },
  {
    id: "crm_cust_metric",
    featureId: "crm.customers",
    resource: "customers",
    label: "Khách hàng",
    permission: "crm.customers.customers.read",
  },
];

export const CONTEXT_OPTIONS_REGISTRY: readonly {
  domain: OverviewDomain;
  label: string;
  candidates: readonly {
    featureId: string;
    resource: string;
    permission: string;
  }[];
}[] = [
  {
    domain: "erp",
    label: "Mua hàng & Kho",
    candidates: [
      {
        featureId: "erp.purchase_requests",
        resource: "requests",
        permission: "erp.purchase_requests.requests.read",
      },
      {
        featureId: "erp.inventory",
        resource: "stock",
        permission: "erp.inventory.stock.read",
      },
      {
        featureId: "erp.materials",
        resource: "materials",
        permission: "erp.materials.materials.read",
      },
    ],
  },
  {
    domain: "crm",
    label: "Bán hàng",
    candidates: [
      {
        featureId: "crm.opportunities",
        resource: "opportunities",
        permission: "crm.opportunities.opportunities.read",
      },
      {
        featureId: "crm.customers",
        resource: "customers",
        permission: "crm.customers.customers.read",
      },
    ],
  },
  {
    domain: "hr",
    label: "Nhân sự",
    candidates: [
      {
        featureId: "hr.employees",
        resource: "employees",
        permission: "hr.employees.employees.read",
      },
      {
        featureId: "hr.payroll",
        resource: "periods",
        permission: "hr.payroll.periods.read",
      },
      {
        featureId: "hr.payroll",
        resource: "payslips",
        permission: "hr.payroll.payslips.read",
      },
      {
        featureId: "hr.attendance",
        resource: "periods",
        permission: "hr.attendance.periods.read",
      },
      {
        featureId: "hr.attendance",
        resource: "requests",
        permission: "hr.attendance.requests.approve",
      },
    ],
  },
];
