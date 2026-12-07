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

import "server-only";
import { apiCall, ApiError, getTenantContext } from "../api/server";
import type {
  AskActionResult,
  AskAiResponse,
  AiConversationDetail,
  AiConversationSummary,
  AiPolicyActionResult,
  AiTenantPolicy,
  AiTenantPolicyInput,
  ConversationActionResult,
  SuggestActionResult,
  SuggestWorkflowInput,
  SuggestWorkflowResponse,
} from "./types";
import {
  ASSISTANT_MAX_QUESTION_LENGTH,
  ASSISTANT_UUID_REGEX,
} from "./types";

/**
 * AI write proposal view (subset of the API response). The confirm step
 * is a button press carrying proposalId + proposalChecksum — never chat
 * text (Decision 4).
 */
export interface AiActionProposalView {
  id: string;
  tool: string;
  domain: string;
  operation: string;
  targetId: string | null;
  payload: Record<string, unknown>;
  batchItems: unknown[] | null;
  beforeSnapshot: Record<string, unknown> | null;
  expectedVersion: number | null;
  proposalChecksum: string;
  idempotencyKey: string;
  status: string;
  expiresAt: string;
  preview: {
    before: Record<string, unknown> | null;
    after: Record<string, unknown>;
    diff: readonly { field: string; before: unknown; after: unknown }[];
  };
}

export interface CustomerActionPreview {
  kind: "crm.customer.create";
  input: { customerCode: string; name: string };
  expiresAt: string;
  /** proposalId + proposalChecksum for the API confirm step. */
  proposalId: string;
  proposalChecksum: string;
  idempotencyKey: string;
  /**
   * Kept for the existing AssistantView confirm button: it carries
   * `${proposalId}.${proposalChecksum}` to the server action, which
   * splits it and calls the API with proposalId + proposalChecksum.
   * The token itself is never sent to the API.
   */
  token: string;
}

export type CustomerActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

async function aiActionCall<T>(
  appId: string,
  path: string,
  method: "GET" | "POST",
  body?: Record<string, unknown>,
): Promise<CustomerActionResult<T>> {
  if (!isValidUuid(appId)) return { ok: false, error: "Ứng dụng không hợp lệ." };
  if (!(await getTenantContext())?.currentTenant?.id)
    return { ok: false, error: "Vui lòng đăng nhập lại." };
  try {
    const data = await apiCall<T>(
      `/v1/apps/${encodeURIComponent(appId)}/ai/actions${path}`,
      { method, ...(body ? { body } : {}) },
    );
    return { ok: true, data };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof ApiError && error.status === 403
        ? "Bạn chưa có quyền dùng AI và thực hiện thao tác này trong ứng dụng này."
        : "Không thể thực hiện thao tác. Kiểm tra dữ liệu hoặc thử lại.",
    };
  }
}

/** Propose an AI write action from a question (model plan) or a plan. */
export function proposeAiActionServer(
  appId: string,
  body: { question?: string; plan?: unknown; batch?: unknown },
) {
  return aiActionCall<AiActionProposalView>(appId, "", "POST", body);
}

export function listAiActionsServer(appId: string) {
  return aiActionCall<AiActionProposalView[]>(appId, "", "GET");
}

export function getAiActionServer(appId: string, proposalId: string) {
  return aiActionCall<AiActionProposalView>(
    appId,
    `/${encodeURIComponent(proposalId)}`,
    "GET",
  );
}

export function confirmAiActionServer(
  appId: string,
  proposalId: string,
  proposalChecksum: string,
  idempotencyKey?: string,
) {
  return aiActionCall<AiActionProposalView>(
    appId,
    `/${encodeURIComponent(proposalId)}/confirm`,
    "POST",
    {
      proposalChecksum,
      ...(idempotencyKey ? { idempotencyKey } : {}),
    },
  );
}

export function cancelAiActionServer(appId: string, proposalId: string) {
  return aiActionCall<AiActionProposalView>(
    appId,
    `/${encodeURIComponent(proposalId)}/cancel`,
    "POST",
    {},
  );
}

export function approveAiActionServer(appId: string, proposalId: string) {
  return aiActionCall<AiActionProposalView>(
    appId,
    `/${encodeURIComponent(proposalId)}/approve`,
    "POST",
    {},
  );
}

