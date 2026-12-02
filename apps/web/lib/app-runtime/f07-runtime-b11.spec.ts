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

import { getRuntime, getRuntimeDetailed } from "../app-config/client";
import { ApiError } from "../api/server";
import { clearAppScopedState } from "./app-switch";

const CRM_UUID = "5e843f69-13b6-4905-a36c-58361a4d8c63";
const TENANT_ID = "11111111-2222-4333-8444-555555555555";

describe("F07 getRuntime gọi B11 thật ở chế độ API (không trả fixture CRM)", () => {
  const origMode = process.env.APP_CONFIG_API_MODE;
  const origCrmId = process.env.RUNTIME_CRM_APP_ID;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.APP_CONFIG_API_MODE = "api";
    process.env.RUNTIME_CRM_APP_ID = CRM_UUID;
    mockGetTenantContext.mockResolvedValue({
      currentTenant: { id: TENANT_ID, name: "T1", slug: "t1", status: "active" },
      currentMembership: { id: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d", roles: ["tenant_admin"] },
      roles: ["tenant_admin"],
    });
  });

  afterEach(() => {
    if (origMode === undefined) delete process.env.APP_CONFIG_API_MODE;
    else process.env.APP_CONFIG_API_MODE = origMode;
    if (origCrmId === undefined) delete process.env.RUNTIME_CRM_APP_ID;
    else process.env.RUNTIME_CRM_APP_ID = origCrmId;
  });

  it("gọi GET /v1/apps/:appId/runtime cho app CRM và slug mẫu crm-a, không dùng fixture", async () => {
    const b11Payload = {
      appId: CRM_UUID,
      version: 1,
      schemaVersion: "2.5",
      name: "CRM B11 Thật",
      features: [{ id: "crm.customers", version: 1 }],
      pages: [],
    };
    mockApiCall.mockResolvedValueOnce(b11Payload);

    const res = await getRuntime("crm-a");
    expect(mockApiCall).toHaveBeenCalledWith(
      `/v1/apps/${encodeURIComponent(CRM_UUID)}/runtime`,
    );
    expect(res?.name).toBe("CRM B11 Thật");
  });

  it("ánh xạ 403 -> forbidden, 409 -> unpublished, 404 -> not_found", async () => {
    mockApiCall
      .mockRejectedValueOnce(new ApiError(403, "FORBIDDEN", "denied"))
      .mockRejectedValueOnce(new ApiError(409, "NOT_PUBLISHED", "draft"))
      .mockRejectedValueOnce(new ApiError(404, "NOT_FOUND", "missing"));

    const r403 = await getRuntimeDetailed(CRM_UUID);
    expect(r403.ok).toBe(false);
    if (!r403.ok) expect(r403.reason).toBe("forbidden");

    const r409 = await getRuntimeDetailed(CRM_UUID);
    expect(r409.ok).toBe(false);
    if (!r409.ok) expect(r409.reason).toBe("unpublished");

    const r404 = await getRuntimeDetailed(CRM_UUID);
    expect(r404.ok).toBe(false);
    if (!r404.ok) expect(r404.reason).toBe("not_found");
  });
});

describe("F07 clearAppScopedState xóa trạng thái của app cũ khi đổi app", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  it("xóa kho dữ liệu mẫu phiên, hội thoại trợ lý và bộ lọc của app cũ, giữ nguyên app khác", () => {
    window.sessionStorage.setItem("digix_mock_runtime:t1:app-old", '{"items":[]}');
    window.sessionStorage.setItem("digix_mock_runtime:t1:app-other", '{"items":[1]}');
    window.sessionStorage.setItem("digix_assistant:app-old:messages", '["hi"]');
    window.sessionStorage.setItem("filter_status", "draft");
    window.sessionStorage.setItem("unrelated_key", "keep");

    const eventListener = vi.fn();
    window.addEventListener("digix:assistant-session-cleared", eventListener);

    clearAppScopedState("app-old");

    expect(window.sessionStorage.getItem("digix_mock_runtime:t1:app-old")).toBeNull();
    expect(window.sessionStorage.getItem("digix_mock_runtime:t1:app-other")).toBe('{"items":[1]}');
    expect(window.sessionStorage.getItem("digix_assistant:app-old:messages")).toBeNull();
    expect(window.sessionStorage.getItem("filter_status")).toBeNull();
    expect(window.sessionStorage.getItem("unrelated_key")).toBe("keep");
    expect(eventListener).toHaveBeenCalledTimes(1);

    window.removeEventListener("digix:assistant-session-cleared", eventListener);
  });
});
