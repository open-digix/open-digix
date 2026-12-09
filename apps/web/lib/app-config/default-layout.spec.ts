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
import { CATALOG_FIXTURE_FEATURES } from "./__fixtures__/catalog";
import {
  applyAutoRolesToComponent,
  buildDefaultAppLayout,
  rolesForComponent,
} from "./default-layout";
import type { AppDraftPage, CatalogFeature } from "./types";

const pick = (...ids: string[]): CatalogFeature[] =>
  CATALOG_FIXTURE_FEATURES.filter((f) => ids.includes(f.id));

const ERP = pick("erp.materials", "erp.purchase_requests", "erp.inventory");
const CRM = pick("crm.customers", "crm.opportunities");

describe("buildDefaultAppLayout", () => {
  it("adds an attendance approval inbox only for an approver role", () => {
    const attendance: CatalogFeature = {
      id: "hr.attendance",
      version: 1,
      domain: "hr",
      resources: ["requests"],
      actions: [
        {
          resource: "requests",
          action: "read",
          permission: "hr.attendance.requests.read",
        },
        {
          resource: "requests",
          action: "approve",
          permission: "hr.attendance.requests.approve",
        },
      ],
      permissions: [
        "hr.attendance.requests.read",
        "hr.attendance.requests.approve",
      ],
      components: ["table", "my_tasks"],
      dependencies: [],
      status: "supported",
    };
    const { pages } = buildDefaultAppLayout([attendance]);
    expect(pages[0].id).toBe("tong-quan");
    expect(pages[0].layout).toBe("hpdi_overview");
    expect(pages.find((page) => page.id === "don-cham-cong")?.label).toBe(
      "Đơn chấm công",
    );
  });

  it("uses Vietnamese page names for HR attendance resources", () => {
    const attendance: CatalogFeature = {
      id: "hr.attendance",
      version: 1,
      domain: "hr",
      resources: ["shifts", "assignments", "events", "requests", "periods"],
      actions: [
        ...["shifts", "assignments", "events", "requests", "periods"].map(
          (resource) => ({
            resource,
            action: "read",
            permission: `hr.attendance.${resource}.read`,
          }),
        ),
      ],
      permissions: [],
      components: ["table"],
      dependencies: [],
      status: "supported",
    };
    const { roles, pages } = buildDefaultAppLayout([attendance]);

    expect(pages.map(({ id, label }) => [id, label])).toEqual(
      expect.arrayContaining([
        ["ca-lam-viec", "Ca làm việc"],
        ["phan-ca", "Phân ca"],
        ["bang-cham-cong", "Bảng chấm công"],
        ["don-cham-cong", "Đơn chấm công"],
        ["ky-cong", "Kỳ công"],
      ]),
    );
    expect(roles.find((role) => role.id === "employee")?.permissions).not.toContain(
      "hr.attendance.shifts.read",
    );
    expect(roles.find((role) => role.id === "employee")?.permissions).not.toContain(
      "hr.attendance.assignments.read",
    );
    for (const id of ["ca-lam-viec", "phan-ca"]) {
      expect(pages.find((page) => page.id === id)?.visibleToRoles).not.toContain("employee");
    }
  });

  it("quyền lịch ca theo phạm vi và lịch nghỉ/lễ không sinh nút hay trang mặc định", () => {
    const act = (resource: string, action: string) => ({
      resource,
      action,
      permission: `hr.attendance.${resource}.${action}`,
    });
    const attendance: CatalogFeature = {
      id: "hr.attendance",
      version: 1,
      domain: "hr",
      resources: ["assignments", "calendar"],
      actions: [
        act("assignments", "read"),
        act("assignments", "read_self"),
        act("assignments", "read_team"),
        act("assignments", "change"),
        act("calendar", "manage"),
      ],
      permissions: [],
      components: ["table", "action"],
      dependencies: [],
      status: "supported",
    };
    const { pages } = buildDefaultAppLayout([attendance]);
    const components = pages.flatMap((page) => page.components);
    expect(components.some((c) => c.resource === "calendar")).toBe(false);
    expect(components.some((c) => c.action === "read_self" || c.action === "read_team")).toBe(false);
    expect(pages.find((page) => page.id === "phan-ca")).toBeTruthy();
  });

  it("ERP: tao san buyer, approver, warehouse voi quyen mau va Dung tro ly AI", () => {
    const { roles } = buildDefaultAppLayout(ERP);
    expect(roles.map((r) => r.id)).toEqual(["buyer", "approver", "warehouse"]);
    const buyer = roles.find((r) => r.id === "buyer")!;
    expect(buyer.permissions).toEqual(
      expect.arrayContaining([
        "erp.purchase_requests.requests.create",
        "erp.purchase_requests.requests.submit",
        "ai.ask",
        "ai.runtime_data.read",
      ]),
    );
    expect(buyer.permissions).not.toContain(
      "erp.purchase_requests.requests.approve",
    );
    // Không đưa vai trò hệ thống hay vai trò CRM vào app ERP
    expect(
      roles.some((r) => ["designer", "publisher", "sales"].includes(r.id)),
    ).toBe(false);
  });

  it("CRM: chi co sales va du trang Tong quan HPDI + nghiep vu", () => {
    const { roles, pages } = buildDefaultAppLayout(CRM);
    expect(roles.map((r) => r.id)).toEqual(["sales"]);
    // Liên hệ nằm trong chi tiết khách hàng, không có trang riêng (cần khách hàng cha)
    expect(pages.map((p) => p.label)).toEqual([
      "Tổng quan",
      "Khách hàng",
      "Cơ hội",
    ]);
    expect(pages[0].layout).toBe("hpdi_overview");
  });

  it("an/hien dung theo quyen: khoi chi hien voi vai tro co quyen, trang hien voi vai tro thay it nhat 1 khoi", () => {
    const { roles, pages } = buildDefaultAppLayout(ERP);
    const purchase = pages.find((p) => p.id === "yeu-cau-mua")!;
    const byAction = (a?: string, t?: string) =>
      purchase.components.find((c) => c.action === a && (!t || c.type === t))!;
    expect(byAction("create", "form").visibleToRoles).toEqual(["buyer"]);
    expect(byAction("approve").visibleToRoles).toEqual(["approver"]);
    expect(
      purchase.components.find((c) => c.type === "table")!.visibleToRoles,
    ).toEqual(["buyer", "approver", "warehouse"]);
    expect(pages.find((p) => p.id === "nhap-kho")!.visibleToRoles).toEqual([
      "warehouse",
    ]);

    // Mọi vai trò được xem khối đều có đúng quyền của khối đó
    for (const page of pages) {
      for (const comp of page.components) {
        const feature = ERP.find((f) => f.id === comp.featureId);
        expect(rolesForComponent(roles, feature, comp)).toEqual(
          comp.visibleToRoles,
        );
        expect(
          comp.visibleToRoles!.every((r) => page.visibleToRoles!.includes(r)),
        ).toBe(true);
      }
    }
  });

  it("thu kho tao duoc vat tu de app ERP moi dung duoc ngay", () => {
    const { pages } = buildDefaultAppLayout(ERP);
    const materials = pages.find((p) => p.id === "vat-tu")!;
    const form = materials.components.find((c) => c.type === "form")!;
    expect(form.action).toBe("create");
    expect(form.visibleToRoles).toEqual(["warehouse"]);
  });

  it("nut thao tac co nhan tieng Viet", () => {
    const { pages } = buildDefaultAppLayout(ERP);
    const labels = pages.flatMap((p) =>
      p.components.filter((c) => c.type === "action").map((c) => c.label),
    );
    expect(labels).toEqual(
      expect.arrayContaining(["Gửi duyệt", "Phê duyệt", "Từ chối", "Nhập kho"]),
    );
  });

  it("app trong (khong chuc nang) khong tao gi", () => {
    expect(buildDefaultAppLayout([])).toEqual({ roles: [], pages: [] });
  });
});

