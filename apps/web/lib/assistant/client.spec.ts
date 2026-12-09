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

import {
  askAiServer,
  proposeAiActionServer,
  suggestWorkflowServer,
} from "./server";
import {
  conversationToChatMessages,
  conversationToHistoryItem,
  formatAiAnswerText,
  formatAssistantTimestamp,
  listAiApps,
  validateQuestionInput,
} from "./client";
import { ApiError } from "../api/server";

const APP_ID = "5e843f69-13b6-4905-a36c-58361a4d8c63";
const TENANT_ID = "11111111-1111-4111-8111-111111111110";

describe("lib/assistant/server (B13b)", () => {
  it("restores an AI action proposal from conversation history", () => {
    const messages = conversationToChatMessages({
      id: "conversation-action",
      appId: APP_ID,
      title: "Tạo nhân viên",
      createdAt: "2026-12-09T00:00:00.000Z",
      updatedAt: "2026-12-09T00:00:00.000Z",
      messages: [
        {
          id: "message-action",
          role: "assistant",
          status: null,
          content: "AI đề xuất employees.create",
          createdAt: "2026-12-09T00:00:00.000Z",
          response: {
            status: "action_proposal",
            proposal: {
              id: "proposal-1",
              status: "executed",
              tool: "employees.create",
              domain: "employees",
              operation: "create",
              targetId: null,
              payload: {},
              batchItems: null,
              beforeSnapshot: null,
              expectedVersion: null,
              proposalChecksum: "checksum",
              idempotencyKey: "idempotency",
              expiresAt: "2026-12-09T00:15:00.000Z",
              preview: { before: null, after: {}, diff: [] },
            },
          },
        },
      ],
    });
    expect(messages[0].actionProposal?.proposal.appId).toBe(APP_ID);
    expect(messages[0].actionProposal?.status).toBe("confirmed");
  });

  it("restores an employee import preview from conversation history", () => {
    const messages = conversationToChatMessages({
      id: "conversation-1", appId: APP_ID, title: "Employee file", createdAt: "2026-12-08T00:00:00.000Z", updatedAt: "2026-12-08T00:00:00.000Z",
      messages: [{ id: "message-1", role: "assistant", status: "answered", content: "Imported preview", createdAt: "2026-12-08T00:00:00.000Z", response: {
        status: "employee_import", importId: "import-1", fileName: "staff.csv", summary: { valid: 2, duplicate: 1, error: 0 },
      } }],
    });
    expect(messages[0].employeeImport?.importId).toBe("import-1");
    expect(messages[0].status).toBe("employee_import");
  });
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTenantContext.mockResolvedValue({
      currentTenant: { id: TENANT_ID, name: "T1", slug: "t1", status: "active" },
      currentMembership: { id: "m1", roles: ["tenant_admin"] },
      roles: ["tenant_admin"],
    });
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

  it("suggestWorkflowServer báo thiếu quyền sửa bản nháp, không yêu cầu quyền runtime ai.ask", async () => {
    mockApiCall.mockRejectedValueOnce(
      new ApiError(403, "APP_PERMISSION_REQUIRED", "denied"),
    );

    const res = await suggestWorkflowServer(APP_ID, 2);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(403);
      expect(res.error).toContain("Bạn chưa có quyền sửa bản nháp ứng dụng này");
    }
  });

  it("proposeAiActionServer báo đúng lỗi chính sách AI thay vì thiếu quyền vai trò", async () => {
    mockApiCall.mockRejectedValueOnce(
      new ApiError(403, "AI_EGRESS_DENIED", "denied"),
    );

    const egress = await proposeAiActionServer(APP_ID, {
      question: "thêm vật tư",
    });
    expect(egress.ok).toBe(false);
    if (!egress.ok) {
      expect(egress.code).toBe("AI_EGRESS_DENIED");
      expect(egress.error).toContain("chính sách dữ liệu AI");
      expect(egress.error).not.toContain("Bạn chưa có quyền");
    }

    mockApiCall.mockRejectedValueOnce(
      new ApiError(403, "AI_WRITE_DISABLED", "denied"),
    );

    const disabled = await proposeAiActionServer(APP_ID, {
      question: "thêm vật tư",
    });
    expect(disabled.ok).toBe(false);
    if (!disabled.ok) {
      expect(disabled.code).toBe("AI_WRITE_DISABLED");
      expect(disabled.error).toContain("đang tắt");
    }

    mockApiCall.mockRejectedValueOnce(
      new ApiError(403, "APP_PERMISSION_REQUIRED", "denied"),
    );

    const permission = await proposeAiActionServer(APP_ID, {
      question: "thêm vật tư",
    });
    expect(permission.ok).toBe(false);
    if (!permission.ok) {
      expect(permission.code).toBe("APP_PERMISSION_REQUIRED");
      expect(permission.error).toBe(
        "Bạn chưa có quyền dùng AI và thực hiện thao tác này trong ứng dụng này.",
      );
    }
  });
});

describe("lib/assistant (client helpers)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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

  it("formatAssistantTimestamp hiển thị ISO theo dạng thân thiện", () => {
    expect(formatAssistantTimestamp("2026-12-05T07:37:01.957Z")).toMatch(
      /^\d{2}:\d{2} · \d{2}\/\d{2}\/\d{4}$/,
    );
    expect(formatAssistantTimestamp("not-a-date")).toBe("not-a-date");
  });

  it("phân nhóm lịch sử theo ngày, gần đây và 1 tuần trước", () => {
    vi.useFakeTimers();
    try {
      const now = new Date(2026, 11, 8, 12);
      vi.setSystemTime(now);

      for (const [daysAgo, expected] of [
        [0, "today"],
        [1, "yesterday"],
        [2, "recent"],
        [6, "recent"],
        [7, "last_week"],
        [13, "last_week"],
        [14, "older"],
      ] as const) {
        const timestamp = new Date(2026, 11, 8 - daysAgo, 10).toISOString();
        expect(conversationToHistoryItem({
          id: `day-${daysAgo}`,
          appId: APP_ID,
          title: `Ngày ${daysAgo}`,
          createdAt: timestamp,
          updatedAt: timestamp,
        }, "Tổng hợp").group).toBe(expected);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("formatAiAnswerText chuẩn hóa role và quyền sang tiếng Việt", () => {
    const formatted = formatAiAnswerText(
      "The application has roles including 'buyer' and 'warehouse'. " +
        "The 'buyer' role has permissions for erp.purchase_requests.requests.approve. " +
        "The provided data includes inventory.",
    );

    expect(formatted).toContain(
      "Ứng dụng có các vai trò gồm 'người mua hàng' và 'thủ kho'",
    );
    expect(formatted).toContain(
      "Vai trò 'người mua hàng' có các quyền phê duyệt yêu cầu mua hàng",
    );
    expect(formatted).toContain("Dữ liệu hiện có gồm inventory");
  });

  it("ẩn mã tính năng nội bộ trong câu trả lời", () => {
    const formatted = formatAiAnswerText(
      "Ứng dụng có crm.customers, crm.opportunities, erp.inventory và erp.materials.",
    );

    expect(formatted).toContain("Quản lý khách hàng & Liên hệ");
    expect(formatted).toContain("Cơ hội bán hàng");
    expect(formatted).toContain("Quản lý kho & Nhập hàng");
    expect(formatted).toContain("Quản lý vật tư");
    expect(formatted).not.toContain("crm.customers");
    expect(formatted).not.toContain("crm.opportunities");
    expect(formatted).not.toContain("erp.inventory");
    expect(formatted).not.toContain("erp.materials");
  });
});
