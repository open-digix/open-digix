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

import {
  createShare,
  listIncomingShares,
  listShares,
  mapAppShareErrorVi,
  readSharedMaterial,
  revokeShare,
  updateShare,
  updateSharedNote,
} from "./client";
import { createShareAction } from "./actions";
import { assignMockAppRole } from "../app-config/mock-store";
import { ApiError } from "../api/server";

const TENANT_ID = "11111111-1111-4111-8111-111111111110";
const SOURCE_APP_ID = "a1000000-0000-4000-8000-000000000001";
const TARGET_APP_ID = "a1000000-0000-4000-8000-000000000002";
const SHARE_ID = "e2000000-0000-4000-8000-000000000001";
const MAT_1 = "d1000000-0000-4000-8000-000000000001";
const MAT_2 = "d1000000-0000-4000-8000-000000000002";

describe("lib/app-sharing/client (API mode)", () => {
  const origMode = process.env.APP_CONFIG_API_MODE;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.APP_CONFIG_API_MODE = "api";
    mockGetTenantContext.mockResolvedValue({
      currentTenant: { id: TENANT_ID, name: "T1", slug: "t1", status: "active" },
      currentMembership: { id: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d", roles: ["tenant_admin"] },
      roles: ["tenant_admin"],
    });
  });

  afterEach(() => {
    if (origMode === undefined) delete process.env.APP_CONFIG_API_MODE;
    else process.env.APP_CONFIG_API_MODE = origMode;
  });

  it("gọi đúng route/query/body/headers cho listShares, createShare, updateShare, revokeShare", async () => {
    mockApiCall.mockResolvedValue([]);
    await listShares(SOURCE_APP_ID);
    expect(mockApiCall).toHaveBeenLastCalledWith(
      `/v1/app-shares?appId=${encodeURIComponent(SOURCE_APP_ID)}`,
    );

    // Tạo chỉ xem -> không gửi writeActions rỗng
    await createShare({
      sourceAppId: SOURCE_APP_ID,
      targetAppId: TARGET_APP_ID,
      allowedActions: ["read"],
      recordIds: [MAT_1],
      targetRoles: ["sales"],
    });
    expect(mockApiCall).toHaveBeenLastCalledWith("/v1/app-shares", {
      method: "POST",
      body: {
        sourceAppId: SOURCE_APP_ID,
        targetAppId: TARGET_APP_ID,
        resourceType: "materials",
        allowedActions: ["read"],
        recordScope: { type: "ids", ids: [MAT_1] },
        targetRoles: ["sales"],
      },
    });

    // Sửa có ghi chú + expectedRevision
    await updateShare(SHARE_ID, {
      allowedActions: ["read", "write"],
      writeActions: ["update_note"],
      recordIds: [MAT_1, MAT_2],
      targetRoles: ["sales"],
      expectedRevision: 1,
    });
    expect(mockApiCall).toHaveBeenLastCalledWith(
      `/v1/app-shares/${encodeURIComponent(SHARE_ID)}`,
      {
        method: "PATCH",
        body: {
          resourceType: "materials",
          allowedActions: ["read", "write"],
          writeActions: ["update_note"],
          recordScope: { type: "ids", ids: [MAT_1, MAT_2] },
          targetRoles: ["sales"],
          expectedRevision: 1,
        },
      },
    );

    // Thu hồi
    await revokeShare(SHARE_ID, 2);
    expect(mockApiCall).toHaveBeenLastCalledWith(
      `/v1/app-shares/${encodeURIComponent(SHARE_ID)}/revoke`,
      {
        method: "POST",
        body: { expectedRevision: 2 },
      },
    );
  });

  it("gọi đúng route + Idempotency-Key cho readSharedMaterial và updateSharedNote", async () => {
    mockApiCall.mockResolvedValue({ id: MAT_1, sku: "THEP", name: "Thép", unit: "Cây", note: "", version: 1 });

    await readSharedMaterial(TARGET_APP_ID, SHARE_ID, MAT_1);
    expect(mockApiCall).toHaveBeenLastCalledWith(
      `/v1/apps/${encodeURIComponent(TARGET_APP_ID)}/shares/${encodeURIComponent(SHARE_ID)}/records/${encodeURIComponent(MAT_1)}`,
    );

    await updateSharedNote(TARGET_APP_ID, SHARE_ID, MAT_1, {
      note: "Ghi chú mới",
      expectedVersion: 1,
      idempotencyKey: "idem-note-001",
    });
    expect(mockApiCall).toHaveBeenLastCalledWith(
      `/v1/apps/${encodeURIComponent(TARGET_APP_ID)}/shares/${encodeURIComponent(SHARE_ID)}/records/${encodeURIComponent(MAT_1)}/actions/update_note`,
      {
        method: "POST",
        headers: { "Idempotency-Key": "idem-note-001" },
        body: { note: "Ghi chú mới", expectedVersion: 1 },
      },
    );
  });

  it("chặn UUID không hợp lệ và trả chưa hỗ trợ cho listIncomingShares ở chế độ API", async () => {
    await expect(listShares("not-a-uuid")).rejects.toThrow(/UUID/i);

    const incoming = await listIncomingShares(TARGET_APP_ID);
    expect(incoming.supported).toBe(false);
    expect(incoming.isMock).toBe(false);
    expect(incoming.shares).toEqual([]);
    expect(incoming.message).toContain("PR #132");
  });

  it("mapAppShareErrorVi ánh xạ đúng 400 / 403 / 404 / 409 / 422 / 500 sang tiếng Việt", () => {
    expect(mapAppShareErrorVi(new ApiError(400, "INVALID_APP_SHARE_INPUT", "bad")).status).toBe(400);
    expect(mapAppShareErrorVi(new ApiError(403, "SHARE_APPROVAL_REQUIRED", "no")).message).toContain(
      "Bạn không có quyền quản lý chia sẻ",
    );
    expect(mapAppShareErrorVi(new ApiError(404, "SHARED_RESOURCE_NOT_FOUND", "gone")).message).toContain(
      "không còn được chia sẻ",
    );
    expect(mapAppShareErrorVi(new ApiError(409, "VERSION_CONFLICT", "old")).message).toContain(
      "Ghi chú đã bị sửa ở nơi khác",
    );
    expect(mapAppShareErrorVi(new ApiError(409, "APP_SHARE_REVISION_CONFLICT", "old")).message).toContain(
      "Cấu hình chia sẻ đã bị sửa ở nơi khác",
    );
    expect(mapAppShareErrorVi(new ApiError(422, "APP_SHARE_RECORD_SCOPE_INVALID", "out")).message).toContain(
      "ngoài phạm vi",
    );
    expect(mapAppShareErrorVi(new ApiError(500, "INTERNAL", "secret sql")).message).not.toContain(
      "secret sql",
    );
  });

  it("createShareAction không chặn theo vai trò doanh nghiệp, luôn gọi API và map 403 đúng", async () => {
    // Tài khoản chỉ có tenant role designer (nhưng có thể có app-role publisher ở backend)
    mockGetTenantContext.mockResolvedValue({
      currentTenant: { id: TENANT_ID, name: "T1", slug: "t1", status: "active" },
      currentMembership: { id: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d", roles: ["designer"] },
      roles: ["designer"],
    });
    mockApiCall
      .mockResolvedValueOnce({ id: SHARE_ID, status: "active", revision: 1 })
      .mockRejectedValueOnce(new ApiError(403, "SHARE_APPROVAL_REQUIRED", "denied"));

    const okRes = await createShareAction({
      sourceAppId: SOURCE_APP_ID,
      targetAppId: TARGET_APP_ID,
      allowedActions: ["read"],
      recordIds: [MAT_1],
      targetRoles: ["sales"],
    });
    expect(okRes.ok).toBe(true);
    expect(mockApiCall).toHaveBeenCalledTimes(1);

    const forbiddenRes = await createShareAction({
      sourceAppId: SOURCE_APP_ID,
      targetAppId: TARGET_APP_ID,
      allowedActions: ["read"],
      recordIds: [MAT_1],
      targetRoles: ["sales"],
    });
    expect(forbiddenRes.ok).toBe(false);
    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.error).toContain("Bạn không có quyền quản lý chia sẻ của ứng dụng này");
  });
});

