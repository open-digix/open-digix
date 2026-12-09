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

import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { CATALOG_FIXTURE_FEATURES } from "./__fixtures__/catalog";
import {
  isRoleAutoPreset,
  presetPermissions,
  syncAutoPresetRolesForFeatures,
} from "./role-presets";
import { getRoleLabel } from "../tenant/types";
import type { CatalogFeature } from "./types";

const erpFull = CATALOG_FIXTURE_FEATURES.filter((f) => f.domain === "erp");
const erpNoInventory = CATALOG_FIXTURE_FEATURES.filter(
  (f) => f.id === "erp.materials" || f.id === "erp.purchase_requests",
);
const crmFull = CATALOG_FIXTURE_FEATURES.filter((f) => f.domain === "crm");
const attendanceFeature: CatalogFeature = {
  id: "hr.attendance",
  version: 1,
  domain: "hr",
  dependencies: ["hr.employees"],
  resources: [
    "shifts",
    "assignments",
    "calendar",
    "events",
    "requests",
    "periods",
  ],
  components: ["table", "action", "my_tasks"],
  status: "supported",
  permissions: [],
  actions: [
    ["shifts", "create"],
    ["shifts", "read"],
    ["assignments", "create"],
    ["assignments", "read"],
    ["assignments", "read_self"],
    ["assignments", "read_team"],
    ["assignments", "change"],
    ["calendar", "manage"],
    ["events", "record_self"],
    ["events", "read_self"],
    ["events", "read"],
    ["requests", "create_self"],
    ["requests", "read"],
    ["requests", "submit"],
    ["requests", "approve"],
    ["requests", "reject"],
    ["periods", "create"],
    ["periods", "read"],
    ["periods", "review"],
    ["periods", "confirm"],
    ["periods", "reconcile"],
  ].map(([resource, action]) => ({
    resource,
    action,
    permission: `hr.attendance.${resource}.${action}`,
  })),
};

