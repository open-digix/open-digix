/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, it, expect } from "vitest";
import { deriveRuntimeAccessRole, hasPermission, hasSystemPermission } from "./permissions";
import type { AppRole } from "./types";

describe("hasPermission", () => {
  const sampleRole: AppRole = {
    id: "buyer",
    permissions: [
      "erp.materials.materials.read",
      "erp.purchase_requests.requests.create",
      "erp.inventory.stock.read",
      "erp.purchase_requests.create", // Dạng cũ 2 phần (bị từ chối)
      "stock.read", // Dạng sai đứng 1 mình (bị từ chối)
    ],
  };

  it("khớp đúng dạng 3 phần: <featureId>.<resource>.<action>", () => {
    expect(
      hasPermission(sampleRole, {
        featureId: "erp.materials",
        resource: "materials",
        action: "read",
      })
    ).toBe(true);

    expect(
      hasPermission(sampleRole, {
        featureId: "erp.purchase_requests",
        resource: "requests",
        action: "create",
      })
    ).toBe(true);
  });

  it("từ chối dạng cũ 2 phần <featureId>.<action>", () => {
    expect(
      hasPermission(sampleRole, {
        featureId: "erp.purchase_requests",
        resource: "requests",
        action: "create_legacy",
      })
    ).toBe(false);
  });

  it("cấp erp.inventory.stock.read KHÔNG cho xem thành phần đọc receipts", () => {
    // Có stock.read
    expect(
      hasPermission(sampleRole, {
        featureId: "erp.inventory",
        resource: "stock",
        action: "read",
      })
    ).toBe(true);

    // Không có receipts.read -> bị từ chối
    expect(
      hasPermission(sampleRole, {
        featureId: "erp.inventory",
        resource: "receipts",
        action: "read",
      })
    ).toBe(false);
  });

  it("từ chối <resource>.<action> đứng một mình (ví dụ stock.read)", () => {
    // Role có "stock.read", nhưng không có featureId tiền tố erp.inventory.stock.read
    const roleWithBadPermission: AppRole = {
      id: "test",
      permissions: ["stock.read"],
    };
    const result = hasPermission(roleWithBadPermission, {
      featureId: "erp.inventory",
      resource: "stock",
      action: "read",
    });
    expect(result).toBe(false);
  });

  it("trả về false khi role thiếu quyền hoặc role null/undefined", () => {
    expect(
      hasPermission(sampleRole, {
        featureId: "erp.materials",
        resource: "materials",
        action: "delete",
      })
    ).toBe(false);

    expect(
      hasPermission(null, {
        featureId: "erp.materials",
        resource: "materials",
        action: "read",
      })
    ).toBe(false);

    expect(
      hasPermission(undefined, {
        featureId: "erp.materials",
        resource: "materials",
        action: "read",
      })
    ).toBe(false);
  });

  it("kiểm tra quyền hệ thống qua hasSystemPermission", () => {
    const adminRole: AppRole = {
      id: "publisher",
      permissions: ["share.manage", "ai.sources.manage"],
    };

    expect(hasSystemPermission(adminRole, "share.manage")).toBe(true);
    expect(hasSystemPermission(adminRole, "ai.sources.manage")).toBe(true);
    expect(hasSystemPermission(sampleRole, "share.manage")).toBe(false);
  });
});

describe("deriveRuntimeAccessRole", () => {
  it("suy ra quyen tu cac thanh phan B11 da loc (bang = read)", () => {
    const role = deriveRuntimeAccessRole({
      pages: [
        {
          components: [
            { featureId: "erp.purchase_requests", resource: "requests", type: "table" },
            { featureId: "erp.purchase_requests", resource: "requests", type: "action", action: "approve" },
          ],
        },
      ],
    });
    expect(role.permissions).toEqual([
      "erp.purchase_requests.requests.read",
      "erp.purchase_requests.requests.approve",
    ]);
    expect(
      hasPermission(role, { featureId: "erp.purchase_requests", resource: "requests", action: "approve" }),
    ).toBe(true);
    expect(
      hasPermission(role, { featureId: "erp.purchase_requests", resource: "requests", action: "submit" }),
    ).toBe(false);
  });
});
