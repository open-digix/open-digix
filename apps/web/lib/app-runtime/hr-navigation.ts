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