export function rejectAiActionServer(
  appId: string,
  proposalId: string,
  reason: string,
) {
  return aiActionCall<AiActionProposalView>(
    appId,
    `/${encodeURIComponent(proposalId)}/reject`,
    "POST",
    { reason },
  );
}

export function restoreAiActionServer(appId: string, proposalId: string) {
  return aiActionCall<AiActionProposalView>(
    appId,
    `/${encodeURIComponent(proposalId)}/restore`,
    "POST",
    {},
  );
}

export async function previewCustomerActionServer(
  appId: string,
  instruction: string,
): Promise<CustomerActionResult<CustomerActionPreview>> {
  const result = await proposeAiActionServer(appId, { question: instruction });
  if (!result.ok) return { ok: false, error: result.error };
  const view = result.data;
  if (view.tool !== "customers.create") {
    return {
      ok: false,
      error: "Yêu cầu này không phải là tạo khách hàng.",
    };
  }
  const input = view.payload as { customerCode: string; name: string };
  return {
    ok: true,
    data: {
      kind: "crm.customer.create",
      input,
      expiresAt: view.expiresAt,
      proposalId: view.id,
      proposalChecksum: view.proposalChecksum,
      idempotencyKey: view.idempotencyKey,
      token: `${view.id}.${view.proposalChecksum}`,
    },
  };
}

export function confirmCustomerActionServer(appId: string, token: string) {
  const [proposalId, proposalChecksum] = (token || "").split(".");
  if (!proposalId || !proposalChecksum) {
    return Promise.resolve({
      ok: false as const,
      error: "Đề xuất không hợp lệ. Vui lòng xem trước lại.",
    });
  }
  return confirmAiActionServer(appId, proposalId, proposalChecksum);
}

function isValidUuid(value: string): boolean {
  return ASSISTANT_UUID_REGEX.test((value || "").trim());
}

function makeTemporarilyUnavailable(): AskAiResponse & SuggestWorkflowResponse {
  return {
    status: "unavailable",
    reason: "temporarily_unavailable",
    retryable: true,
    citations: [],
  };
}

/**
 * POST /v1/apps/{appId}/ai/ask
 * Body CHỈ gồm `{ question }` (controller từ chối key thừa).
 */
export async function askAiServer(
  appId: string,
  question: string,
  conversationId?: string,
): Promise<AskActionResult> {
  const trimmed = (question ?? "").trim();
  if (trimmed.length === 0) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_INPUT",
      error: "Vui lòng nhập câu hỏi.",
    };
  }
  if (trimmed.length > ASSISTANT_MAX_QUESTION_LENGTH) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_INPUT",
      error: `Câu hỏi tối đa ${ASSISTANT_MAX_QUESTION_LENGTH} ký tự.`,
    };
  }

  const ctx = await getTenantContext();
  if (!ctx?.currentTenant?.id) {
    return {
      ok: false,
      status: 401,
      code: "AUTHENTICATION_REQUIRED",
      error: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
    };
  }

  const normalizedAppId = (appId || "").trim();
  if (!isValidUuid(normalizedAppId)) {
    return {
      ok: false,
      status: 404,
      code: "APP_NOT_FOUND",
      error: "Không tìm thấy ứng dụng này.",
    };
  }

  try {
    const response = await apiCall<AskAiResponse>(
      `/v1/apps/${encodeURIComponent(normalizedAppId)}/ai/ask`,
      {
        method: "POST",
        body: {
          question: trimmed,
          ...(conversationId ? { conversationId } : {}),
        },
      },
    );
    return { ok: true, response };
  } catch (err: unknown) {
    if (err instanceof ApiError) {
      if (err.status === 401) {
        return {
          ok: false,
          status: 401,
          code: err.code || "AUTHENTICATION_REQUIRED",
          error: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
        };
      }
      if (err.status === 403) {
        return {
          ok: false,
          status: 403,
          code: err.code || "APP_PERMISSION_REQUIRED",
          error:
            err.code === "AI_EGRESS_DENIED"
              ? "Doanh nghiệp chưa cho phép gửi loại dữ liệu này tới nhà cung cấp AI. Hãy liên hệ quản trị viên để kiểm tra chính sách dữ liệu AI."
              : "Bạn chưa được cấp quyền dùng trợ lý ở ứng dụng này. Quản trị cần bật \"Dùng trợ lý AI\" cho vai trò của bạn (Thiết kế ứng dụng → Vai trò), xuất bản lại và gán vai trò cho bạn.",
        };
      }
      if (err.status === 404) {
        return {
          ok: false,
          status: 404,
          code: err.code || "APP_NOT_FOUND",
          error: "Không tìm thấy ứng dụng này.",
        };
      }
      if (err.status === 409 || err.code === "VERSION_UNAVAILABLE") {
        return {
          ok: false,
          status: 409,
          code: "VERSION_UNAVAILABLE",
          error: "Ứng dụng chưa có phiên bản xuất bản",
        };
      }
      if (err.status === 422 || err.code === "INVALID_INPUT") {
        return {
          ok: false,
          status: 422,
          code: "INVALID_INPUT",
          error: "Câu hỏi không hợp lệ (cần từ 1 đến 4000 ký tự).",
        };
      }
    }

    // Lỗi mạng / 5xx -> coi như temporarily_unavailable
    return {
      ok: true,
      response: makeTemporarilyUnavailable(),
    };
  }
}

