/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { CATALOG_FIXTURE_FEATURES } from "./__fixtures__/catalog";
import {
  isRoleAutoPreset,
  presetPermissions,
  syncAutoPresetRolesForFeatures,
} from "./role-presets";
import {
  isSystemPermission,
  splitSystemPermissions,
  SYSTEM_PERMISSIONS,
} from "./system-permissions";

const erpFull = CATALOG_FIXTURE_FEATURES.filter((f) => f.domain === "erp");
const erpNoInventory = CATALOG_FIXTURE_FEATURES.filter(
  (f) => f.id === "erp.materials" || f.id === "erp.purchase_requests",
);

describe("system permissions (AI front)", () => {
  it("liệt kê đúng các quyền hệ thống backend chấp nhận", () => {
    expect(SYSTEM_PERMISSIONS.map((p) => p.permission)).toEqual([
      "ai.ask",
      "ai.runtime_data.read",
      "ai.runtime_data.read_all",
      "ai.sources.manage",
      "ai.egress.manage",
      "ai.write.propose",
      "ai.write.create",
      "ai.write.update",
      "ai.write.delete",
      "ai.write.receive",
      "ai.write.approve",
      "ai.write.restore",
      "share.manage",
    ]);
    expect(isSystemPermission("ai.ask")).toBe(true);
    expect(isSystemPermission("erp.materials.materials.read")).toBe(false);
    expect(splitSystemPermissions(["ai.ask", "erp.x.y.z"])).toEqual({
      feature: ["erp.x.y.z"],
      system: ["ai.ask"],
    });
  });

  it("vai trò mẫu có thêm ai.ask vẫn ở chế độ tự động", () => {
    const role = {
      id: "buyer",
      permissions: [...presetPermissions("buyer", erpFull), "ai.ask"],
    };
    expect(isRoleAutoPreset(role, erpFull)).toBe(true);
  });

  it("bật / tắt chức năng giữ nguyên quyền hệ thống của vai trò mẫu", () => {
    const role = {
      id: "buyer",
      permissions: [...presetPermissions("buyer", erpFull), "ai.ask"],
    };
    const [next] = syncAutoPresetRolesForFeatures({
      roles: [role],
      prevEnabledFeatures: erpFull,
      nextEnabledFeatures: erpNoInventory,
    });
    expect(next.permissions).toContain("ai.ask");
    expect(next.permissions).not.toContain("erp.inventory.stock.read");
  });
});
