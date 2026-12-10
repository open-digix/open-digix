/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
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

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTenantContext.mockResolvedValue({
      currentTenant: { id: "11111111-1111-4111-8111-111111111110", name: "T1", slug: "t1", status: "active" },
      currentMembership: { id: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d", roles: ["employee"] },
      roles: ["employee"],
    });
  });

  it("chế độ API gọi đúng route và mở gói { items } cho người dùng nghiệp vụ (không cần app.draft.read)", async () => {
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

});