describe("applyAutoRolesToComponent (#188)", () => {
  it("tick san vai tro co quyen cho khoi moi va mo rong vai tro duoc xem cua trang", () => {
    const { roles } = buildDefaultAppLayout(ERP);
    const page: AppDraftPage = {
      id: "trang",
      label: "Trang",
      path: "trang",
      layout: "single",
      visibleToRoles: ["warehouse"],
      components: [
        {
          id: "tp",
          type: "action",
          featureId: "erp.purchase_requests",
          resource: "requests",
          action: "approve",
          zone: "main",
        },
      ],
    };
    const next = applyAutoRolesToComponent(page, 0, roles, ERP);
    expect(next.components[0].visibleToRoles).toEqual(["approver"]);
    expect(next.visibleToRoles).toEqual(["warehouse", "approver"]);
  });

  it("khong vai tro nao co quyen thi de trong, khong doi trang", () => {
    // Chỉ còn buyer: không ai có quyền tạo vật tư
    const roles = buildDefaultAppLayout(ERP).roles.filter(
      (r) => r.id === "buyer",
    );
    const page: AppDraftPage = {
      id: "trang",
      label: "Trang",
      path: "trang",
      layout: "single",
      components: [
        {
          id: "tp",
          type: "form",
          featureId: "erp.materials",
          resource: "materials",
          action: "create",
          zone: "main",
        },
      ],
    };
    const next = applyAutoRolesToComponent(page, 0, roles, ERP);
    expect(next.components[0].visibleToRoles).toBeUndefined();
    expect(next.visibleToRoles).toBeUndefined();
  });
});
