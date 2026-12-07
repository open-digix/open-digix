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

/** The generic app landing page is replaced by the HR workspace overview. */
export function isHrLandingOverviewPage(page: Page): boolean {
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
