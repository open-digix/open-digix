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
vi.mock("server-only", () => ({}));

const mockApiCall = vi.fn();

vi.mock("../api/server", async () => {
  const actual =
    await vi.importActual<typeof import("../api/server")>("../api/server");
  return {
    ...actual,
    apiCall: (...args: unknown[]) => mockApiCall(...args),
  };
});

import {
  createTenantMember,
  listTenantMembers,
  mapTenantMemberErrorVi,
  resetTenantMemberPassword,
  updateTenantMemberStatus,
} from "./client";
import { ApiError } from "../api/server";

const MEMBER_ID = "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d";
const input = {
  lastName: " Nguyễn Văn ",
  firstName: "Bình",
  email: "Binh@Example.com ",
  username: "Binh",
  role: "member" as const,
};

describe("lib/tenant-members/client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lists members from GET /v1/tenant/memberships", async () => {
    mockApiCall.mockResolvedValueOnce({
      memberships: [
        {
          membershipId: MEMBER_ID,
          name: "A",
          email: "a@x.vn",
          status: "suspended",
          roles: ["tenant_admin"],
          joinedAt: "2026-12-01T00:00:00Z",
        },
      ],
    });
    const rows = await listTenantMembers();
    expect(mockApiCall).toHaveBeenCalledWith("/v1/tenant/memberships");
    expect(rows[0]).toMatchObject({
      membershipId: MEMBER_ID,
      status: "suspended",
      roles: ["tenant_admin"],
    });
  });

  it("posts a normalized body without any password", async () => {
    mockApiCall.mockResolvedValueOnce({
      member: {
        membershipId: MEMBER_ID,
        name: "Nguyễn Văn Bình",
        email: "binh@example.com",
        status: "active",
        roles: [],
        joinedAt: "x",
      },
      username: "binh",
      temporaryPassword: "Tmp-Abc-12345",
    });
    const created = await createTenantMember(input);
    expect(mockApiCall).toHaveBeenCalledWith("/v1/tenant/memberships", {
      method: "POST",
      body: {
        lastName: "Nguyễn Văn",
        firstName: "Bình",
        email: "binh@example.com",
        username: "binh",
        role: "member",
      },
    });
    expect(created.temporaryPassword).toBe("Tmp-Abc-12345");
  });

  it("rejects invalid input before calling the API", async () => {
    await expect(
      createTenantMember({ ...input, email: "sai" }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(mockApiCall).not.toHaveBeenCalled();
  });

  it("patches status and posts reset-password", async () => {
    mockApiCall.mockResolvedValueOnce({
      membershipId: MEMBER_ID,
      status: "suspended",
      changed: true,
    });
    await updateTenantMemberStatus(MEMBER_ID, "suspended");
    expect(mockApiCall).toHaveBeenLastCalledWith(
      `/v1/tenant/memberships/${MEMBER_ID}`,
      { method: "PATCH", body: { status: "suspended" } },
    );

    mockApiCall.mockResolvedValueOnce({
      membershipId: MEMBER_ID,
      temporaryPassword: "Tmp",
    });
    await resetTenantMemberPassword(MEMBER_ID);
    expect(mockApiCall).toHaveBeenLastCalledWith(
      `/v1/tenant/memberships/${MEMBER_ID}/reset-password`,
      { method: "POST" },
    );
  });

  it("rejects malformed membership ids", async () => {
    await expect(
      updateTenantMemberStatus("../x", "active"),
    ).rejects.toBeInstanceOf(ApiError);
    await expect(resetTenantMemberPassword("abc")).rejects.toBeInstanceOf(
      ApiError,
    );
    expect(mockApiCall).not.toHaveBeenCalled();
  });
});

describe("mapTenantMemberErrorVi", () => {
  it.each([
    ["EMAIL_TAKEN", 409, "Email này đã có tài khoản"],
    ["LAST_TENANT_ADMIN", 409, "ít nhất một quản trị"],
    ["MEMBER_SHARED_ACCOUNT", 409, "doanh nghiệp khác"],
    ["ROLE_REQUIRED", 403, "Chỉ quản trị doanh nghiệp"],
    ["HTTP_404", 404, "chưa hỗ trợ"],
    ["UNAVAILABLE", 503, "tạm thời không phản hồi"],
  ])("maps %s", (code, status, text) => {
    expect(
      mapTenantMemberErrorVi(new ApiError(status, code, "x")).message,
    ).toContain(text);
  });
});
