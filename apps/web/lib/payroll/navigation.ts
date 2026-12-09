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

import type { PageIconName } from "../app-runtime/page-icon";

export type PayrollTabKey =
  | "periods"
  | "manual_input"
  | "run_detail"
  | "rule_sets"
  | "my_payslips";

export const PAYROLL_VIEWS = [
  "ky-luong",
  "nhap-thu-cong",
  "bo-quy-tac",
  "phieu-cua-toi",
] as const;

export type PayrollViewSlug = (typeof PAYROLL_VIEWS)[number];

export interface PayrollViewMeta {
  tab: Exclude<PayrollTabKey, "run_detail">;
  slug: PayrollViewSlug;
  label: string;
  permission: string;
  icon: PageIconName;
}

export const PAYROLL_VIEW_ITEMS: readonly PayrollViewMeta[] = [
  {
    tab: "periods",
    slug: "ky-luong",
    label: "Kỳ lương",
    permission: "hr.payroll.periods.read",
    icon: "wallet",
  },
  {
    tab: "manual_input",
    slug: "nhap-thu-cong",
    label: "Nhập thủ công",
    permission: "hr.payroll.inputs.import",
    icon: "file-input",
  },
  {
    tab: "rule_sets",
    slug: "bo-quy-tac",
    label: "Bộ quy tắc",
    permission: "hr.payroll.rules.read",
    icon: "sliders",
  },
  {
    tab: "my_payslips",
    slug: "phieu-cua-toi",
    label: "Phiếu của tôi",
    permission: "hr.payroll.payslips.read",
    icon: "receipt",
  },
];

const TAB_TO_SLUG: Record<Exclude<PayrollTabKey, "run_detail">, PayrollViewSlug> = {
  periods: "ky-luong",
  manual_input: "nhap-thu-cong",
  rule_sets: "bo-quy-tac",
  my_payslips: "phieu-cua-toi",
};

const SLUG_TO_TAB: Record<PayrollViewSlug, Exclude<PayrollTabKey, "run_detail">> = {
  "ky-luong": "periods",
  "nhap-thu-cong": "manual_input",
  "bo-quy-tac": "rule_sets",
  "phieu-cua-toi": "my_payslips",
};

export function payrollTabFromView(view?: string | null): Exclude<PayrollTabKey, "run_detail"> | null {
  if (!view) return null;
  return SLUG_TO_TAB[view as PayrollViewSlug] ?? null;
}

export function isValidLegacyPayrollTab(tab?: string | null): tab is PayrollTabKey {
  return (
    tab === "periods" ||
    tab === "manual_input" ||
    tab === "run_detail" ||
    tab === "rule_sets" ||
    tab === "my_payslips"
  );
}

export function payrollHref(
  appId: string,
  tab: PayrollTabKey,
  periodId?: string | null,
  runId?: string | null,
): string {
  const slug = tab === "run_detail" ? "ky-luong" : TAB_TO_SLUG[tab];
  const query = new URLSearchParams();
  if (tab === "run_detail") {
    query.set("tab", "run_detail");
  }
  if (periodId) query.set("period", periodId);
  if (tab === "run_detail" && runId) query.set("run", runId);
  const qs = query.toString();
  return `/app/${encodeURIComponent(appId)}/tien-luong/${slug}${qs ? `?${qs}` : ""}`;
}
