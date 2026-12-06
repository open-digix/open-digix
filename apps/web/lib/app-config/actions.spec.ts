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

import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  createAppWithFeaturesAction,
  patchDraftFeaturesAction,
  validateDraftAction,
} from "./actions";
import * as serverApi from "../api/server";
import * as client from "./client";
import type { TenantContext } from "../tenant/types";
import type { AppDraftDefinitionV25 } from "./types";
import {
  CATALOG_FIXTURE_FEATURES,
  CATALOG_FIXTURE_VERSION,
} from "./__fixtures__/catalog";

vi.mock("../api/server", () => ({
  getTenantContext: vi.fn(),
}));

vi.mock("./client", () => ({
  createApp: vi.fn(),
  patchDraft: vi.fn(),
  getDraft: vi.fn(),
  validateDraft: vi.fn(),
  previewDraft: vi.fn(),
  getCatalogFeatures: vi.fn(),
  getPresets: vi.fn(),
}));

const mockDraftDef: AppDraftDefinitionV25 = {
  schemaVersion: "2.5",
  appId: "app-new-123",
  name: "Test App",
  version: 1,
  tenantId: "t1",
  features: [],
  roles: [],
  pages: [],
};

const createMockContext = (roles: string[]): TenantContext => ({
  me: {
    user: {
      id: "u1",
      subject: "sub1",
      email: "user@example.com",
      displayName: "Test User",
      status: "active",
    },
    memberships: [],
    activeMembership: null,
  },
  activeMemberships: [],
  currentMembership: null,
  currentTenant: null,
  roles,
  needsTenantSelection: false,
});

