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
import { composeOverview, ensureOverviewPage } from "./compose";
import type { PublishedAppV25 } from "../types";

const ADMIN_PERMISSIONS = [
  "erp.materials.materials.read",
  "erp.purchase_requests.requests.read",
  "erp.purchase_requests.requests.approve",
  "erp.inventory.stock.read",
  "crm.customers.customers.read",
  "crm.opportunities.opportunities.read",
  "hr.employees.employees.read",
  "hr.attendance.requests.approve",
  "hr.attendance.periods.read",
  "hr.attendance.events.read",
  "hr.payroll.periods.read",
  "hr.payroll.rules.read",
  "hr.payroll.runs.read",
  "hr.payroll.runs.approve",
  "hr.payroll.payslips.read",
];

function makeApp(featureIds: string[]): Pick<PublishedAppV25, "features"> {
  return {
    features: featureIds.map((id) => ({ id, version: 1 })),
  };
}

describe("composeOverview matrix", () => {
  it("ERP: chi Vat tu -> chi co 1 the D va 1 the I", () => {
    const res = composeOverview(makeApp(["erp.materials"]), ADMIN_PERMISSIONS);
    expect(res.zones.H).toHaveLength(0);
    expect(res.zones.P).toHaveLength(0);
    expect(res.zones.D).toHaveLength(1);
    expect(res.zones.D[0].metrics?.map((m) => m.resource)).toEqual(["materials"]);
    expect(res.zones.I).toHaveLength(1);
    expect(res.zones.I[0].contexts?.map((c) => c.id)).toEqual(["erp"]);
  });

  it("ERP: Vat tu + Yeu cau mua -> 1 the H, 1 the P, 1 the D gom 2 chi so, 1 the I", () => {
    const res = composeOverview(
      makeApp(["erp.materials", "erp.purchase_requests"]),
      ADMIN_PERMISSIONS,
    );
    expect(res.zones.H.map((c) => c.id)).toEqual(["erp_my_tasks"]);
    expect(res.zones.P.map((c) => c.id)).toEqual(["erp_process_guard"]);
    expect(res.zones.D).toHaveLength(1);
    expect(res.zones.D[0].metrics?.map((m) => m.resource)).toEqual([
      "requests",
      "materials",
    ]);
    expect(res.zones.I).toHaveLength(1);
  });

  it("ERP: Vat tu + Kho -> 1 the D gom 2 chi so, 1 the I", () => {
    const res = composeOverview(
      makeApp(["erp.materials", "erp.inventory"]),
      ADMIN_PERMISSIONS,
    );
    expect(res.zones.H).toHaveLength(0);
    expect(res.zones.P).toHaveLength(0);
    expect(res.zones.D).toHaveLength(1);
    expect(res.zones.D[0].metrics?.map((m) => m.resource)).toEqual([
      "stock",
      "materials",
    ]);
    expect(res.zones.I).toHaveLength(1);
  });

  it("ERP: du 3 chuc nang -> gom thanh 1 the D chua du 3 chi so", () => {
    const res = composeOverview(
      makeApp(["erp.materials", "erp.purchase_requests", "erp.inventory"]),
      ADMIN_PERMISSIONS,
    );
    expect(res.zones.H).toHaveLength(1);
    expect(res.zones.P).toHaveLength(1);
    expect(res.zones.D).toHaveLength(1);
    expect(res.zones.D[0].metrics?.map((m) => m.resource)).toEqual([
      "requests",
      "stock",
      "materials",
    ]);
    expect(res.zones.I).toHaveLength(1);
  });

  it("CRM: chi Khach hang vs Khach hang + Co hoi", () => {
    const onlyCust = composeOverview(
      makeApp(["crm.customers"]),
      ADMIN_PERMISSIONS,
    );
    expect(onlyCust.zones.H).toHaveLength(0);
    expect(onlyCust.zones.P).toHaveLength(0);
    expect(onlyCust.zones.D).toHaveLength(1);
    expect(onlyCust.zones.D[0].metrics?.map((m) => m.resource)).toEqual([
      "customers",
    ]);

    const both = composeOverview(
      makeApp(["crm.customers", "crm.opportunities"]),
      ADMIN_PERMISSIONS,
    );
    expect(both.zones.H.map((c) => c.id)).toEqual(["crm_my_tasks"]);
    expect(both.zones.P.map((c) => c.id)).toEqual(["crm_process_guard"]);
    expect(both.zones.D).toHaveLength(1);
    expect(both.zones.D[0].metrics?.map((m) => m.resource)).toEqual([
      "opportunities",
      "customers",
    ]);
  });

  it("Nhan su: cac to hop va ATTENDANCE_ENABLED=false", () => {
    const empOnly = composeOverview(
      makeApp(["hr.employees"]),
      ADMIN_PERMISSIONS,
    );
    expect(empOnly.zones.H).toHaveLength(0);
    expect(empOnly.zones.P).toHaveLength(0);
    expect(empOnly.zones.D.map((c) => c.id)).toEqual(["hr_modules"]);
    expect(empOnly.zones.I).toHaveLength(1);

    const empAtt = composeOverview(
      makeApp(["hr.employees", "hr.attendance"]),
      ADMIN_PERMISSIONS,
    );
    expect(empAtt.zones.H.map((c) => c.id)).toEqual(["hr_tasks"]);
    expect(empAtt.zones.P.map((c) => c.id)).toEqual(["hr_process_guard"]);
    expect(empAtt.zones.D.map((c) => c.id)).toEqual(["hr_modules"]);

    const empPay = composeOverview(
      makeApp(["hr.employees", "hr.payroll"]),
      ADMIN_PERMISSIONS,
    );
    expect(empPay.zones.H.map((c) => c.id)).toEqual(["hr_tasks"]);
    expect(empPay.zones.P.map((c) => c.id)).toEqual(["hr_process_guard"]);
    expect(empPay.zones.D.map((c) => c.id)).toEqual(["hr_modules"]);

    const payOnly = composeOverview(makeApp(["hr.payroll"]), ADMIN_PERMISSIONS);
    expect(payOnly.zones.H.map((c) => c.id)).toEqual(["hr_tasks"]);
    expect(payOnly.zones.P.map((c) => c.id)).toEqual(["hr_process_guard"]);
    expect(payOnly.zones.D.map((c) => c.id)).toEqual(["hr_modules"]);

    const allHr = composeOverview(
      makeApp(["hr.employees", "hr.attendance", "hr.payroll"]),
      ADMIN_PERMISSIONS,
    );
    expect(allHr.zones.H).toHaveLength(1);
    expect(allHr.zones.P).toHaveLength(1);
    expect(allHr.zones.D).toHaveLength(1);
    expect(allHr.zones.I).toHaveLength(1);

    const attDisabled = composeOverview(
      makeApp(["hr.attendance"]),
      ADMIN_PERMISSIONS,
      { attendanceEnabled: false },
    );
    expect(attDisabled.hasAnyCard).toBe(false);
  });

  it("Tron: ERP+CRM, ERP+HR, CRM+HR, va tat ca -> dung thu tu erp -> crm -> hr va gom 1 the I", () => {
    const erpCrm = composeOverview(
      makeApp(["crm.customers", "crm.opportunities", "erp.materials", "erp.purchase_requests"]),
      ADMIN_PERMISSIONS,
    );
    expect(erpCrm.zones.H.map((c) => c.domain)).toEqual(["erp", "crm"]);
    expect(erpCrm.zones.P.map((c) => c.domain)).toEqual(["erp", "crm"]);
    expect(erpCrm.zones.D.map((c) => c.domain)).toEqual(["erp", "crm"]);
    expect(erpCrm.zones.I).toHaveLength(1);
    expect(erpCrm.zones.I[0].contexts?.map((c) => c.id)).toEqual(["erp", "crm"]);

    const erpHr = composeOverview(
      makeApp(["hr.employees", "hr.payroll", "erp.purchase_requests"]),
      ADMIN_PERMISSIONS,
    );
    expect(erpHr.zones.H.map((c) => c.domain)).toEqual(["erp", "hr"]);
    expect(erpHr.zones.D.map((c) => c.domain)).toEqual(["erp", "hr"]);

    const crmHr = composeOverview(
      makeApp(["hr.employees", "crm.customers", "crm.opportunities"]),
      ADMIN_PERMISSIONS,
    );
    expect(crmHr.zones.H.map((c) => c.domain)).toEqual(["crm"]);
    expect(crmHr.zones.D.map((c) => c.domain)).toEqual(["crm", "hr"]);

    const all = composeOverview(
      makeApp([
        "hr.employees",
        "hr.attendance",
        "hr.payroll",
        "crm.customers",
        "crm.opportunities",
        "erp.materials",
        "erp.purchase_requests",
        "erp.inventory",
      ]),
      ADMIN_PERMISSIONS,
    );
    expect(all.zones.H.map((c) => c.domain)).toEqual(["erp", "crm", "hr"]);
    expect(all.zones.P.map((c) => c.domain)).toEqual(["erp", "crm", "hr"]);
    expect(all.zones.D.map((c) => c.domain)).toEqual(["erp", "crm", "hr"]);
    expect(all.zones.I).toHaveLength(1);
    expect(all.zones.I[0].contexts?.map((c) => c.id)).toEqual([
      "erp",
      "crm",
      "hr",
    ]);
  });

  it("Vai tro: chi xem, 1 quyen (duyet luong / xem phieu luong), va khong co vai tro", () => {
    const viewer = composeOverview(
      makeApp(["erp.materials", "erp.purchase_requests", "hr.payroll"]),
      ["erp.materials.materials.read", "erp.purchase_requests.requests.read"],
    );
    expect(viewer.zones.D.map((c) => c.domain)).toEqual(["erp"]);

    const payrollApprover = composeOverview(
      makeApp(["erp.purchase_requests", "hr.payroll"]),
      ["hr.payroll.runs.approve", "hr.payroll.runs.read"],
    );
    expect(payrollApprover.zones.H.map((c) => c.id)).toEqual(["hr_tasks"]);
    expect(payrollApprover.zones.P.map((c) => c.id)).toEqual(["hr_process_guard"]);
    expect(payrollApprover.zones.D.map((c) => c.id)).toEqual(["hr_modules"]);

    const payslipOnly = composeOverview(
      makeApp(["hr.employees", "hr.payroll"]),
      ["hr.payroll.payslips.read"],
    );
    expect(payslipOnly.zones.H).toHaveLength(0);
    expect(payslipOnly.zones.P).toHaveLength(0);
    expect(payslipOnly.zones.D.map((c) => c.id)).toEqual(["hr_modules"]);

    const noRole = composeOverview(
      makeApp(["erp.purchase_requests", "crm.customers", "hr.payroll"]),
      [],
    );
    expect(noRole.hasAnyCard).toBe(false);
  });

  it("ensureOverviewPage: app cu chua co tong-quan tu dong co trang Tong quan dau tien", () => {
    const legacyApp: PublishedAppV25 = {
      schemaVersion: "2.5",
      tenantId: "t1",
      appId: "a1",
      version: 1,
      name: "App Nhan su cu",
      features: [{ id: "hr.employees", version: 1 }],
      roles: [{ id: "hr_manager", permissions: ["hr.employees.employees.read"] }],
      pages: [
        {
          id: "nhan-su",
          label: "Hồ sơ nhân viên",
          path: "nhan-su",
          layout: "single",
          menuOrder: 1,
          visibleToRoles: ["hr_manager"],
          components: [],
        },
      ],
    };
    const ensured = ensureOverviewPage(legacyApp);
    expect(ensured.pages[0].id).toBe("tong-quan");
    expect(ensured.pages[0].layout).toBe("hpdi_overview");
    expect(ensured.pages[0].label).toBe("Tổng quan");
    expect(ensured.pages[1].id).toBe("nhan-su");
  });
});
