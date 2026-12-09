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

import { describe, expect, it } from "vitest";
import {
  isDedicatedHrPage,
  isEmployeePage,
  isHrLandingOverviewPage,
} from "./hr-navigation";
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

  it("identifies the legacy HR app landing page", () => {
    expect(isHrLandingOverviewPage({
      ...page("hr.employees", "employees"),
      id: "overview",
      label: "Tổng quan",
      path: "overview",
    })).toBe(true);
    expect(isHrLandingOverviewPage({
      ...page("hr.employees", "employees"),
      id: "hr-home",
      label: "Home",
      path: "/overview/",
    })).toBe(true);
  });

  it("keeps an ERP/CRM overview dashboard in a mixed app", () => {
    expect(isHrLandingOverviewPage({
      ...page("erp.materials", "materials"),
      id: "tong-quan",
      label: "Tổng quan",
      path: "tong-quan",
    })).toBe(false);
  });
});
