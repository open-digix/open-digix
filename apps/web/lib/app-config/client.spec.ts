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
import { getCatalogFeatures, createApp } from "./client";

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
  });
});
