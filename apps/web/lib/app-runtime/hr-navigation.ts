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

export function isEmployeePage(page: Page): boolean {
  return page.components.some((component) => component.featureId === "hr.employees");
}
