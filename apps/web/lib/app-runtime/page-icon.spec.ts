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
import { getPageIcon } from "./page-icon";
import type { PageConfig } from "./types";

const page: PageConfig = {
  id: "dashboard",
  label: "Tổng quan",
  path: "dashboard",
  layout: "single",
  components: [],
};

describe("getPageIcon", () => {
  it("infers the icon from configured features", () => {
    expect(
      getPageIcon({
        ...page,
        label: "Tiền lương",
        path: "payroll",
        components: [],
      }),
    ).toBe("coins");
  });

  it.each([
    ["rules", "sliders"],
    ["periods", "calendar"],
    ["payslips", "receipt"],
  ] as const)("maps payroll resource %s to %s", (resource, expectedIcon) => {
    expect(
      getPageIcon({
        ...page,
        components: [
          {
            id: `payroll_${resource}`,
            type: "table",
            featureId: "hr.payroll",
            resource,
            zone: "main",
          },
        ],
      }),
    ).toBe(expectedIcon);
  });

  it("uses an explicit icon before inference", () => {
    expect(getPageIcon({ ...page, label: "Báo cáo", icon: "users" })).toBe(
      "users",
    );
  });

  it.each([
    ["shifts", "calendar"],
    ["assignments", "assignment"],
    ["events", "clock"],
    ["requests", "clipboard"],
    ["periods", "calendar-check"],
  ] as const)("uses a dedicated icon for attendance %s", (resource, icon) => {
    const attendancePage: PageConfig = {
      ...page,
      components: [
        {
          id: "attendance-table",
          type: "table",
          featureId: "hr.attendance",
          resource,
          zone: "main",
        },
      ],
    };
    expect(getPageIcon(attendancePage)).toBe(icon);
    expect(getPageIcon({ ...attendancePage, icon: "users" })).toBe("users");
  });

  it("maps previously saved emoji and falls back for unknown icons", () => {
    expect(getPageIcon({ ...page, icon: "📦" })).toBe("package");
    expect(getPageIcon({ ...page, icon: "🎉" })).toBe("file");
  });

  it("always uses dashboard icon for Tổng quan even when it embeds HR employee cards", () => {
    expect(
      getPageIcon({
        id: "tong-quan",
        path: "/tong-quan",
        layout: "hpdi_overview",
        label: "Tổng quan",
        components: [
          {
            id: "emp-metric",
            type: "metric",
            featureId: "hr.employees",
            resource: "employees",
            zone: "D",
          },
        ],
      }),
    ).toBe("dashboard");
  });
});
