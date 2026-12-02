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
vi.mock("server-only", () => ({}));

const mockApiCall = vi.fn();
const mockGetTenantContext = vi.fn();

vi.mock("../api/server", async () => {
  const actual = await vi.importActual<typeof import("../api/server")>("../api/server");
  return {
    ...actual,
    apiCall: (...args: unknown[]) => mockApiCall(...args),
    getTenantContext: (...args: unknown[]) => mockGetTenantContext(...args),
  };
});

import { listRuntimeApps } from "./client";

describe("listRuntimeApps (GET /v1/runtime/apps, #141)", () => {
  const origMode = process.env.APP_CONFIG_API_MODE;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTenantContext.mockResolvedValue({
      currentTenant: { id: "11111111-1111-4111-8111-111111111110", name: "T1", slug: "t1", status: "active" },
      currentMembership: { id: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d", roles: ["employee"] },
      roles: ["employee"],
    });
  });

  afterEach(() => {
    if (origMode === undefined) delete process.env.APP_CONFIG_API_MODE;
    else process.env.APP_CONFIG_API_MODE = origMode;
  });

  it("chế độ API gọi đúng route và mở gói { items } cho người dùng nghiệp vụ (không cần app.draft.read)", async () => {
    process.env.APP_CONFIG_API_MODE = "api";
    mockApiCall.mockResolvedValueOnce({
      items: [
        {
          appId: "5e843f69-13b6-4905-a36c-58361a4d8c63",
          version: 3,
          schemaVersion: "2.5",
          name: "CRM Kinh doanh",
          pinnedCatalogVersion: "2.5.0",
          snapshotChecksum: "sha256:abc",
        },
      ],
    });

    const apps = await listRuntimeApps();
    expect(mockApiCall).toHaveBeenCalledTimes(1);
    expect(mockApiCall).toHaveBeenCalledWith("/v1/runtime/apps");
    expect(apps).toHaveLength(1);
    expect(apps[0].name).toBe("CRM Kinh doanh");
    // Nhãn "Tên · vN" lấy thẳng version của bản đã xuất bản
    expect(apps[0].version).toBe(3);
  });

  it("chế độ mẫu chỉ trả app mẫu đã xuất bản, mỗi app một dòng với version đã xuất bản", async () => {
    process.env.APP_CONFIG_API_MODE = "mock";
    mockGetTenantContext.mockResolvedValue({
      currentTenant: { id: `mock-tenant-runtime-apps-${Date.now()}`, name: "Mock", slug: "mock", status: "active" },
      currentMembership: { id: "mock-mem-1", roles: ["employee"] },
      roles: ["employee"],
    });

    const apps = await listRuntimeApps();
    expect(mockApiCall).not.toHaveBeenCalled();
    expect(apps.length).toBeGreaterThanOrEqual(2);
    const ids = new Set(apps.map((a) => a.appId));
    expect(ids.size).toBe(apps.length);
    expect(ids.has("11111111-1111-4111-8111-111111111111")).toBe(true);
    expect(ids.has("22222222-2222-4222-8222-222222222222")).toBe(true);
    for (const a of apps) {
      expect(a.version).toBeGreaterThanOrEqual(1);
    }
  });
});
