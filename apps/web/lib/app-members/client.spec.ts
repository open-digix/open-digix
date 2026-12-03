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
const mockGetMeCached = vi.fn();

vi.mock("../api/server", async () => {
  const actual = await vi.importActual<typeof import("../api/server")>("../api/server");
  return {
    ...actual,
    apiCall: (...args: unknown[]) => mockApiCall(...args),
    getTenantContext: (...args: unknown[]) => mockGetTenantContext(...args),
    getMeCached: (...args: unknown[]) => mockGetMeCached(...args),
  };
});

import {
  assignAppMemberRole,
  listAppMemberships,
  listAppRoles,
  mapAppMemberErrorVi,
  revokeAppRole,
} from "./client";
import { ApiError } from "../api/server";

const TENANT_ID = "11111111-1111-4111-8111-111111111110";
const APP_ID = "5e843f69-13b6-4905-a36c-58361a4d8c63";
const MEMBERSHIP_ID = "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d";

describe("lib/app-members/client (PR #149 API mode)", () => {
  const origMode = process.env.APP_CONFIG_API_MODE;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.APP_CONFIG_API_MODE = "api";
    mockGetTenantContext.mockResolvedValue({
      currentTenant: { id: TENANT_ID, name: "T1", slug: "t1", status: "active" },
      currentMembership: { id: MEMBERSHIP_ID, roles: ["tenant_admin"] },
      roles: ["tenant_admin"],
    });
  });

  afterEach(() => {
    if (origMode === undefined) delete process.env.APP_CONFIG_API_MODE;
    else process.env.APP_CONFIG_API_MODE = origMode;
  });

  it("gọi đúng route, method, body và encode cho listAppRoles, listAppMemberships, assign và revoke", async () => {
    mockApiCall.mockResolvedValueOnce({
      roles: [
        { code: "designer", name: "Designer", isSystem: true },
        { code: "buyer", name: "Buyer", isSystem: false },
      ],
    });
    const roles = await listAppRoles(APP_ID);
    expect(mockApiCall).toHaveBeenLastCalledWith(
      `/v1/apps/${encodeURIComponent(APP_ID)}/roles`,
    );
    expect(roles).toHaveLength(2);

    mockApiCall.mockResolvedValueOnce({
      memberships: [
        {
          membershipId: MEMBERSHIP_ID,
          name: "Dung Demo",
          email: "dung@example.com",
          roles: ["buyer"],
        },
      ],
    });
    const members = await listAppMemberships(APP_ID);
    expect(mockApiCall).toHaveBeenLastCalledWith(
      `/v1/apps/${encodeURIComponent(APP_ID)}/memberships`,
    );
    expect(members).toHaveLength(1);

    // Gán vai trò gặp 409 APP_ROLE_ALREADY_ASSIGNED -> coi như thành công
    mockApiCall.mockRejectedValueOnce(
      new ApiError(409, "APP_ROLE_ALREADY_ASSIGNED", "already assigned"),
    );
    const assigned = await assignAppMemberRole(APP_ID, MEMBERSHIP_ID, "buyer");
    expect(mockApiCall).toHaveBeenLastCalledWith(
      `/v1/apps/${encodeURIComponent(APP_ID)}/memberships/${encodeURIComponent(MEMBERSHIP_ID)}/roles`,
      {
        method: "PUT",
        body: { roleCode: "buyer" },
      },
    );
    expect(assigned.status).toBe("assigned");

    // Gỡ vai trò -> DELETE kèm body { roleCode }
    mockApiCall.mockResolvedValueOnce({
      appId: APP_ID,
      membershipId: MEMBERSHIP_ID,
      roleCode: "buyer",
      status: "revoked",
    });
    const revoked = await revokeAppRole(APP_ID, MEMBERSHIP_ID, "buyer");
    expect(mockApiCall).toHaveBeenLastCalledWith(
      `/v1/apps/${encodeURIComponent(APP_ID)}/memberships/${encodeURIComponent(MEMBERSHIP_ID)}/roles`,
      {
        method: "DELETE",
        body: { roleCode: "buyer" },
      },
    );
    expect(revoked.status).toBe("revoked");
  });

  it("chặn UUID không hợp lệ và ánh xạ lỗi 403 / 404 / 409 / 422 sang tiếng Việt", async () => {
    await expect(listAppRoles("not-a-uuid")).rejects.toThrow(/UUID/i);
    await expect(revokeAppRole(APP_ID, "bad-mem-id", "buyer")).rejects.toThrow(/UUID/i);

    expect(mapAppMemberErrorVi(new ApiError(403, "FORBIDDEN", "denied")).message).toContain(
      "Chỉ quản trị doanh nghiệp",
    );
    expect(
      mapAppMemberErrorVi(new ApiError(404, "MEMBERSHIP_NOT_FOUND", "missing")).message,
    ).toContain("Không tìm thấy thành viên");
    expect(
      mapAppMemberErrorVi(new ApiError(409, "APP_ROLE_ALREADY_ASSIGNED", "dup")).status,
    ).toBe(409);
    expect(
      mapAppMemberErrorVi(new ApiError(422, "APP_ROLE_NOT_FOUND", "unknown")).message,
    ).toContain("xuất bản ứng dụng");
  });
});

describe("lib/app-members/client (Mock mode)", () => {
  const origMode = process.env.APP_CONFIG_API_MODE;
  let tenantId = "";

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.APP_CONFIG_API_MODE = "mock";
    tenantId = `mock-members-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    mockGetMeCached.mockResolvedValue({ ok: false });
    mockGetTenantContext.mockResolvedValue({
      currentTenant: { id: tenantId, name: "Mock", slug: "mock", status: "active" },
      currentMembership: { id: MEMBERSHIP_ID, roles: ["tenant_admin"] },
      roles: ["tenant_admin"],
    });
  });

  afterEach(() => {
    if (origMode === undefined) delete process.env.APP_CONFIG_API_MODE;
    else process.env.APP_CONFIG_API_MODE = origMode;
  });

  it("tải vai trò từ bản xuất bản mẫu, gán / gỡ thành công và chặn người không phải tenant_admin", async () => {
    const erpId = "11111111-1111-4111-8111-111111111111";
    const roles = await listAppRoles(erpId);
    expect(roles.some((r) => r.code === "designer" && r.isSystem)).toBe(true);
    expect(roles.some((r) => r.code === "buyer" && !r.isSystem)).toBe(true);

    const members = await listAppMemberships(erpId);
    const target = members.find((m) => m.email === "nam.mau@digix.local");
    expect(target).toBeTruthy();

    await assignAppMemberRole(erpId, target!.membershipId, "buyer");
    const afterAssign = await listAppMemberships(erpId);
    expect(
      afterAssign.find((m) => m.membershipId === target!.membershipId)?.roles,
    ).toContain("buyer");

    await revokeAppRole(erpId, target!.membershipId, "buyer");
    const afterRevoke = await listAppMemberships(erpId);
    expect(
      afterRevoke.find((m) => m.membershipId === target!.membershipId)?.roles,
    ).not.toContain("buyer");

    // Non-tenant_admin bị 403
    mockGetTenantContext.mockResolvedValueOnce({
      currentTenant: { id: tenantId, name: "Mock", slug: "mock", status: "active" },
      currentMembership: { id: MEMBERSHIP_ID, roles: ["employee"] },
      roles: ["employee"],
    });
    await expect(listAppRoles(erpId)).rejects.toThrow(/quản trị doanh nghiệp/i);
  });
});
