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
  buildAttendanceNavSection,
  buildPayrollNavSection,
} from "./nav-sections";
import type { PublishedAppV25 } from "../app-runtime/types";

const BASE_ATTENDANCE_APP: PublishedAppV25 = {
  schemaVersion: "2.5",
  tenantId: "tenant-1",
  appId: "app-1",
  name: "Nhân sự MẪU THỬ",
  version: 1,
  features: [
    { id: "hr.attendance", version: 1 },
    { id: "hr.payroll", version: 1 },
  ],
  pages: [
    {
      id: "attendance-shifts",
      path: "/cham-cong/shifts",
      layout: "single",
      label: "Ca làm việc",
      icon: "calendar",
      components: [{ id: "c1", type: "table", zone: "D", featureId: "hr.attendance", resource: "shifts" }],
    },
    {
      id: "attendance-periods",
      path: "/cham-cong/periods",
      layout: "single",
      label: "Kỳ công",
      icon: "calendar-check",
      components: [{ id: "c2", type: "table", zone: "D", featureId: "hr.attendance", resource: "periods" }],
    },
  ],
  roles: [],
};

describe("nav-sections", () => {
  it("chỉ hiện Lịch ca / Lịch của tôi khi bật cờ và có đúng quyền", () => {
    const build = (scheduleEnabled: boolean, effectivePermissions: string[], pathname = "/app/app-1/cham-cong") =>
      buildAttendanceNavSection({ appId: "app-1", app: BASE_ATTENDANCE_APP, pathname, effectivePermissions, scheduleEnabled });

    const manager = build(true, [
      "hr.attendance.assignments.read_team",
      "hr.attendance.assignments.read_self",
      "hr.attendance.requests.approve",
    ], "/app/app-1/cham-cong/lich-ca");
    expect(manager.extraLinks.map((e) => [e.label, e.href, e.active])).toEqual([
      ["Lịch ca", "/app/app-1/cham-cong/lich-ca", true],
      ["Lịch của tôi", "/app/app-1/cham-cong/lich-cua-toi", false],
      ["Việc cần duyệt", "/app/app-1/cham-cong/approvals", false],
    ]);
    expect(manager.hasActiveChild).toBe(true);

    const employee = build(true, ["hr.attendance.assignments.read_self", "hr.attendance.events.record_self"]);
    expect(employee.extraLinks.map((e) => e.label)).toEqual(["Lịch của tôi"]);

    const flagOff = build(false, ["hr.attendance.assignments.read_team", "hr.attendance.assignments.read_self"]);
    expect(flagOff.extraLinks).toEqual([]);

    // Quyền tạo phân ca hay quyền đọc phân ca cũ không suy ra quyền xem lịch đội/lịch của tôi
    // (trang và API lịch ca kiểm read_team / read_self; link không được dẫn tới 404).
    const legacy = build(true, [
      "hr.attendance.assignments.create",
      "hr.attendance.assignments.read",
      "hr.attendance.events.record_self",
    ]);
    expect(legacy.extraLinks).toEqual([]);
  });

  it("builds Attendance parent, sub-items and approval link by permission", () => {
    const withApproval = buildAttendanceNavSection({
      appId: "app-1",
      app: BASE_ATTENDANCE_APP,
      pathname: "/app/app-1/cham-cong/shifts",
      effectivePermissions: ["hr.attendance.requests.approve"],
    });

    expect(withApproval.parentActive).toBe(false);
    expect(withApproval.hasActiveChild).toBe(true);
    expect(withApproval.children.map((c) => [c.label, c.active])).toEqual([
      ["Ca làm việc", true],
      ["Kỳ công", false],
    ]);
    expect(withApproval.extraLinks.map((e) => e.href)).toEqual([
      "/app/app-1/cham-cong/approvals",
    ]);

    const withoutApproval = buildAttendanceNavSection({
      appId: "app-1",
      app: BASE_ATTENDANCE_APP,
      pathname: "/app/app-1/cham-cong",
      effectivePermissions: [],
    });
    expect(withoutApproval.parentActive).toBe(true);
    expect(withoutApproval.hasActiveChild).toBe(false);
    expect(withoutApproval.extraLinks).toEqual([]);
  });

  it("filters Payroll sub-items by permission and keeps unique icons", () => {
    const full = buildPayrollNavSection({
      appId: "app-1",
      pathname: "/app/app-1/tien-luong/ky-luong",
      effectivePermissions: [
        "hr.payroll.periods.read",
        "hr.payroll.inputs.import",
        "hr.payroll.rules.read",
        "hr.payroll.payslips.read",
      ],
    });
    expect(full.children.map((c) => c.label)).toEqual([
      "Kỳ lương",
      "Nhập thủ công",
      "Bộ quy tắc",
      "Phiếu của tôi",
    ]);
    expect(full.hasActiveChild).toBe(true);
    expect(full.parentActive).toBe(false);
    expect(full.children.find((c) => c.id === "periods")?.active).toBe(true);

    // Distinct icons within Payroll and not colliding with Attendance icons
    const payrollIcons = [full.parentIcon, ...full.children.map((c) => c.icon)];
    expect(new Set(payrollIcons).size).toBe(payrollIcons.length);
    const attendanceIcons = new Set(["timer", "calendar", "assignment", "clock", "clipboard", "calendar-check", "check"]);
    for (const icon of payrollIcons) {
      expect(attendanceIcons.has(icon)).toBe(false);
    }

    const payslipOnly = buildPayrollNavSection({
      appId: "app-1",
      pathname: "/app/app-1/tien-luong/phieu-cua-toi",
      effectivePermissions: ["hr.payroll.payslips.read"],
    });
    expect(payslipOnly.children.map((c) => c.label)).toEqual(["Phiếu của tôi"]);
    expect(payslipOnly.children[0]?.active).toBe(true);

    const noPerm = buildPayrollNavSection({
      appId: "app-1",
      pathname: "/app/app-1/tien-luong",
      effectivePermissions: [],
    });
    expect(noPerm.parentActive).toBe(true);
    expect(noPerm.hasActiveChild).toBe(false);
    expect(noPerm.children).toEqual([]);
  });

  it("highlights parent Tiền lương when on /tien-luong even with full child permissions", () => {
    const overview = buildPayrollNavSection({
      appId: "app-1",
      pathname: "/app/app-1/tien-luong",
      effectivePermissions: [
        "hr.payroll.periods.read",
        "hr.payroll.inputs.import",
        "hr.payroll.rules.read",
        "hr.payroll.payslips.read",
      ],
    });
    expect(overview.parentActive).toBe(true);
    expect(overview.hasActiveChild).toBe(false);
    expect(overview.children.every((c) => !c.active)).toBe(true);
  });

  it("keeps Bộ quy tắc active on rule set detail nested URLs", () => {
    const detail = buildPayrollNavSection({
      appId: "app-1",
      pathname: "/app/app-1/tien-luong/bo-quy-tac/rs-123",
      effectivePermissions: ["hr.payroll.rules.read"],
    });
    expect(detail.hasActiveChild).toBe(true);
    expect(detail.children[0]?.active).toBe(true);
  });
});
