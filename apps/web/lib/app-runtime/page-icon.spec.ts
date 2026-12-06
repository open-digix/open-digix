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
    expect(getPageIcon({
      ...page,
      components: [{
        id: "summary", type: "table", featureId: "hr.payroll",
        resource: "payslips", zone: "main",
      }],
    })).toBe("coins");
  });

  it("uses an explicit icon before inference", () => {
    expect(getPageIcon({ ...page, label: "Báo cáo", icon: "users" })).toBe("users");
  });

  it("maps previously saved emoji and falls back for unknown icons", () => {
    expect(getPageIcon({ ...page, icon: "📦" })).toBe("package");
    expect(getPageIcon({ ...page, icon: "🎉" })).toBe("file");
  });
});
