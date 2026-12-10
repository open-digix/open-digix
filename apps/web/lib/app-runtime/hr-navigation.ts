/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { PublishedAppV25 } from "./types";
import { attendancePageView } from "./attendance-pages";

type Page = PublishedAppV25["pages"][number];
const PAYROLL_WORKSPACE_RESOURCES = new Set(["periods", "rules", "payslips"]);

/** Domain workspaces own these resources; don't render duplicate generic pages. */
export function isDedicatedHrPage(page: Page): boolean {
  return (
    attendancePageView(page) !== null ||
    (page.components.length > 0 &&
      page.components.every((component) =>
        component.featureId === "hr.payroll" &&
        PAYROLL_WORKSPACE_RESOURCES.has(component.resource ?? ""),
      ))
  );
}

/** True when the page shows ERP/CRM data (e.g. the HPDI "Tổng quan" dashboard). */
export function hasBusinessComponents(page: Page): boolean {
  return page.components.some((component) =>
    /^(erp|crm)\./.test(component.featureId ?? ""),
  );
}

/**
 * The generic app landing page is replaced by the HR workspace overview.
 * An overview that shows ERP/CRM data is a real page of a mixed app and
 * must stay reachable, so it is not treated as the HR landing page.
 */
export function isHrLandingOverviewPage(page: Page): boolean {
  if (hasBusinessComponents(page)) return false;
  const identifiers = [page.id, page.path, page.label]
    .filter((value): value is string => typeof value === "string")
    .map((value) =>
      value.trim().replace(/^\/+|\/+$/g, "").toLocaleLowerCase("vi"),
    );
  return identifiers.some((value) =>
    ["overview", "tong-quan", "tổng quan"].includes(value),
  );
}

export function isEmployeePage(page: Page): boolean {
  return page.components.some((component) => component.featureId === "hr.employees");
}