function conversationError(err: unknown): { status?: number; code: string; error: string } {
  if (err instanceof ApiError) {
    return {
      status: err.status,
      code: err.code || "AI_CONVERSATION_ERROR",
      error:
        err.status === 403
          ? "Bạn không có quyền xem cuộc trò chuyện này."
          : err.status === 404
            ? "Không tìm thấy cuộc trò chuyện này."
            : "Không thể tải lịch sử trò chuyện.",
    };
  }
  return {
    code: "AI_CONVERSATION_UNAVAILABLE",
    error: "Không thể tải lịch sử trò chuyện.",
  };
}

export async function createAiConversationServer(
  appId: string,
  title?: string,
): Promise<ConversationActionResult<AiConversationSummary>> {
  const normalizedAppId = (appId || "").trim();
  if (!isValidUuid(normalizedAppId)) {
    return { ok: false, status: 404, code: "APP_NOT_FOUND", error: "Không tìm thấy ứng dụng này." };
  }
  try {
    const data = await apiCall<AiConversationSummary>(
      `/v1/apps/${encodeURIComponent(normalizedAppId)}/ai/conversations`,
      { method: "POST", body: title ? { title } : {} },
    );
    return { ok: true, data };
  } catch (err: unknown) {
    return { ok: false, ...conversationError(err) };
  }
}

export async function listAiConversationsServer(
  appId: string,
): Promise<ConversationActionResult<AiConversationSummary[]>> {
  const normalizedAppId = (appId || "").trim();
  if (!isValidUuid(normalizedAppId)) {
    return { ok: false, status: 404, code: "APP_NOT_FOUND", error: "Không tìm thấy ứng dụng này." };
  }
  try {
    const data = await apiCall<AiConversationSummary[]>(
      `/v1/apps/${encodeURIComponent(normalizedAppId)}/ai/conversations`,
      { method: "GET" },
    );
    return { ok: true, data };
  } catch (err: unknown) {
    return { ok: false, ...conversationError(err) };
  }
}

export async function getAiConversationServer(
  appId: string,
  conversationId: string,
): Promise<ConversationActionResult<AiConversationDetail>> {
  const normalizedAppId = (appId || "").trim();
  const normalizedConversationId = (conversationId || "").trim();
  if (!isValidUuid(normalizedAppId) || !isValidUuid(normalizedConversationId)) {
    return { ok: false, status: 404, code: "AI_CONVERSATION_NOT_FOUND", error: "Không tìm thấy cuộc trò chuyện này." };
  }
  try {
    const data = await apiCall<AiConversationDetail>(
      `/v1/apps/${encodeURIComponent(normalizedAppId)}/ai/conversations/${encodeURIComponent(normalizedConversationId)}`,
      { method: "GET" },
    );
    return { ok: true, data };
  } catch (err: unknown) {
    return { ok: false, ...conversationError(err) };
  }
}

