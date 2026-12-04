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
import { getAppConfigApiMode, getDraft } from "../app-config/client";
import type {
  AiCitation,
  AiMockSimulationMode,
  AskActionResult,
  AskAiResponse,
  SuggestActionResult,
  SuggestWorkflowResponse,
} from "./types";
import {
  ASSISTANT_MAX_QUESTION_LENGTH,
  ASSISTANT_UUID_REGEX,
} from "./types";

export function getAssistantServerApiMode(): "mock" | "api" {
  if (getAppConfigApiMode() === "api") return "api";
  const envMode = process.env.NEXT_PUBLIC_ASSISTANT_API_MODE?.trim().toLowerCase();
  return envMode === "api" ? "api" : "mock";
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

function buildMockAnsweredResponse(appId: string): AskAiResponse {
  const citations: readonly [AiCitation, ...AiCitation[]] = [
    {
      sourceType: "own",
      sourceKind: "file",
      sourceId: "src-1",
      sourceVersion: 3,
      chunkRef: "sec-4.2",
      appId,
      title: "Quy chế mua sắm nội bộ (MẪU THỬ)",
      fileId: "file-mock-001",
    },
    {
      sourceType: "own",
      sourceKind: "published_config",
      sourceId: "src-2",
      sourceVersion: 1,
      chunkRef: "workflow-approval",
      appId,
      title: "Cấu hình ứng dụng đã xuất bản (MẪU THỬ)",
    },
  ];

  const segments = [
    {
      text: "Với ứng dụng Mua sắm – Kho (MẪU THỬ), yêu cầu mua có tổng giá trị trên 50.000.000 đ cần qua hai bước duyệt:\n1. Trưởng bộ phận đề xuất duyệt nhu cầu và số lượng.",
      citationIndexes: [1] as [number, ...number[]],
    },
    {
      text: "\n2. Kế toán trưởng duyệt ngân sách trước khi chuyển kho.",
      citationIndexes: [1] as [number, ...number[]],
    },
    {
      text: "\n3. Người tạo yêu cầu không được tự duyệt yêu cầu của chính mình.",
      citationIndexes: [2] as [number, ...number[]],
    },
  ] as const;

  return {
    status: "answered",
    answer: segments.map((s) => s.text).join(""),
    segments,
    citations,
  };
}

function runMockAsk(
  appId: string,
  trimmedQuestion: string,
  mockMode: AiMockSimulationMode = "auto",
): AskActionResult {
  if (mockMode === "disabled") {
    return {
      ok: true,
      isMock: true,
      response: {
        status: "unavailable",
        reason: "disabled",
        retryable: false,
        citations: [],
      },
    };
  }
  if (mockMode === "temporarily_unavailable") {
    return {
      ok: true,
      isMock: true,
      response: makeTemporarilyUnavailable(),
    };
  }
  if (mockMode === "no_evidence") {
    return {
      ok: true,
      isMock: true,
      response: {
        status: "no_evidence",
        citations: [],
      },
    };
  }
  if (mockMode === "version_unavailable") {
    return {
      ok: false,
      status: 409,
      code: "VERSION_UNAVAILABLE",
      error: "Ứng dụng chưa có phiên bản xuất bản",
      isMock: true,
    };
  }
  if (mockMode === "answered") {
    return {
      ok: true,
      isMock: true,
      response: buildMockAnsweredResponse(appId),
    };
  }

  // auto mode
  const qNorm = trimmedQuestion.toLowerCase();
  const isErp =
    appId === "11111111-1111-4111-8111-111111111111" ||
    appId === "app-erp" ||
    appId === "erp";

  if (
    isErp &&
    (qNorm.includes("50 triệu") ||
      qNorm.includes("duyệt") ||
      qNorm.includes("mua"))
  ) {
    return {
      ok: true,
      isMock: true,
      response: buildMockAnsweredResponse(appId),
    };
  }

  return {
    ok: true,
    isMock: true,
    response: {
      status: "no_evidence",
      citations: [],
    },
  };
}

/**
 * POST /v1/apps/{appId}/ai/ask
 * Body CHỈ gồm `{ question }` (controller từ chối key thừa).
 */
export async function askAiServer(
  appId: string,
  question: string,
  options?: { mockMode?: AiMockSimulationMode },
): Promise<AskActionResult> {
  const mode = getAssistantServerApiMode();
  const isMock = mode === "mock";

  const trimmed = (question ?? "").trim();
  if (trimmed.length === 0) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_INPUT",
      error: "Vui lòng nhập câu hỏi.",
      isMock,
    };
  }
  if (trimmed.length > ASSISTANT_MAX_QUESTION_LENGTH) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_INPUT",
      error: `Câu hỏi tối đa ${ASSISTANT_MAX_QUESTION_LENGTH} ký tự.`,
      isMock,
    };
  }

  if (isMock) {
    return runMockAsk(appId, trimmed, options?.mockMode ?? "auto");
  }

  const ctx = await getTenantContext();
  if (!ctx?.currentTenant?.id) {
    return {
      ok: false,
      status: 401,
      code: "AUTHENTICATION_REQUIRED",
      error: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
      isMock: false,
    };
  }

  const normalizedAppId = (appId || "").trim();
  if (!isValidUuid(normalizedAppId)) {
    return {
      ok: false,
      status: 404,
      code: "APP_NOT_FOUND",
      error: "Không tìm thấy ứng dụng này.",
      isMock: false,
    };
  }

  try {
    const response = await apiCall<AskAiResponse>(
      `/v1/apps/${encodeURIComponent(normalizedAppId)}/ai/ask`,
      {
        method: "POST",
        body: { question: trimmed },
      },
    );
    return { ok: true, response, isMock: false };
  } catch (err: unknown) {
    if (err instanceof ApiError) {
      if (err.status === 401) {
        return {
          ok: false,
          status: 401,
          code: err.code || "AUTHENTICATION_REQUIRED",
          error: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
          isMock: false,
        };
      }
      if (err.status === 403) {
        return {
          ok: false,
          status: 403,
          code: err.code || "APP_PERMISSION_REQUIRED",
          error:
            "Bạn chưa được cấp quyền dùng trợ lý ở ứng dụng này. Quản trị cần bật \"Dùng trợ lý AI\" cho vai trò của bạn (Thiết kế ứng dụng → Vai trò), xuất bản lại và gán vai trò cho bạn.",
          isMock: false,
        };
      }
      if (err.status === 404) {
        return {
          ok: false,
          status: 404,
          code: err.code || "APP_NOT_FOUND",
          error: "Không tìm thấy ứng dụng này.",
          isMock: false,
        };
      }
      if (err.status === 409 || err.code === "VERSION_UNAVAILABLE") {
        return {
          ok: false,
          status: 409,
          code: "VERSION_UNAVAILABLE",
          error: "Ứng dụng chưa có phiên bản xuất bản",
          isMock: false,
        };
      }
      if (err.status === 422 || err.code === "INVALID_INPUT") {
        return {
          ok: false,
          status: 422,
          code: "INVALID_INPUT",
          error: "Câu hỏi không hợp lệ (cần từ 1 đến 4000 ký tự).",
          isMock: false,
        };
      }
    }

    // Lỗi mạng / 5xx -> coi như temporarily_unavailable
    return {
      ok: true,
      isMock: false,
      response: makeTemporarilyUnavailable(),
    };
  }
}

