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
const mockListRuntimeAppsAction = vi.fn();

vi.mock("../api/server", async () => {
  const actual = await vi.importActual<typeof import("../api/server")>("../api/server");
  return {
    ...actual,
    apiCall: (...args: unknown[]) => mockApiCall(...args),
    getTenantContext: (...args: unknown[]) => mockGetTenantContext(...args),
  };
});

vi.mock("../app-config/actions", () => ({
  listRuntimeAppsAction: (...args: unknown[]) => mockListRuntimeAppsAction(...args),
}));

import { askAiServer, suggestWorkflowServer } from "./server";
import { listAiApps, validateQuestionInput } from "./client";
import { ApiError } from "../api/server";

const APP_ID = "5e843f69-13b6-4905-a36c-58361a4d8c63";
const TENANT_ID = "11111111-1111-4111-8111-111111111110";

describe("lib/assistant/server (B13b API mode)", () => {
  const origAppConfigMode = process.env.APP_CONFIG_API_MODE;
  const origAssistMode = process.env.NEXT_PUBLIC_ASSISTANT_API_MODE;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.APP_CONFIG_API_MODE = "api";
    mockGetTenantContext.mockResolvedValue({
      currentTenant: { id: TENANT_ID, name: "T1", slug: "t1", status: "active" },
      currentMembership: { id: "m1", roles: ["tenant_admin"] },
      roles: ["tenant_admin"],
    });
  });

  afterEach(() => {
    if (origAppConfigMode === undefined) delete process.env.APP_CONFIG_API_MODE;
    else process.env.APP_CONFIG_API_MODE = origAppConfigMode;
    if (origAssistMode === undefined) delete process.env.NEXT_PUBLIC_ASSISTANT_API_MODE;
    else process.env.NEXT_PUBLIC_ASSISTANT_API_MODE = origAssistMode;
  });

  it("askAiServer gửi đúng route và body CHỈ chứa { question }, chặn rỗng và > 4000 ký tự", async () => {
    const emptyRes = await askAiServer(APP_ID, "   ");
    expect(emptyRes.ok).toBe(false);
    if (!emptyRes.ok) expect(emptyRes.status).toBe(422);
    expect(mockApiCall).not.toHaveBeenCalled();

    const longRes = await askAiServer(APP_ID, "a".repeat(4001));
    expect(longRes.ok).toBe(false);
    if (!longRes.ok) expect(longRes.status).toBe(422);
    expect(mockApiCall).not.toHaveBeenCalled();

    mockApiCall.mockResolvedValueOnce({
      status: "unavailable",
      reason: "disabled",
      retryable: false,
      citations: [],
    });

    const res = await askAiServer(APP_ID, "  Quy trình duyệt mua là gì?  ");
    expect(mockApiCall).toHaveBeenCalledWith(
      `/v1/apps/${encodeURIComponent(APP_ID)}/ai/ask`,
      {
        method: "POST",
        body: { question: "Quy trình duyệt mua là gì?" },
      },
    );
    const sentBody = mockApiCall.mock.calls[0][1].body as Record<string, unknown>;
    expect(Object.keys(sentBody)).toEqual(["question"]);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.response.status).toBe("unavailable");
    }
  });

  it("askAiServer map đúng lỗi 401, 403, 404, 409 VERSION_UNAVAILABLE, 422 và 5xx/mạng", async () => {
    mockApiCall.mockRejectedValueOnce(new ApiError(401, "AUTHENTICATION_REQUIRED", "unauth"));
    const r401 = await askAiServer(APP_ID, "Hỏi");
    expect(r401.ok).toBe(false);
    if (!r401.ok) expect(r401.status).toBe(401);

    mockApiCall.mockRejectedValueOnce(new ApiError(403, "APP_PERMISSION_REQUIRED", "denied"));
    const r403 = await askAiServer(APP_ID, "Hỏi");
    expect(r403.ok).toBe(false);
    if (!r403.ok) {
      expect(r403.status).toBe(403);
      expect(r403.error).toContain("Bạn chưa được cấp quyền dùng trợ lý ở ứng dụng này");
    }

    mockApiCall.mockRejectedValueOnce(new ApiError(404, "APP_NOT_FOUND", "not found"));
    const r404 = await askAiServer(APP_ID, "Hỏi");
    expect(r404.ok).toBe(false);
    if (!r404.ok) expect(r404.status).toBe(404);

    mockApiCall.mockRejectedValueOnce(new ApiError(409, "VERSION_UNAVAILABLE", "unpublished"));
    const r409 = await askAiServer(APP_ID, "Hỏi");
    expect(r409.ok).toBe(false);
    if (!r409.ok) {
      expect(r409.status).toBe(409);
      expect(r409.code).toBe("VERSION_UNAVAILABLE");
      expect(r409.error).toBe("Ứng dụng chưa có phiên bản xuất bản");
    }

    mockApiCall.mockRejectedValueOnce(new ApiError(500, "INTERNAL", "boom"));
    const r500 = await askAiServer(APP_ID, "Hỏi");
    expect(r500.ok).toBe(true);
    if (r500.ok) {
      expect(r500.response).toEqual({
        status: "unavailable",
        reason: "temporarily_unavailable",
        retryable: true,
        citations: [],
      });
    }
  });

  it("suggestWorkflowServer gọi đúng route ai-suggestions không có body", async () => {
    mockApiCall.mockResolvedValueOnce({
      status: "unavailable",
      reason: "disabled",
      retryable: false,
      citations: [],
    });

    const res = await suggestWorkflowServer(APP_ID, 2);
    expect(mockApiCall).toHaveBeenCalledWith(
      `/v1/apps/${encodeURIComponent(APP_ID)}/drafts/2/ai-suggestions`,
      { method: "POST" },
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.response.status).toBe("unavailable");
    }
  });
});

