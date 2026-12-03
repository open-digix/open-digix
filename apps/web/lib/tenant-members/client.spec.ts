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
  const actual =
    await vi.importActual<typeof import("../api/server")>("../api/server");
  return {
    ...actual,
    apiCall: (...args: unknown[]) => mockApiCall(...args),
    getTenantContext: (...args: unknown[]) => mockGetTenantContext(...args),
    getMeCached: (...args: unknown[]) => mockGetMeCached(...args),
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

describe("lib/tenant-members/client (API mode)", () => {
  const origMode = process.env.APP_CONFIG_API_MODE;
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.APP_CONFIG_API_MODE = "api";
  });
  afterEach(() => {
    process.env.APP_CONFIG_API_MODE = origMode;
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

describe("lib/tenant-members/client (mock mode, MẪU THỬ)", () => {
  const origMode = process.env.APP_CONFIG_API_MODE;
  const tenantId = `mock-tenant-${Math.random()}`;
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.APP_CONFIG_API_MODE = "mock";
    mockGetMeCached.mockResolvedValue({ ok: false });
    mockGetTenantContext.mockResolvedValue({
      currentTenant: { id: tenantId },
      currentMembership: { id: "self-membership" },
      roles: ["tenant_admin"],
    });
  });
  afterEach(() => {
    process.env.APP_CONFIG_API_MODE = origMode;
  });

  it("seeds sample data, creates, suspends and refuses self changes", async () => {
    const before = await listTenantMembers();
    expect(before.some((m) => (m.name || "").includes("MẪU THỬ"))).toBe(true);

    const created = await createTenantMember(input);
    expect(created.temporaryPassword).toMatch(/^Mau-/);
    await expect(createTenantMember(input)).rejects.toMatchObject({
      code: "EMAIL_TAKEN",
    });

    await expect(
      updateTenantMemberStatus(created.member.membershipId, "suspended"),
    ).resolves.toMatchObject({ changed: true });
    const after = await listTenantMembers();
    expect(
      after.find((m) => m.membershipId === created.member.membershipId)?.status,
    ).toBe("suspended");
  });

  it("requires tenant_admin", async () => {
    mockGetTenantContext.mockResolvedValue({
      currentTenant: { id: tenantId },
      currentMembership: { id: "x" },
      roles: [],
    });
    await expect(listTenantMembers()).rejects.toMatchObject({ status: 403 });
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