describe("lib/app-sharing/client (Mock mode lifecycle)", () => {
  const origMode = process.env.APP_CONFIG_API_MODE;
  let mockTenantId = "";

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.APP_CONFIG_API_MODE = "mock";
    mockTenantId = `mock-tenant-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    mockGetTenantContext.mockResolvedValue({
      currentTenant: { id: mockTenantId, name: "Mock", slug: "mock", status: "active" },
      currentMembership: { id: "mock-mem-1", roles: ["tenant_admin"] },
      roles: ["tenant_admin"],
    });
  });

  afterEach(() => {
    if (origMode === undefined) delete process.env.APP_CONFIG_API_MODE;
    else process.env.APP_CONFIG_API_MODE = origMode;
  });

  it("chặn theo app-role trong mock: chưa có publisher ở app nguồn -> 403, tự cấp xong -> tạo/sửa/thu hồi đạt", async () => {
    // Chưa cấp app-role publisher -> 403
    await expect(
      createShare({
        sourceAppId: SOURCE_APP_ID,
        targetAppId: TARGET_APP_ID,
        allowedActions: ["read"],
        recordIds: [MAT_1],
        targetRoles: ["sales"],
      }),
    ).rejects.toThrow(/không có quyền quản lý chia sẻ/i);

    // Tự cấp app-role publisher như ở thẻ Xuất bản F06
    assignMockAppRole(mockTenantId, SOURCE_APP_ID, "mock-mem-1", "publisher");

    const created = await createShare({
      sourceAppId: SOURCE_APP_ID,
      targetAppId: TARGET_APP_ID,
      allowedActions: ["read", "write"],
      writeActions: ["update_note"],
      recordIds: [MAT_1, MAT_2],
      targetRoles: ["sales"],
    });
    expect(created.revision).toBe(1);
    expect(created.status).toBe("active");

    // Sửa revision 1 -> 2
    const updated = await updateShare(created.id, {
      allowedActions: ["read", "write"],
      writeActions: ["update_note"],
      recordIds: [MAT_1],
      targetRoles: ["sales"],
      expectedRevision: 1,
    });
    expect(updated.revision).toBe(2);
    expect(updated.recordScope.ids).toEqual([MAT_1]);

    // Sửa với revision cũ -> 409
    await expect(
      updateShare(created.id, {
        allowedActions: ["read"],
        recordIds: [MAT_1],
        targetRoles: ["sales"],
        expectedRevision: 1,
      }),
    ).rejects.toThrow(/sửa ở nơi khác/i);

    // Đọc & sửa ghi chú ở app đích
    const mat = await readSharedMaterial(TARGET_APP_ID, created.id, MAT_1);
    expect(mat.sku).toBe("THEP-H150");
    const matUpdated = await updateSharedNote(TARGET_APP_ID, created.id, MAT_1, {
      note: "Ghi chú từ CRM",
      expectedVersion: mat.version,
    });
    expect(matUpdated.note).toBe("Ghi chú từ CRM");
    expect(matUpdated.version).toBe(mat.version + 1);

    // Lệch version ghi chú -> 409
    await expect(
      updateSharedNote(TARGET_APP_ID, created.id, MAT_1, {
        note: "Ghi đè cũ",
        expectedVersion: mat.version,
      }),
    ).rejects.toThrow(/Ghi chú đã bị sửa ở nơi khác/i);

    // Thu hồi -> đọc lại phải 404
    const revoked = await revokeShare(created.id, 2);
    expect(revoked.status).toBe("revoked");
    expect(revoked.revision).toBe(3);

    await expect(
      readSharedMaterial(TARGET_APP_ID, created.id, MAT_1),
    ).rejects.toThrow(/không còn được chia sẻ/i);
  });
});