describe("app-config Server Actions role enforcement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("createAppWithFeaturesAction", () => {
    it("returns 401 UNAUTHENTICATED when tenant context is missing", async () => {
      vi.mocked(serverApi.getTenantContext).mockResolvedValueOnce(null);

      const res = await createAppWithFeaturesAction({
        name: "Test App",
        appKey: "test_app",
        selectedFeatures: ["erp.materials"],
      });

      expect(res.ok).toBe(false);
      expect(res.status).toBe(401);
      expect(res.code).toBe("UNAUTHENTICATED");
    });

    it("returns 403 FORBIDDEN when user only has publisher or operator role", async () => {
      vi.mocked(serverApi.getTenantContext).mockResolvedValueOnce(
        createMockContext(["publisher", "operator"]),
      );

      const res = await createAppWithFeaturesAction({
        name: "Test App",
        appKey: "test_app",
        selectedFeatures: ["erp.materials"],
      });

      expect(res.ok).toBe(false);
      expect(res.status).toBe(403);
      expect(res.code).toBe("FORBIDDEN");
      expect(res.kind).toBe("forbidden");
      expect(client.createApp).not.toHaveBeenCalled();
    });

    it("proceeds when user has designer role", async () => {
      vi.mocked(serverApi.getTenantContext).mockResolvedValueOnce(
        createMockContext(["designer"]),
      );

      vi.mocked(client.createApp).mockResolvedValueOnce({
        appId: "app-new-123",
        version: 1,
        lockVersion: 1,
        definition: mockDraftDef,
        draft: mockDraftDef,
      });
      vi.mocked(client.patchDraft).mockResolvedValueOnce({
        appId: "app-new-123",
        lockVersion: 2,
        definition: mockDraftDef,
      });

      const res = await createAppWithFeaturesAction({
        name: "Test App",
        appKey: "test_app",
        selectedFeatures: ["erp.materials"],
      });

      expect(res.ok).toBe(true);
      expect(res.appId).toBe("app-new-123");
    });

    it("dien san vai tro, quyen va trang day du cho app ERP moi", async () => {
      vi.mocked(serverApi.getTenantContext).mockResolvedValueOnce(
        createMockContext(["designer"]),
      );
      vi.mocked(client.createApp).mockResolvedValueOnce({
        appId: "app-new-123",
        version: 1,
        lockVersion: 1,
        definition: mockDraftDef,
        draft: mockDraftDef,
      });
      vi.mocked(client.getCatalogFeatures).mockResolvedValueOnce({
        catalogVersion: CATALOG_FIXTURE_VERSION,
        features: CATALOG_FIXTURE_FEATURES,
      });
      vi.mocked(client.patchDraft).mockResolvedValueOnce({
        appId: "app-new-123",
        lockVersion: 2,
        definition: mockDraftDef,
      });

      const res = await createAppWithFeaturesAction({
        name: "ERP moi",
        appKey: "erp_moi",
        startingPoint: "erp",
        selectedFeatures: ["erp.materials", "erp.purchase_requests", "erp.inventory"],
      });

      expect(res.ok).toBe(true);
      const patch = vi.mocked(client.patchDraft).mock.calls.at(-1)?.[1];
      const def = patch?.definition;
      expect(def?.roles.map((r) => r.id)).toEqual(["buyer", "approver", "warehouse"]);
      expect(def?.pages.map((p) => p.id)).toEqual(["tong-quan", "vat-tu", "yeu-cau-mua", "nhap-kho", "ton-kho"]);
    });

    it("van luu chuc nang khi khong lay duoc catalog", async () => {
      vi.mocked(serverApi.getTenantContext).mockResolvedValueOnce(
        createMockContext(["designer"]),
      );
      vi.mocked(client.createApp).mockResolvedValueOnce({
        appId: "app-new-123",
        version: 1,
        lockVersion: 1,
        definition: mockDraftDef,
        draft: mockDraftDef,
      });
      vi.mocked(client.getCatalogFeatures).mockRejectedValueOnce(new Error("down"));
      vi.mocked(client.patchDraft).mockResolvedValueOnce({
        appId: "app-new-123",
        lockVersion: 2,
        definition: mockDraftDef,
      });

      const res = await createAppWithFeaturesAction({
        name: "ERP moi",
        appKey: "erp_moi",
        selectedFeatures: ["erp.materials"],
      });

      expect(res.ok).toBe(true);
      const def = vi.mocked(client.patchDraft).mock.calls.at(-1)?.[1].definition;
      expect(def?.features).toEqual([{ id: "erp.materials", version: 1 }]);
      expect(def?.roles).toEqual([]);
      expect(def?.pages).toEqual([]);
    });
  });

  describe("patchDraftFeaturesAction", () => {
    it("dien san trang va vai tro khi them chuc nang vao ban nhap trong", async () => {
      vi.mocked(serverApi.getTenantContext).mockResolvedValueOnce(
        createMockContext(["designer"]),
      );
      vi.mocked(client.getDraft).mockResolvedValueOnce({
        appId: "app-123",
        version: 1,
        lockVersion: 1,
        definition: { ...mockDraftDef, appId: "app-123" },
      });
      vi.mocked(client.getCatalogFeatures).mockResolvedValueOnce({
        catalogVersion: CATALOG_FIXTURE_VERSION,
        features: CATALOG_FIXTURE_FEATURES,
      });
      vi.mocked(client.patchDraft).mockImplementationOnce(async (_appId, patch) => ({
        appId: "app-123",
        lockVersion: 2,
        definition: patch.definition!,
      }));

      const res = await patchDraftFeaturesAction(
        "app-123", 1, ["erp.materials", "erp.purchase_requests", "erp.inventory"],
      );

      expect(res.ok).toBe(true);
      expect(res.definition?.roles.map((r) => r.id)).toEqual(["buyer", "approver", "warehouse"]);
      expect(res.definition?.pages.map((p) => p.id)).toEqual([
        "tong-quan", "vat-tu", "yeu-cau-mua", "nhap-kho", "ton-kho",
      ]);
    });

    it("giu nguyen trang va vai tro da chinh tay", async () => {
      vi.mocked(serverApi.getTenantContext).mockResolvedValueOnce(
        createMockContext(["designer"]),
      );
      const custom = {
        ...mockDraftDef,
        roles: [{ id: "custom", permissions: ["erp.materials.materials.read"] }],
        pages: [{ id: "custom", label: "Custom", path: "custom", layout: "single" as const, components: [] }],
      };
      vi.mocked(client.getDraft).mockResolvedValueOnce({
        appId: "app-123", version: 1, lockVersion: 1, definition: custom,
      });
      vi.mocked(client.patchDraft).mockResolvedValueOnce({
        appId: "app-123", lockVersion: 2, definition: custom,
      });

      await patchDraftFeaturesAction("app-123", 1, ["erp.materials"]);

      expect(vi.mocked(client.patchDraft).mock.calls.at(-1)?.[1].definition).toMatchObject({
        roles: custom.roles,
        pages: custom.pages,
      });
      expect(client.getCatalogFeatures).not.toHaveBeenCalled();
    });

    it("returns 403 FORBIDDEN when user only has publisher role", async () => {
      vi.mocked(serverApi.getTenantContext).mockResolvedValueOnce(
        createMockContext(["publisher"]),
      );

      const res = await patchDraftFeaturesAction("app-123", 1, ["erp.materials"]);

      expect(res.ok).toBe(false);
      expect(res.status).toBe(403);
      expect(res.code).toBe("FORBIDDEN");
      expect(res.kind).toBe("forbidden");
      expect(client.patchDraft).not.toHaveBeenCalled();
    });

    it("proceeds when user has tenant_admin role", async () => {
      vi.mocked(serverApi.getTenantContext).mockResolvedValueOnce(
        createMockContext(["tenant_admin"]),
      );

      vi.mocked(client.patchDraft).mockResolvedValueOnce({
        appId: "app-123",
        lockVersion: 3,
        definition: mockDraftDef,
      });

      const res = await patchDraftFeaturesAction("app-123", 2, ["erp.materials", "erp.inventory"]);

      expect(res.ok).toBe(true);
      expect(res.newLockVersion).toBe(3);
    });
  });

  describe("validateDraftAction", () => {
    it("che do API goi thang POST .../validate (khong vong PATCH -> preview) va tra ve issues", async () => {
      vi.mocked(client.validateDraft).mockResolvedValueOnce({
        valid: false,
        snapshotChecksum: "chk-api-1",
        issues: [
          {
            code: "COMPONENT_FEATURE_DISABLED",
            path: "/pages/0/components/0/featureId",
            message: "Component feature is not enabled.",
          },
        ],
      });

      const res = await validateDraftAction("app-123", {
        lockVersion: 2,
        definition: mockDraftDef,
      });

      expect(client.validateDraft).toHaveBeenCalledWith("app-123", 1, mockDraftDef);
      expect(client.patchDraft).not.toHaveBeenCalled();
      expect(client.previewDraft).not.toHaveBeenCalled();
      expect(res.ok).toBe(true);
      expect(res.valid).toBe(false);
      expect(res.snapshotChecksum).toBe("chk-api-1");
      expect(res.issues).toHaveLength(1);
      expect(res.issues[0].code).toBe("COMPONENT_FEATURE_DISABLED");
    });

    it("che do API tra valid=true khi POST .../validate khong co loi", async () => {
      vi.mocked(client.validateDraft).mockResolvedValueOnce({
        valid: true,
        snapshotChecksum: "chk-api-ok",
        issues: [],
      });

      const res = await validateDraftAction("app-123");
      expect(client.validateDraft).toHaveBeenCalledWith("app-123");
      expect(res.ok).toBe(true);
      expect(res.valid).toBe(true);
      expect(res.issues).toEqual([]);
    });
  });
});
