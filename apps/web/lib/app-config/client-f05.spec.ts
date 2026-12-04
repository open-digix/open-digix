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

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("API mode contract", () => {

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

});
