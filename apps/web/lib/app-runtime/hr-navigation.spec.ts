import { describe, expect, it } from "vitest";
import { isDedicatedHrPage, isEmployeePage } from "./hr-navigation";
import type { PublishedAppV25 } from "./types";

type Page = PublishedAppV25["pages"][number];

const page = (featureId: string, resource: string): Page => ({
  id: resource,
  label: resource,
  path: resource,
  layout: "single",
  menuOrder: 0,
  components: [{
    id: `${resource}-table`,
    type: "table",
    featureId,
    resource,
    zone: "main",
    order: 0,
  }],
});

describe("HR workspace routing", () => {
  it("removes only dedicated attendance and payroll pages from generic navigation", () => {
    expect(isDedicatedHrPage(page("hr.attendance", "shifts"))).toBe(true);
    expect(isDedicatedHrPage(page("hr.payroll", "periods"))).toBe(true);
    expect(isDedicatedHrPage(page("hr.payroll", "custom"))).toBe(false);
    expect(isDedicatedHrPage(page("hr.employees", "employees"))).toBe(false);
    expect(isDedicatedHrPage(page("erp.materials", "materials"))).toBe(false);
  });

  it("keeps mixed or task pages in the generic runtime", () => {
    expect(isDedicatedHrPage({ ...page("hr.payroll", "periods"), components: [] })).toBe(false);
    expect(isEmployeePage(page("hr.employees", "employees"))).toBe(true);
  });
});