describe("presetPermissions (Issue #136)", () => {
  it("điền đúng quyền cho 6 vai trò mẫu với ERP đủ 3 chức năng", () => {
    expect(presetPermissions("buyer", erpFull)).toEqual([
      "erp.materials.materials.read",
      "erp.purchase_requests.requests.create",
      "erp.purchase_requests.requests.read",
      "erp.purchase_requests.requests.submit",
      "erp.inventory.stock.read",
    ]);

    expect(presetPermissions("approver", erpFull)).toEqual([
      "erp.materials.materials.read",
      "erp.purchase_requests.requests.read",
      "erp.purchase_requests.requests.approve",
      "erp.purchase_requests.requests.reject",
    ]);

    expect(presetPermissions("warehouse", erpFull)).toEqual([
      "erp.materials.materials.create",
      "erp.materials.materials.read",
      "erp.materials.materials.update_note",
      "erp.purchase_requests.requests.read",
      "erp.inventory.receipts.receive",
      "erp.inventory.receipts.read",
      "erp.inventory.stock.read",
    ]);

    expect(presetPermissions("sales", erpFull)).toEqual([
      "erp.materials.materials.read",
    ]);

    expect(presetPermissions("manager", erpFull)).toEqual([
      "erp.materials.materials.read",
      "erp.purchase_requests.requests.read",
      "erp.purchase_requests.requests.approve",
      "erp.purchase_requests.requests.reject",
      "erp.inventory.receipts.read",
      "erp.inventory.stock.read",
    ]);

    expect(presetPermissions("viewer", erpFull)).toEqual([
      "erp.materials.materials.read",
      "erp.purchase_requests.requests.read",
      "erp.inventory.receipts.read",
      "erp.inventory.stock.read",
    ]);
  });

  it("bỏ qua quyền không có khi ERP thiếu chức năng Quản lý kho", () => {
    expect(presetPermissions("buyer", erpNoInventory)).toEqual([
      "erp.materials.materials.read",
      "erp.purchase_requests.requests.create",
      "erp.purchase_requests.requests.read",
      "erp.purchase_requests.requests.submit",
    ]);

    expect(presetPermissions("warehouse", erpNoInventory)).toEqual([
      "erp.materials.materials.create",
      "erp.materials.materials.read",
      "erp.materials.materials.update_note",
      "erp.purchase_requests.requests.read",
    ]);
  });

  it("điền đúng quyền với CRM", () => {
    expect(presetPermissions("sales", crmFull)).toEqual([
      "crm.customers.customers.create",
      "crm.customers.customers.read",
      "crm.customers.contacts.create_contact",
      "crm.customers.contacts.read",
      "crm.opportunities.opportunities.create",
      "crm.opportunities.opportunities.read",
      "crm.opportunities.opportunities.advance",
    ]);

    expect(presetPermissions("manager", crmFull)).toEqual([
      "crm.customers.customers.read",
      "crm.customers.contacts.read",
      "crm.opportunities.opportunities.read",
      "crm.opportunities.opportunities.advance",
    ]);

    expect(presetPermissions("viewer", crmFull)).toEqual([
      "crm.customers.customers.read",
      "crm.customers.contacts.read",
      "crm.opportunities.opportunities.read",
    ]);

    expect(presetPermissions("buyer", crmFull)).toEqual([]);
  });

  it("cấp quyền Attendance theo nguyên tắc least privilege cho ba vai trò", () => {
    expect(presetPermissions("employee", [attendanceFeature])).toEqual([
      "hr.attendance.assignments.read_self",
      "hr.attendance.events.record_self",
      "hr.attendance.events.read_self",
      "hr.attendance.requests.create_self",
      "hr.attendance.requests.read",
      "hr.attendance.requests.submit",
    ]);
    expect(presetPermissions("approver", [attendanceFeature])).toEqual([
      "hr.attendance.shifts.read",
      "hr.attendance.assignments.read",
      "hr.attendance.events.read",
      "hr.attendance.requests.read",
      "hr.attendance.requests.approve",
      "hr.attendance.requests.reject",
      "hr.attendance.periods.read",
    ]);
    expect(
      presetPermissions("attendance_manager", [attendanceFeature]),
    ).toEqual([
      "hr.attendance.shifts.create",
      "hr.attendance.shifts.read",
      "hr.attendance.assignments.create",
      "hr.attendance.assignments.read",
      "hr.attendance.assignments.read_team",
      "hr.attendance.assignments.change",
      "hr.attendance.calendar.manage",
      "hr.attendance.events.read",
      "hr.attendance.requests.read",
      "hr.attendance.requests.approve",
      "hr.attendance.requests.reject",
      "hr.attendance.periods.create",
      "hr.attendance.periods.read",
      "hr.attendance.periods.review",
      "hr.attendance.periods.confirm",
      "hr.attendance.periods.reconcile",
    ]);
    expect(presetPermissions("employee", [attendanceFeature])).not.toContain(
      "hr.attendance.shifts.create",
    );
    expect(presetPermissions("employee", [attendanceFeature])).not.toContain(
      "hr.attendance.events.read",
    );
    expect(presetPermissions("approver", [attendanceFeature])).not.toContain(
      "hr.attendance.events.record_self",
    );
  });

  it("không lấy nhầm quyền module khác khi trùng tên tài nguyên (periods, requests)", () => {
    const payrollFeature: CatalogFeature = {
      ...attendanceFeature,
      id: "hr.payroll",
      dependencies: [],
      resources: ["periods", "runs", "payslips"],
      actions: [
        ["periods", "create"],
        ["periods", "read"],
        ["runs", "read"],
        ["payslips", "read"],
      ].map(([resource, action]) => ({ resource, action, permission: `hr.payroll.${resource}.${action}` })),
    };
    const withPayroll = [...erpFull, attendanceFeature, payrollFeature];

    const attendanceManager = presetPermissions("attendance_manager", withPayroll);
    expect(attendanceManager.some((p) => p.startsWith("hr.payroll."))).toBe(false);
    expect(attendanceManager).toContain("hr.attendance.periods.confirm");

    const payrollMaker = presetPermissions("payroll_maker", withPayroll);
    expect(payrollMaker.some((p) => p.startsWith("hr.attendance."))).toBe(false);
    expect(payrollMaker).toContain("hr.payroll.periods.create");

    const employee = presetPermissions("employee", withPayroll);
    expect(employee.some((p) => p.startsWith("erp."))).toBe(false);
    expect(employee).toContain("hr.attendance.requests.submit");
    expect(employee).toContain("hr.payroll.payslips.read");

    const approver = presetPermissions("approver", withPayroll);
    expect(approver.some((p) => p.startsWith("hr.payroll."))).toBe(false);
    expect(approver).toContain("hr.attendance.requests.approve");

    // Vai trò chung vẫn áp dụng mọi chức năng.
    expect(presetPermissions("viewer", withPayroll)).toContain("hr.payroll.periods.read");
  });

  it("không tự ghi đè nháp cũ có quyền khác mẫu hoặc vai trò đã mở khóa tùy chỉnh", () => {
    const legacyBuyer = {
      id: "buyer",
      permissions: ["erp.materials.materials.read"],
    };
    expect(isRoleAutoPreset(legacyBuyer, erpNoInventory)).toBe(false);

    const autoBuyer = {
      id: "buyer",
      permissions: presetPermissions("buyer", erpNoInventory),
    };
    expect(isRoleAutoPreset(autoBuyer, erpNoInventory)).toBe(true);
    expect(
      isRoleAutoPreset(autoBuyer, erpNoInventory, new Set(["buyer"])),
    ).toBe(false);

    // Khi bật thêm erp.inventory: autoBuyer tự thêm stock.read, legacyBuyer giữ nguyên
    const synced = syncAutoPresetRolesForFeatures({
      roles: [autoBuyer, legacyBuyer],
      prevEnabledFeatures: erpNoInventory,
      nextEnabledFeatures: erpFull,
    });
    expect(synced[0].permissions).toContain("erp.inventory.stock.read");
    expect(synced[1].permissions).toEqual(["erp.materials.materials.read"]);
  });

  it("getRoleLabel trả nhãn tiếng Việt thống nhất cho đủ 6 vai trò mẫu", () => {
    expect(getRoleLabel("buyer")).toBe("Người mua hàng");
    expect(getRoleLabel("approver")).toBe("Người duyệt");
    expect(getRoleLabel("warehouse")).toBe("Thủ kho");
    expect(getRoleLabel("sales")).toBe("Nhân viên kinh doanh");
    expect(getRoleLabel("attendance_manager")).toBe("Quản lý chấm công");
    expect(getRoleLabel("manager")).toBe("Quản lý");
    expect(getRoleLabel("viewer")).toBe("Người xem");
  });
});
