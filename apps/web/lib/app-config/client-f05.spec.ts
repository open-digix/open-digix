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

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  createApp,
  getDraft,
  patchDraft,
  previewDraft,
  publishDraft,
  reconcilePublish,
  getPublishedVersion,
} from "./client";
import type { AppDraftDefinitionV25 } from "./types";

vi.mock("../api/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/server")>();
  return {
    ...actual,
    getTenantContext: vi.fn().mockResolvedValue({
      currentTenant: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name: "Tenant Test" },
      roles: ["designer"],
    }),
    apiCall: vi.fn(),
  };
});

const VALID_APP_ID = "11111111-1111-4111-8111-111111111111";
const VALID_TENANT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const baseDefinition: AppDraftDefinitionV25 = {
  schemaVersion: "2.5",
  startingPoint: "erp",
  tenantId: VALID_TENANT_ID,
  appId: VALID_APP_ID,
  version: 1,
  name: "ERP Test",
  features: [{ id: "erp.materials", version: 1 }],
  roles: [
    { id: "buyer", permissions: ["erp.materials.materials.read"] },
    { id: "admin_kho", permissions: ["erp.materials.materials.read", "erp.materials.materials.create"] },
  ],
  pages: [
    {
      id: "vat_tu",
      label: "Vật tư",
      path: "vat_tu",
      layout: "single",
      menuOrder: 0,
      components: [
        {
          id: "bang_vt",
          type: "table",
          featureId: "erp.materials",
          resource: "materials",
          zone: "main",
          order: 0,
        },
        {
          id: "form_vt",
          type: "form",
          featureId: "erp.materials",
          resource: "materials",
          action: "create",
          zone: "main",
          order: 1,
        },
      ],
    },
  ],
};

