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
  return { ...actual, apiCall: (...args: unknown[]) => mockApiCall(...args) };
});

import { ApiError } from "../api/server";
import {
  listAiReaderRoles,
  mapAiSourceErrorVi,
  revokeAiSource,
  selectPublishedConfigSource,
} from "./client";

const APP_ID = "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d";
const ROLE_ID = "a1000000-0000-4000-8000-000000000001";
const SOURCE_ID = "b2000000-0000-4000-8000-000000000001";

describe("lib/ai-sources/client", () => {
  beforeEach(() => vi.clearAllMocks());

  it("đọc vai trò kèm id, bỏ dòng thiếu id hợp lệ", async () => {
    mockApiCall.mockResolvedValueOnce({
      roles: [
        { id: ROLE_ID, code: "buyer", name: "Người mua", isSystem: false },
        { code: "old", name: "Không có id" },
      ],
    });
    await expect(listAiReaderRoles(APP_ID)).resolves.toEqual([
      { id: ROLE_ID, code: "buyer", name: "Người mua", isSystem: false },
    ]);
    expect(mockApiCall).toHaveBeenCalledWith(`/v1/apps/${APP_ID}/roles`);
  });

  it("gửi published_config kèm readerRoleIds và Idempotency-Key", async () => {
    mockApiCall.mockResolvedValueOnce({
      sourceId: SOURCE_ID,
      jobId: "j",
      applicationVersionId: "v",
    });
    await selectPublishedConfigSource(
      APP_ID,
      [ROLE_ID, ROLE_ID],
      "key-12345678",
    );
    expect(mockApiCall).toHaveBeenCalledWith(`/v1/apps/${APP_ID}/ai/sources`, {
      method: "POST",
      headers: { "Idempotency-Key": "key-12345678" },
      body: { kind: "published_config", readerRoleIds: [ROLE_ID] },
    });
  });

  it("chặn khi không chọn vai trò hoặc id sai", async () => {
    await expect(
      selectPublishedConfigSource(APP_ID, []),
    ).rejects.toBeInstanceOf(ApiError);
    await expect(
      selectPublishedConfigSource("../x", [ROLE_ID]),
    ).rejects.toBeInstanceOf(ApiError);
    await expect(revokeAiSource(APP_ID, "abc")).rejects.toBeInstanceOf(
      ApiError,
    );
    expect(mockApiCall).not.toHaveBeenCalled();
  });

  it("thu hồi nguồn qua route revoke", async () => {
    mockApiCall.mockResolvedValueOnce({
      sourceId: SOURCE_ID,
      status: "revoked",
    });
    await revokeAiSource(APP_ID, SOURCE_ID, "key-12345678");
    expect(mockApiCall).toHaveBeenCalledWith(
      `/v1/apps/${APP_ID}/ai/sources/${SOURCE_ID}/revoke`,
      {
        method: "POST",
        headers: { "Idempotency-Key": "key-12345678" },
      },
    );
  });

  it("ánh xạ lỗi thiếu quyền sang hướng dẫn bật quyền", () => {
    expect(
      mapAiSourceErrorVi(new ApiError(403, "APP_PERMISSION_REQUIRED", "x"), "f")
        .message,
    ).toContain("Quản lý nguồn AI");
    expect(
      mapAiSourceErrorVi(new ApiError(503, "UNAVAILABLE", "x"), "f").message,
    ).toContain("tạm thời");
  });
});