describe("lib/assistant (Mock mode & client helpers)", () => {
  const origAppConfigMode = process.env.APP_CONFIG_API_MODE;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.APP_CONFIG_API_MODE = "mock";
  });

  afterEach(() => {
    if (origAppConfigMode === undefined) delete process.env.APP_CONFIG_API_MODE;
    else process.env.APP_CONFIG_API_MODE = origAppConfigMode;
  });

  it("listAiApps dùng listRuntimeAppsAction (F08)", async () => {
    mockListRuntimeAppsAction.mockResolvedValueOnce([
      { appId: APP_ID, version: 2, schemaVersion: "2.5", name: "ERP Vật tư" },
    ]);
    const apps = await listAiApps();
    expect(mockListRuntimeAppsAction).toHaveBeenCalledTimes(1);
    expect(apps).toHaveLength(1);
    expect(apps[0].id).toBe(APP_ID);
    expect(apps[0].version).toBe(2);
  });

  it("validateQuestionInput kiểm tra rỗng và giới hạn 4000 ký tự", () => {
    expect(validateQuestionInput("   ")).toBeTruthy();
    expect(validateQuestionInput("a".repeat(4001))).toBeTruthy();
    expect(validateQuestionInput("Câu hỏi hợp lệ")).toBeNull();
  });

  it("mock hỗ trợ đủ 4 trạng thái + 409 theo hợp đồng B13b", async () => {
    const answered = await askAiServer("11111111-1111-4111-8111-111111111111", "Hỏi", {
      mockMode: "answered",
    });
    expect(answered.ok).toBe(true);
    if (answered.ok && answered.response.status === "answered") {
      expect(answered.response.segments.length).toBeGreaterThanOrEqual(1);
      expect(answered.response.citations.length).toBeGreaterThanOrEqual(1);
      expect(answered.response.answer).toBe(
        answered.response.segments.map((s) => s.text).join(""),
      );
    }

    const disabled = await askAiServer(APP_ID, "Hỏi", { mockMode: "disabled" });
    expect(disabled.ok).toBe(true);
    if (disabled.ok) {
      expect(disabled.response).toEqual({
        status: "unavailable",
        reason: "disabled",
        retryable: false,
        citations: [],
      });
    }

    const tempErr = await askAiServer(APP_ID, "Hỏi", {
      mockMode: "temporarily_unavailable",
    });
    expect(tempErr.ok).toBe(true);
    if (tempErr.ok) {
      expect(tempErr.response).toEqual({
        status: "unavailable",
        reason: "temporarily_unavailable",
        retryable: true,
        citations: [],
      });
    }

    const noEv = await askAiServer(APP_ID, "Hỏi", { mockMode: "no_evidence" });
    expect(noEv.ok).toBe(true);
    if (noEv.ok) expect(noEv.response.status).toBe("no_evidence");

    const v409 = await askAiServer(APP_ID, "Hỏi", { mockMode: "version_unavailable" });
    expect(v409.ok).toBe(false);
    if (!v409.ok) expect(v409.status).toBe(409);
  });
});