/**
 * POST /v1/apps/{appId}/drafts/{version}/ai-suggestions (không có body).
 * API không ghi nháp; chỉ trả đề xuất để người dùng xem khác biệt và xác nhận.
 */
export async function suggestWorkflowServer(
  appId: string,
  version: number,
  options?: { mockMode?: AiMockSimulationMode },
): Promise<SuggestActionResult> {
  const mode = getAssistantServerApiMode();
  const isMock = mode === "mock";

  if (!Number.isInteger(version) || version < 1) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_INPUT",
      error: "Phiên bản bản nháp không hợp lệ.",
      isMock,
    };
  }

  if (isMock) {
    const sim = options?.mockMode ?? "auto";
    if (sim === "disabled") {
      return {
        ok: true,
        isMock: true,
        response: {
          status: "unavailable",
          reason: "disabled",
          retryable: false,
          citations: [],
        },
      };
    }
    if (sim === "temporarily_unavailable") {
      return {
        ok: true,
        isMock: true,
        response: makeTemporarilyUnavailable(),
      };
    }
    if (sim === "no_evidence") {
      return {
        ok: true,
        isMock: true,
        response: {
          status: "no_evidence",
          citations: [],
        },
      };
    }

    try {
      const current = await getDraft(appId, version);
      const baseDef = current.definition;
      const cloned = structuredClone(baseDef);
      const firstPage = cloned.pages[0];
      if (firstPage) {
        const hasSuggestedComp = firstPage.components.some(
          (c) => c.id === "ai_suggested_table_1",
        );
        if (!hasSuggestedComp) {
          const primaryFeature = cloned.features[0]?.id || "erp.materials";
          const primaryResource =
            primaryFeature === "erp.materials"
              ? "materials"
              : primaryFeature === "erp.purchase_requests"
                ? "purchase_requests"
                : primaryFeature === "crm.customers"
                  ? "customers"
                  : "materials";
          firstPage.components.push({
            id: "ai_suggested_table_1",
            type: "table",
            label: "Bảng theo dõi nhanh (Gợi ý AI MẪU THỬ)",
            featureId: primaryFeature,
            resource: primaryResource,
            action: "read",
            zone: firstPage.layout === "two_columns" ? "side" : "main",
            order: firstPage.components.length + 1,
          });
        }
      }

      const citations: readonly [AiCitation, ...AiCitation[]] = [
        {
          sourceType: "own",
          sourceKind: "file",
          sourceId: "src-1",
          sourceVersion: 3,
          chunkRef: "sec-4.2",
          appId: baseDef.appId,
          title: "Quy chế mua sắm nội bộ (MẪU THỬ)",
          fileId: "file-mock-001",
        },
        {
          sourceType: "own",
          sourceKind: "published_config",
          sourceId: "src-2",
          sourceVersion: baseDef.version,
          chunkRef: "pages-overview",
          appId: baseDef.appId,
          title: "Cấu hình ứng dụng hiện tại (MẪU THỬ)",
        },
      ];

      return {
        ok: true,
        isMock: true,
        response: {
          status: "suggested",
          snapshotChecksum:
            current.snapshotChecksum || "0".repeat(64),
          lockVersion: current.lockVersion,
          suggestion: cloned as unknown as Record<string, unknown>,
          citations,
        },
      };
    } catch {
      return {
        ok: true,
        isMock: true,
        response: {
          status: "no_evidence",
          citations: [],
        },
      };
    }
  }

  const ctx = await getTenantContext();
  if (!ctx?.currentTenant?.id) {
    return {
      ok: false,
      status: 401,
      code: "AUTHENTICATION_REQUIRED",
      error: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
      isMock: false,
    };
  }

  const normalizedAppId = (appId || "").trim();
  if (!isValidUuid(normalizedAppId)) {
    return {
      ok: false,
      status: 404,
      code: "APP_NOT_FOUND",
      error: "Không tìm thấy ứng dụng này.",
      isMock: false,
    };
  }

  try {
    const response = await apiCall<SuggestWorkflowResponse>(
      `/v1/apps/${encodeURIComponent(normalizedAppId)}/drafts/${encodeURIComponent(String(version))}/ai-suggestions`,
      {
        method: "POST",
      },
    );
    return { ok: true, response, isMock: false };
  } catch (err: unknown) {
    if (err instanceof ApiError) {
      if (err.status === 401) {
        return {
          ok: false,
          status: 401,
          code: err.code || "AUTHENTICATION_REQUIRED",
          error: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
          isMock: false,
        };
      }
      if (err.status === 403) {
        return {
          ok: false,
          status: 403,
          code: err.code || "APP_PERMISSION_REQUIRED",
          error:
            "Bạn chưa được cấp quyền dùng trợ lý ở ứng dụng này. Quản trị cần bật \"Dùng trợ lý AI\" cho vai trò của bạn (Thiết kế ứng dụng → Vai trò), xuất bản lại và gán vai trò cho bạn.",
          isMock: false,
        };
      }
      if (err.status === 404) {
        return {
          ok: false,
          status: 404,
          code: err.code || "APP_NOT_FOUND",
          error: "Không tìm thấy ứng dụng hoặc bản nháp này.",
          isMock: false,
        };
      }
      if (err.status === 409) {
        return {
          ok: false,
          status: 409,
          code: err.code || "VERSION_CONFLICT",
          error: "Bản nháp đã thay đổi ở nơi khác. Vui lòng tải lại.",
          isMock: false,
        };
      }
    }

    return {
      ok: true,
      isMock: false,
      response: makeTemporarilyUnavailable(),
    };
  }
}
