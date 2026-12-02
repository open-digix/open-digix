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

import { assignAppRole } from "./client";
import { assignSelfPublisherRoleAction } from "./actions";
import { ApiError } from "../api/server";

const VALID_APP_ID = "5e843f69-13b6-4905-a36c-58361a4d8c63";
const VALID_MEMBERSHIP_ID = "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d";
const VALID_TENANT_ID = "11111111-2222-4333-8444-555555555555";

describe("assignAppRole & assignSelfPublisherRoleAction (F06 review fix)", () => {
  const origMode = process.env.APP_CONFIG_API_MODE;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.APP_CONFIG_API_MODE = "api";
    mockGetTenantContext.mockResolvedValue({
      currentTenant: { id: VALID_TENANT_ID, name: "QA F06", slug: "qa-f06", status: "active" },
      currentMembership: { id: VALID_MEMBERSHIP_ID, roles: ["tenant_admin"] },
      roles: ["tenant_admin"],
    });
  });

  afterEach(() => {
    if (origMode === undefined) {
      delete process.env.APP_CONFIG_API_MODE;
    } else {
      process.env.APP_CONFIG_API_MODE = origMode;
    }
  });

  it("gọi đúng PUT /v1/apps/:appId/memberships/:membershipId/roles với body { roleCode: 'publisher' }", async () => {
    mockApiCall.mockResolvedValueOnce({
      appId: VALID_APP_ID,
      membershipId: VALID_MEMBERSHIP_ID,
      roleCode: "publisher",
      status: "assigned",
    });

    const res = await assignSelfPublisherRoleAction(VALID_APP_ID);
    expect(res.ok).toBe(true);
    expect(mockApiCall).toHaveBeenCalledWith(
      `/v1/apps/${encodeURIComponent(VALID_APP_ID)}/memberships/${encodeURIComponent(VALID_MEMBERSHIP_ID)}/roles`,
      {
        method: "PUT",
        body: { roleCode: "publisher" },
      },
    );
  });

  it("coi 409 APP_ROLE_ALREADY_ASSIGNED là thành công", async () => {
    mockApiCall.mockRejectedValueOnce(
      new ApiError(409, "APP_ROLE_ALREADY_ASSIGNED", "Already assigned"),
    );

    const res = await assignAppRole(VALID_APP_ID, VALID_MEMBERSHIP_ID, "publisher");
    expect(res.status).toBe("assigned");
    expect(res.roleCode).toBe("publisher");
  });

  it("trả lỗi chung khi API thất bại khác 409", async () => {
    mockApiCall.mockRejectedValueOnce(new ApiError(500, "INTERNAL_ERROR", "DB down"));

    const res = await assignSelfPublisherRoleAction(VALID_APP_ID);
    expect(res.ok).toBe(false);
    expect(res.error).toContain("Không thể cấp vai trò Người xuất bản");
  });

  it("chặn người dùng không phải tenant_admin", async () => {
    mockGetTenantContext.mockResolvedValueOnce({
      currentTenant: { id: VALID_TENANT_ID, name: "QA F06", slug: "qa-f06", status: "active" },
      currentMembership: { id: VALID_MEMBERSHIP_ID, roles: ["designer"] },
      roles: ["designer"],
    });

    const res = await assignSelfPublisherRoleAction(VALID_APP_ID);
    expect(res.ok).toBe(false);
    expect(res.status).toBe(403);
    expect(mockApiCall).not.toHaveBeenCalled();
  });
});