describe("app-config F05 client & mock contract (B09/B10)", () => {
  const originalEnv = process.env.APP_CONFIG_API_MODE;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env.APP_CONFIG_API_MODE = originalEnv;
  });

  describe("API mode contract", () => {
    beforeEach(() => {
      process.env.APP_CONFIG_API_MODE = "api";
    });

    it("patchDraft gui body { lockVersion, definition } day du kem header Idempotency-Key", async () => {
      const { apiCall } = await import("../api/server");
      vi.mocked(apiCall).mockResolvedValueOnce({
        revisionId: "rev-1",
        revisionNo: 2,
        lockVersion: 2,
        snapshotChecksum: "a".repeat(64),
        createdAt: "2026-12-01T10:00:00.000Z",
      });

      const res = await patchDraft(VALID_APP_ID, {
        lockVersion: 1,
        definition: baseDefinition,
        idempotencyKey: "idem-key-001",
      });

      expect(res.lockVersion).toBe(2);
      expect(apiCall).toHaveBeenCalledWith(
        `/v1/apps/${encodeURIComponent(VALID_APP_ID)}/drafts/1`,
        expect.objectContaining({
          method: "PATCH",
          headers: { "Idempotency-Key": "idem-key-001" },
          body: expect.objectContaining({
            lockVersion: 1,
            definition: expect.objectContaining({
              schemaVersion: "2.5",
              appId: VALID_APP_ID,
            }),
          }),
        }),
      );
    });

    it("chan appId khong phai UUID truoc khi dung duong dan API", async () => {
      await expect(getDraft("../../etc/passwd")).rejects.toMatchObject({
        status: 400,
        code: "INVALID_APP_ID",
      });
    });

    it("previewDraft, publishDraft, reconcilePublish va getPublishedVersion goi dung route", async () => {
      const { apiCall } = await import("../api/server");
      vi.mocked(apiCall).mockResolvedValue({ ok: true });

      await previewDraft(VALID_APP_ID, { roleId: "buyer", viewport: "mobile" }, 1);
      expect(apiCall).toHaveBeenCalledWith(
        `/v1/apps/${encodeURIComponent(VALID_APP_ID)}/drafts/1/preview`,
        {
          method: "POST",
          body: { roleId: "buyer", viewport: "mobile" },
        },
      );

      const checksum = "b".repeat(64);
      await publishDraft(VALID_APP_ID, {
        expectedChecksum: checksum,
        lockVersion: 2,
        idempotencyKey: "pub-key-1",
      });
      expect(apiCall).toHaveBeenCalledWith(
        `/v1/apps/${encodeURIComponent(VALID_APP_ID)}/drafts/1/publish`,
        {
          method: "POST",
          headers: { "Idempotency-Key": "pub-key-1" },
          body: { expectedChecksum: checksum, lockVersion: 2 },
        },
      );

      await reconcilePublish(VALID_APP_ID, "rec-key-1");
      expect(apiCall).toHaveBeenCalledWith(
        `/v1/apps/${encodeURIComponent(VALID_APP_ID)}/drafts/1/publish/reconcile`,
        {
          method: "POST",
          headers: { "Idempotency-Key": "rec-key-1" },
        },
      );

      await getPublishedVersion(VALID_APP_ID, 2);
      expect(apiCall).toHaveBeenCalledWith(
        `/v1/apps/${encodeURIComponent(VALID_APP_ID)}/versions/2`,
      );
    });
  });

  describe("Mock mode parity (422 validation & preview role filter)", () => {
    beforeEach(() => {
      process.env.APP_CONFIG_API_MODE = "mock";
    });

    it("tra 422 DRAFT_VALIDATION_FAILED voi path khi thanh phan dung chuc nang chua bat hoac trung path", async () => {
      const created = await createApp({
        schemaVersion: "2.5",
        name: "Mock Validation Test",
        appKey: `mock_val_${Date.now()}`,
      });

      const invalidDef: AppDraftDefinitionV25 = {
        ...created.definition,
        features: [{ id: "erp.materials", version: 1 }],
        roles: [{ id: "buyer", permissions: ["erp.materials.materials.read", "invalid.perm.here"] }],
        pages: [
          {
            id: "p_one",
            label: "Trang 1",
            path: "trung_path",
            layout: "single",
            menuOrder: 0,
            components: [
              {
                id: "c_one",
                type: "table",
                featureId: "erp.inventory", // chưa bật!
                resource: "stock",
                zone: "main",
                order: 0,
              },
            ],
          },
          {
            id: "p_two",
            label: "Trang 2",
            path: "trung_path", // trùng path!
            layout: "single",
            menuOrder: 1,
            visibleToRoles: ["ghost_role"], // vai trò không tồn tại!
            components: [],
          },
        ],
      };

      await expect(
        patchDraft(created.appId, {
          lockVersion: 1,
          definition: invalidDef,
        }),
      ).rejects.toMatchObject({
        status: 422,
        code: "DRAFT_VALIDATION_FAILED",
        issues: expect.arrayContaining([
          expect.objectContaining({ code: "COMPONENT_FEATURE_DISABLED", path: "/pages/0/components/0/featureId" }),
          expect.objectContaining({ code: "UNKNOWN_PERMISSION", path: "/roles/0/permissions/1" }),
          expect.objectContaining({ code: "DUPLICATE_PATH", path: "/pages/1/path" }),
          expect.objectContaining({ code: "UNKNOWN_ROLE", path: "/pages/1/visibleToRoles/0" }),
        ]),
      });
    });

    it("previewDraft trong che do mock loc snapshot.pages dung theo quyen vai tro", async () => {
      const created = await createApp({
        schemaVersion: "2.5",
        name: "Mock Preview Filter",
        appKey: `mock_prev_${Date.now()}`,
      });

      await patchDraft(created.appId, {
        lockVersion: 1,
        definition: {
          ...baseDefinition,
          appId: created.appId,
          tenantId: created.definition.tenantId,
        },
      });

      // buyer chỉ có quyền read -> chỉ thấy bảng, không thấy form tạo
      const buyerPrev = await previewDraft(created.appId, {
        roleId: "buyer",
        viewport: "desktop",
      });
      expect(buyerPrev.snapshot.pages).toHaveLength(1);
      expect(buyerPrev.snapshot.pages[0].components).toHaveLength(1);
      expect(buyerPrev.snapshot.pages[0].components[0].type).toBe("table");

      // admin_kho có cả read + create -> thấy cả 2 thành phần
      const adminPrev = await previewDraft(created.appId, {
        roleId: "admin_kho",
        viewport: "mobile",
      });
      expect(adminPrev.snapshot.pages).toHaveLength(1);
      expect(adminPrev.snapshot.pages[0].components).toHaveLength(2);
    });
  });
});
