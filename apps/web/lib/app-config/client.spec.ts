/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { getCatalogFeatures, createApp, validateDraft } from "./client";

vi.mock("../api/server", () => ({
  getTenantContext: vi.fn().mockResolvedValue({
    currentTenant: { id: "test-tenant-123", name: "Doanh nghiệp mẫu" },
    roles: ["designer"],
  }),
  apiCall: vi.fn(),
}));

describe("app-config client", () => {

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("API mode", () => {
    it("calls apiCall with correct endpoints in api mode", async () => {
      const { apiCall } = await import("../api/server");

      vi.mocked(apiCall).mockResolvedValueOnce({
        catalogVersion: "v1",
        features: [],
      });
      await getCatalogFeatures();
      expect(apiCall).toHaveBeenCalledWith("/v1/catalog/features");

      vi.mocked(apiCall).mockResolvedValueOnce({
        appId: "new-id",
        lockVersion: 1,
      });
      await createApp({
        schemaVersion: "2.5",
        name: "API App",
        appKey: "api_app",
      });
      expect(apiCall).toHaveBeenCalledWith("/v1/apps", {
        method: "POST",
        body: {
          schemaVersion: "2.5",
          name: "API App",
          appKey: "api_app",
        },
      });
    });

    it("validates the current unsaved definition instead of the persisted draft", async () => {
      const { apiCall } = await import("../api/server");
      const definition = {
        schemaVersion: "2.5" as const,
        appId: "123e4567-e89b-12d3-a456-426614174000",
        tenantId: "test-tenant-123",
        version: 1,
        name: "Unsaved app",
        features: [],
        roles: [],
        pages: [],
      };

      vi.mocked(apiCall).mockResolvedValueOnce({
        valid: false,
        snapshotChecksum: "draft-checksum",
        issues: [],
      });

      await validateDraft(definition.appId, definition.version, definition);

      expect(apiCall).toHaveBeenCalledWith(
        `/v1/apps/${definition.appId}/drafts/1/validate`,
        { method: "POST", body: { definition } },
      );
    });
  });
});
