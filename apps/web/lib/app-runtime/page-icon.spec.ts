/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
