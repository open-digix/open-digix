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
import { ApiDataSource } from "./api-data-source";
import { MockDataSource } from "./data-source";
import * as actions from "./actions";

vi.mock("./actions", () => ({
  runtimeListAction: vi.fn(),
  runtimeGetAction: vi.fn(),
  runtimeSubmitAction: vi.fn(),
  runtimeRunAction: vi.fn(),
}));

describe("ApiDataSource (Contract B08)", () => {
  const appId = "11111111-1111-4111-8111-111111111111";
  let dataSource: ApiDataSource;

  beforeEach(() => {
    vi.clearAllMocks();
    dataSource = new ApiDataSource(appId);
  });

  describe("List operation with pagination", () => {
    it("calls runtimeListAction and returns items with nextCursor", async () => {
      const mockItems = [
        { id: "cust-1", customer_code: "KH001", name: "Công ty A" },
        { id: "cust-2", customer_code: "KH002", name: "Công ty B" },
      ];
      vi.mocked(actions.runtimeListAction).mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: {
          items: mockItems,
          nextCursor: "cursor-token-next",
        },
      });

      const res = await dataSource.list("customers", {
        limit: 10,
        cursor: "cursor-prev",
      });

      expect(actions.runtimeListAction).toHaveBeenCalledWith({
        appId,
        featureId: undefined,
        resource: "customers",
        query: {
          limit: 10,
          cursor: "cursor-prev",
          parentId: undefined,
        },
      });
      expect(res.items).toEqual(mockItems);
      expect(res.nextCursor).toBe("cursor-token-next");
    });

    it("throws error when runtimeListAction fails", async () => {
      vi.mocked(actions.runtimeListAction).mockResolvedValueOnce({
        ok: false,
        status: 500,
        code: "UNAVAILABLE",
        message: "Không thể kết nối máy chủ",
      });

      await expect(dataSource.list("customers")).rejects.toThrow(
        "Không thể kết nối máy chủ"
      );
    });
  });

  describe("Create operation with Idempotency-Key", () => {
    it("submits customer creation with idempotency key and returns success", async () => {
      const createdCustomer = {
        id: "cust-new-id",
        customer_code: "KH-999",
        name: "Doanh nghiệp mới",
      };

      vi.mocked(actions.runtimeSubmitAction).mockResolvedValueOnce({
        ok: true,
        status: 201,
        message: "Đã tạo bản ghi thành công.",
        data: createdCustomer,
      });

      const res = await dataSource.submit(
        "customers",
        "create",
        { code: "KH-999", name: "Doanh nghiệp mới" },
        { idempotencyKey: "fixed-key-uuid-1" }
      );

      expect(actions.runtimeSubmitAction).toHaveBeenCalledWith(
        expect.objectContaining({
          appId,
          resource: "customers",
          action: "create",
          idempotencyKey: "fixed-key-uuid-1",
          data: { code: "KH-999", name: "Doanh nghiệp mới" },
        })
      );
      expect(res.success).toBe(true);
      expect(res.id).toBe("cust-new-id");
      expect(res.data).toEqual(createdCustomer);
    });
  });

  describe("Advance action (200, 409, 403, 404, 422)", () => {
    it("handles 200 OK on advance", async () => {
      const updatedOpp = {
        id: "opp-1",
        stage: "qualified",
        lock_version: 2,
      };

      vi.mocked(actions.runtimeRunAction).mockResolvedValueOnce({
        ok: true,
        status: 200,
        message: "Đã thực hiện hành động thành công.",
        data: updatedOpp,
      });

      const res = await dataSource.runAction("opportunities", "advance", {
        id: "opp-1",
        expectedStage: "new",
        expectedVersion: 1,
      });

      expect(res.success).toBe(true);
      expect(res.data).toEqual(updatedOpp);
    });

    it("handles 409 VERSION_CONFLICT on advance", async () => {
      vi.mocked(actions.runtimeRunAction).mockResolvedValueOnce({
        ok: false,
        status: 409,
        code: "VERSION_CONFLICT",
        message:
          "Dữ liệu đã thay đổi trên hệ thống (xung đột phiên bản). Vui lòng tải lại dữ liệu mới nhất.",
      });

      const res = await dataSource.runAction("opportunities", "advance", {
        id: "opp-1",
        expectedStage: "new",
        expectedVersion: 1,
      });

      expect(res.success).toBe(false);
      expect(res.status).toBe(409);
      expect(res.code).toBe("VERSION_CONFLICT");
      expect(res.message).toContain("Dữ liệu đã thay đổi");
    });

    it("handles 403 FORBIDDEN", async () => {
      vi.mocked(actions.runtimeRunAction).mockResolvedValueOnce({
        ok: false,
        status: 403,
        code: "FORBIDDEN",
        message: "Bạn không có quyền thực hiện thao tác này.",
      });

      const res = await dataSource.runAction("opportunities", "advance", {
        id: "opp-1",
      });

      expect(res.success).toBe(false);
      expect(res.status).toBe(403);
      expect(res.message).toBe("Bạn không có quyền thực hiện thao tác này.");
    });

    it("handles 404 NOT_FOUND on get", async () => {
      vi.mocked(actions.runtimeGetAction).mockResolvedValueOnce({
        ok: false,
        status: 404,
        code: "CRM_NOT_FOUND",
        message: "Không tìm thấy bản ghi hoặc bản ghi đã bị xóa.",
      });

      const res = await dataSource.get("customers", "non-existent-id");
      expect(res).toBeNull();
    });

    it("handles 422 UNPROCESSABLE_ENTITY on submit", async () => {
      vi.mocked(actions.runtimeSubmitAction).mockResolvedValueOnce({
        ok: false,
        status: 422,
        code: "INVALID_CRM_INPUT",
        message: "Dữ liệu không hợp lệ.",
        issues: [{ path: "email", message: "Email không đúng định dạng." }],
      });

      const res = await dataSource.submit("contacts", "create", {
        name: "Test",
        email: "bad-email",
      });

      expect(res.success).toBe(false);
      expect(res.status).toBe(422);
      expect(res.code).toBe("INVALID_CRM_INPUT");
      expect(res.issues).toHaveLength(1);
    });
  });

  describe("MockDataSource backward compatibility", () => {
    it("continues to provide mock data with isMock = true", async () => {
      const mock = new MockDataSource();
      expect(mock.isMock).toBe(true);

      const listRes = await mock.list("customers", { limit: 2 });
      expect(listRes.items.length).toBe(2);
      expect(listRes.items[0]).toHaveProperty("name");

      const submitRes = await mock.submit("customers", "create", {
        name: "Test Mock Customer",
      });
      expect(submitRes.success).toBe(true);
      expect(submitRes.id).toBeDefined();

      const actionRes = await mock.runAction("opportunities", "advance", {
        id: "OPP-001",
      });
      expect(actionRes.success).toBe(true);
    });
  });

  describe("ERP Contract (B07) flows via ApiDataSource", () => {
    it("passes status and materialId in query for list", async () => {
      vi.mocked(actions.runtimeListAction).mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: {
          items: [{ id: "req-1", status: "submitted" }],
          nextCursor: null,
        },
      });

      const res = await dataSource.list("requests", {
        limit: 10,
        status: "submitted",
      });

      expect(actions.runtimeListAction).toHaveBeenCalledWith({
        appId,
        resource: "requests",
        query: {
          limit: 10,
          cursor: undefined,
          parentId: undefined,
          featureId: undefined,
          status: "submitted",
          materialId: undefined,
        },
      });
      expect(res.items).toHaveLength(1);
    });

    it("passes reason in runAction for request reject", async () => {
      vi.mocked(actions.runtimeRunAction).mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: { id: "req-1", status: "rejected" },
      });

      const res = await dataSource.runAction(
        "requests",
        "reject",
        { id: "req-1", expectedVersion: 2 },
        { reason: "Vượt ngân sách quý 4" }
      );

      expect(actions.runtimeRunAction).toHaveBeenCalledWith(
        expect.objectContaining({
          appId,
          resource: "requests",
          action: "reject",
          id: "req-1",
          expectedVersion: 2,
          reason: "Vượt ngân sách quý 4",
        })
      );
      expect(res.success).toBe(true);
    });

    it("submits inventory receipt creation (receive)", async () => {
      vi.mocked(actions.runtimeSubmitAction).mockResolvedValueOnce({
        ok: true,
        status: 201,
        data: { id: "receipt-1", purchaseRequestId: "req-1" },
      });

      const res = await dataSource.submit("receipts", "create", {
        requestId: "req-1",
        expectedVersion: 2,
      });

      expect(actions.runtimeSubmitAction).toHaveBeenCalledWith(
        expect.objectContaining({
          appId,
          resource: "receipts",
          action: "create",
          data: { requestId: "req-1", expectedVersion: 2 },
        })
      );
      expect(res.success).toBe(true);
      expect(res.data).toEqual({ id: "receipt-1", purchaseRequestId: "req-1" });
    });
  });
});