/** GET /v1/apps/{appId}/ai/policy. Admin-only policy metadata. */
export async function getAiPolicyServer(
  appId: string,
): Promise<AiPolicyActionResult> {
  const normalizedAppId = (appId || "").trim();
  if (!isValidUuid(normalizedAppId)) {
    return {
      ok: false,
      status: 404,
      code: "APP_NOT_FOUND",
      error: "Không tìm thấy ứng dụng.",
    };
  }
  try {
    const data = await apiCall<AiTenantPolicy | null>(
      `/v1/apps/${encodeURIComponent(normalizedAppId)}/ai/policy`,
      { method: "GET" },
    );
    return { ok: true, data };
  } catch (err: unknown) {
    if (err instanceof ApiError) {
      return {
        ok: false,
        status: err.status,
        code: err.code || "AI_POLICY_UNAVAILABLE",
        error:
          err.status === 403
            ? "Chỉ quản trị viên có quyền xem chính sách gửi dữ liệu AI."
            : "Không thể tải chính sách gửi dữ liệu AI.",
      };
    }
    return {
      ok: false,
      code: "AI_POLICY_UNAVAILABLE",
      error: "Không thể tải chính sách gửi dữ liệu AI.",
    };
  }
}

export async function updateAiPolicyServer(
  appId: string,
  input: AiTenantPolicyInput,
): Promise<AiPolicyActionResult> {
  const normalizedAppId = (appId || "").trim();
  if (!isValidUuid(normalizedAppId)) {
    return {
      ok: false,
      status: 404,
      code: "APP_NOT_FOUND",
      error: "Không tìm thấy ứng dụng.",
    };
  }
  try {
    const data = await apiCall<AiTenantPolicy>(
      `/v1/apps/${encodeURIComponent(normalizedAppId)}/ai/policy`,
      { method: "PUT", body: input },
    );
    return { ok: true, data };
  } catch (err: unknown) {
    if (err instanceof ApiError) {
      return {
        ok: false,
        status: err.status,
        code: err.code || "AI_POLICY_UPDATE_FAILED",
        error:
          err.status === 403
            ? "Bạn chưa có quyền quản lý chính sách gửi dữ liệu AI."
            : "Không thể lưu chính sách gửi dữ liệu AI.",
      };
    }
    return {
      ok: false,
      code: "AI_POLICY_UPDATE_FAILED",
      error: "Không thể lưu chính sách gửi dữ liệu AI.",
    };
  }
}

/**
 * POST /v1/apps/{appId}/drafts/{version}/ai-suggestions.
 * API không ghi nháp; chỉ trả đề xuất để người dùng xem khác biệt và xác nhận.
 */
export async function suggestWorkflowServer(
  appId: string,
  version: number,
  input?: SuggestWorkflowInput,
): Promise<SuggestActionResult> {
  if (!Number.isInteger(version) || version < 1) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_INPUT",
      error: "Phiên bản bản nháp không hợp lệ.",
    };
  }

  const ctx = await getTenantContext();
  if (!ctx?.currentTenant?.id) {
    return {
      ok: false,
      status: 401,
      code: "AUTHENTICATION_REQUIRED",
      error: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
    };
  }

  const normalizedAppId = (appId || "").trim();
  if (!isValidUuid(normalizedAppId)) {
    return {
      ok: false,
      status: 404,
      code: "APP_NOT_FOUND",
      error: "Không tìm thấy ứng dụng này.",
    };
  }

  try {
    const response = await apiCall<SuggestWorkflowResponse>(
      `/v1/apps/${encodeURIComponent(normalizedAppId)}/drafts/${encodeURIComponent(String(version))}/ai-suggestions`,
      {
        method: "POST",
        ...(input ? { body: input } : {}),
      },
    );
    return { ok: true, response };
  } catch (err: unknown) {
    if (err instanceof ApiError) {
      if (err.status === 401) {
        return {
          ok: false,
          status: 401,
          code: err.code || "AUTHENTICATION_REQUIRED",
          error: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
        };
      }
      if (err.status === 403) {
        return {
          ok: false,
          status: 403,
          code: err.code || "APP_PERMISSION_REQUIRED",
          error:
            "Bạn chưa có quyền sửa bản nháp ứng dụng này. Hãy được cấp quyền chỉnh sửa Builder rồi thử lại.",
        };
      }
      if (err.status === 404) {
        return {
          ok: false,
          status: 404,
          code: err.code || "APP_NOT_FOUND",
          error: "Không tìm thấy ứng dụng hoặc bản nháp này.",
        };
      }
      if (err.status === 409) {
        return {
          ok: false,
          status: 409,
          code: err.code || "VERSION_CONFLICT",
          error: "Bản nháp đã thay đổi ở nơi khác. Vui lòng tải lại.",
        };
      }
    }

    return {
      ok: true,
      response: makeTemporarilyUnavailable(),
    };
  }
}
