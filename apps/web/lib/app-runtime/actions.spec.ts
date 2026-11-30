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
import {
  runtimeListAction,
  runtimeGetAction,
  runtimeSubmitAction,
  runtimeRunAction,
} from "./actions";
import * as serverApi from "../api/server";

vi.mock("../api/server", async () => {
  const actual = await vi.importActual<typeof serverApi>("../api/server");
  return {
    ...actual,
    apiCall: vi.fn(),
  };
});

describe("Runtime Server Actions - Security and Parameter Validation", () => {
  const validAppId = "11111111-1111-4111-8111-111111111111";
  const validId = "22222222-2222-4222-8222-222222222222";
  const validParentId = "33333333-3333-4333-8333-333333333333";

  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  describe("UUID Validation & Path Traversal Defense", () => {
    const invalidIds = ["../x", "a/b", "x?y=1", "", "   ", "not-a-uuid", "12345", "../../etc/passwd"];

    it.each(invalidIds)(
      "runtimeGetAction rejects invalid id '%s' with 422 before calling apiCall",
      async (badId) => {
        const res = await runtimeGetAction({
          appId: validAppId,
          resource: "customers",
          id: badId,
        });

        expect(res.ok).toBe(false);
        expect(res.status).toBe(422);
        expect(res.code).toBe("VALIDATION_FAILED");
        expect(res.message).toContain("Mã bản ghi (id) không hợp lệ");
        expect(serverApi.apiCall).not.toHaveBeenCalled();
      }
    );

    it.each(invalidIds)(
      "runtimeRunAction rejects invalid id '%s' with 422 before calling apiCall",
      async (badId) => {
        const res = await runtimeRunAction({
          appId: validAppId,
          resource: "opportunities",
          action: "advance",
          id: badId,
        });

        expect(res.ok).toBe(false);
        expect(res.status).toBe(422);
        expect(res.code).toBe("VALIDATION_FAILED");
        expect(res.message).toContain("Mã bản ghi (id) không hợp lệ");
        expect(serverApi.apiCall).not.toHaveBeenCalled();
      }
    );

    it.each(invalidIds)(
      "runtimeListAction rejects invalid appId '%s' with 422",
      async (badAppId) => {
        const res = await runtimeListAction({
          appId: badAppId,
          resource: "customers",
        });

        expect(res.ok).toBe(false);
        expect(res.status).toBe(422);
        expect(res.code).toBe("VALIDATION_FAILED");
        expect(res.message).toContain("Mã ứng dụng (appId) không hợp lệ");
        expect(serverApi.apiCall).not.toHaveBeenCalled();
      }
    );

    it.each(invalidIds)(
      "runtimeListAction rejects invalid parentId '%s' with 422",
      async (badParentId) => {
        const res = await runtimeListAction({
          appId: validAppId,
          resource: "contacts",
          query: { parentId: badParentId },
        });

        expect(res.ok).toBe(false);
        expect(res.status).toBe(422);
        expect(res.code).toBe("VALIDATION_FAILED");
        expect(res.message).toContain("Mã bản ghi cha (parentId) không hợp lệ");
        expect(serverApi.apiCall).not.toHaveBeenCalled();
      }
    );

    it.each(invalidIds)(
      "runtimeSubmitAction rejects invalid parentId '%s' with 422",
      async (badParentId) => {
        const res = await runtimeSubmitAction({
          appId: validAppId,
          resource: "contacts",
          action: "create",
          parentId: badParentId,
          data: { name: "Test" },
        });

        expect(res.ok).toBe(false);
        expect(res.status).toBe(422);
        expect(res.code).toBe("VALIDATION_FAILED");
        expect(res.message).toContain("Mã bản ghi cha (parentId) không hợp lệ");
        expect(serverApi.apiCall).not.toHaveBeenCalled();
      }
    );

    it("rejects cursor exceeding 512 characters with 422", async () => {
      const longCursor = "c".repeat(513);
      const res = await runtimeListAction({
        appId: validAppId,
        resource: "customers",
        query: { cursor: longCursor },
      });

      expect(res.ok).toBe(false);
      expect(res.status).toBe(422);
      expect(res.code).toBe("VALIDATION_FAILED");
      expect(res.message).toContain("cursor");
      expect(serverApi.apiCall).not.toHaveBeenCalled();
    });

    it("succeeds with valid UUIDs and calls apiCall", async () => {
      vi.mocked(serverApi.apiCall).mockResolvedValueOnce({
        id: validId,
        name: "Test Customer",
      });

      const res = await runtimeGetAction({
        appId: validAppId,
        resource: "customers",
        id: validId,
      });

      expect(res.ok).toBe(true);
      expect(res.status).toBe(200);
      expect(serverApi.apiCall).toHaveBeenCalledWith(
        `/v1/apps/${validAppId}/customers/${validId}`,
        expect.objectContaining({ method: "GET" })
      );

      vi.mocked(serverApi.apiCall).mockResolvedValueOnce({
        items: [{ id: "contact-1", name: "Contact A" }],
        nextCursor: null,
      });

      const resList = await runtimeListAction({
        appId: validAppId,
        resource: "contacts",
        query: { parentId: validParentId },
      });

      expect(resList.ok).toBe(true);
      expect(resList.status).toBe(200);
    });
  });

  describe("Error Masking & Internal Information Protection", () => {
    it("masks non-ApiError internal exceptions and logs to console.error", async () => {
      vi.mocked(serverApi.apiCall).mockRejectedValueOnce(
        new Error("Sensitive internal database connection error: postgres://user:pwd@db:5432")
      );

      const res = await runtimeGetAction({
        appId: validAppId,
        resource: "customers",
        id: validId,
      });

      expect(res.ok).toBe(false);
      expect(res.status).toBe(500);
      expect(res.code).toBe("UNEXPECTED_ERROR");
      // Phải trả về câu chung, không chứa chi tiết database hay internal traces
      expect(res.message).toBe("Đã có lỗi không xác định, vui lòng thử lại.");
      expect(res.message).not.toContain("database");
      expect(res.message).not.toContain("postgres");
      expect(consoleErrorSpy).toHaveBeenCalled();
    });

    it("does not leak internal feature or resource names on unmapped endpoint", async () => {
      const res = await runtimeListAction({
        appId: validAppId,
        resource: "secret_internal_service",
      });

      expect(res.ok).toBe(false);
      expect(res.status).toBe(500);
      expect(res.code).toBe("UNEXPECTED_ERROR");
      expect(res.message).toBe("Đã có lỗi không xác định, vui lòng thử lại.");
      expect(res.message).not.toContain("secret_internal_service");
      expect(consoleErrorSpy).toHaveBeenCalled();
    });
  });

  describe("ERP Actions Validation & Error Handling (B07)", () => {
    it("validates that reject action requires non-empty reason", async () => {
      const res = await runtimeRunAction({
        appId: validAppId,
        resource: "requests",
        action: "reject",
        id: validId,
        reason: "   ",
      });

      expect(res.ok).toBe(false);
      expect(res.status).toBe(422);
      expect(res.code).toBe("VALIDATION_FAILED");
      expect(res.message).toBe("Vui lòng nhập lý do từ chối yêu cầu.");
      expect(serverApi.apiCall).not.toHaveBeenCalled();
    });

    it("rejects invalid materialId UUID in stock query", async () => {
      const res = await runtimeListAction({
        appId: validAppId,
        resource: "stock",
        query: { materialId: "../etc/passwd" },
      });

      expect(res.ok).toBe(false);
      expect(res.status).toBe(422);
      expect(res.code).toBe("VALIDATION_FAILED");
      expect(serverApi.apiCall).not.toHaveBeenCalled();
    });

    it("translates B07 business errors into Vietnamese", async () => {
      const err = new serverApi.ApiError(
        403,
        "PURCHASE_REQUEST_SELF_APPROVAL",
        "Self approval forbidden"
      );
      vi.mocked(serverApi.apiCall).mockRejectedValueOnce(err);

      const res = await runtimeRunAction({
        appId: validAppId,
        resource: "requests",
        action: "approve",
        id: validId,
        expectedVersion: 1,
      });

      expect(res.ok).toBe(false);
      expect(res.status).toBe(403);
      expect(res.code).toBe("PURCHASE_REQUEST_SELF_APPROVAL");
      expect(res.message).toBe("Người tạo không thể tự duyệt hoặc từ chối yêu cầu của chính mình.");
    });
  });
});
