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

import { listRuntimeAppsAction } from "../app-config/actions";
import { getFeatureLabel } from "../app-config/feature-labels";
import type {
  AiAppOption,
  AiActionProposalServerStatus,
  AiChatMessage,
  AiCitation,
  AiConversationDetail,
  AiConversationSummary,
  AiHistoryItem,
} from "./types";
import { ASSISTANT_MAX_QUESTION_LENGTH } from "./types";

const ASSISTANT_STORAGE_PREFIX = "digix_assistant:";

const AI_ROLE_LABELS_VI: Readonly<Record<string, string>> = {
  buyer: "người mua hàng",
  warehouse: "thủ kho",
  manager: "quản lý",
  approver: "người duyệt",
  sales: "kinh doanh",
  designer: "người thiết kế",
  publisher: "người xuất bản",
};

/** Hiển thị vai trò nguồn bằng nhãn thân thiện; không dùng cho kiểm quyền. */
export function formatAiRoleLabelVi(role: string): string {
  const normalized = role.trim();
  if (!normalized) return "Vai trò không xác định";
  return AI_ROLE_LABELS_VI[normalized.toLowerCase()] || normalized;
}

/**
 * Xóa hội thoại và bộ nhớ đệm nguồn trợ lý gắn với ứng dụng cũ khi người dùng đổi app (F07).
 */
export function clearAssistantSessionForApp(appId?: string | null): void {
  if (typeof window === "undefined") return;
  const normalizedId = (appId || "").trim();

  const clearFromStorage = (storage: Storage | undefined) => {
    if (!storage) return;
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (!key) continue;
        const isAssistantKey =
          key.startsWith(ASSISTANT_STORAGE_PREFIX) ||
          key.startsWith("assistant_");
        if (!isAssistantKey) continue;
        if (!normalizedId || key.includes(normalizedId)) {
          keysToRemove.push(key);
        }
      }
      for (const k of keysToRemove) {
        storage.removeItem(k);
      }
    } catch {
      // Ignore storage errors
    }
  };

  clearFromStorage(window.sessionStorage);
  clearFromStorage(window.localStorage);

  try {
    window.dispatchEvent(
      new CustomEvent("digix:assistant-session-cleared", {
        detail: { appId: normalizedId || null },
      }),
    );
  } catch {
    // Ignore dispatch errors
  }
}

export function validateQuestionInput(question: string): string | null {
  const trimmed = (question ?? "").trim();
  if (trimmed.length === 0) {
    return "Vui lòng nhập câu hỏi.";
  }
  if (trimmed.length > ASSISTANT_MAX_QUESTION_LENGTH) {
    return `Câu hỏi tối đa ${ASSISTANT_MAX_QUESTION_LENGTH} ký tự (hiện tại ${trimmed.length} ký tự).`;
  }
  return null;
}

/** Hiển thị thời gian hội thoại theo giờ địa phương, không lộ chuỗi ISO kỹ thuật. */
export function formatAssistantTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  const parts = new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "";

  return `${part("hour")}:${part("minute")} · ${part("day")}/${part("month")}/${part("year")}`;
}

export function formatSourceKindVi(kind: AiCitation["sourceKind"]): string {
  if (kind === "file") return "Tệp";
  if (kind === "runtime_data") return "Dữ liệu nghiệp vụ";
  if (kind === "builder_draft") return "Bản nháp Builder";
  if (kind === "builder_catalog") return "Catalog Builder";
  if (kind === "builder_file") return "Tài liệu Builder";
  return "Cấu hình ứng dụng";
}

export function formatSourceTypeVi(type: AiCitation["sourceType"]): string {
  return type === "shared" ? "Nguồn được chia sẻ" : "Nguồn ứng dụng";
}

const AI_PERMISSION_LABELS_VI: Readonly<Record<string, string>> = {
  "erp.materials.materials.read": "xem vật tư",
  "erp.materials.materials.create": "tạo vật tư",
  "erp.materials.materials.update_note": "sửa ghi chú vật tư",
  "erp.purchase_requests.requests.read": "xem yêu cầu mua hàng",
  "erp.purchase_requests.requests.create": "tạo yêu cầu mua hàng",
  "erp.purchase_requests.requests.submit": "gửi yêu cầu mua hàng",
  "erp.purchase_requests.requests.approve": "phê duyệt yêu cầu mua hàng",
  "erp.purchase_requests.requests.reject": "từ chối yêu cầu mua hàng",
  "erp.inventory.receipts.read": "xem phiếu nhập kho",
  "erp.inventory.receipts.receive": "nhận hàng vào kho",
  "erp.inventory.stock.read": "xem tồn kho",
  "erp.inventory.stock.update": "cập nhật tồn kho",
  "crm.customers.customers.read": "xem khách hàng",
  "crm.customers.customers.create": "tạo khách hàng",
  "crm.customers.contacts.read": "xem liên hệ",
  "crm.opportunities.opportunities.read": "xem cơ hội bán hàng",
  "crm.opportunities.opportunities.advance": "chuyển giai đoạn cơ hội",
  "ai.ask": "hỏi trợ lý AI",
  "ai.sources.manage": "quản lý nguồn AI",
  "share.manage": "quản lý chia sẻ dữ liệu",
};

/**
 * Chỉ đổi mã quyền thành nhãn dễ đọc khi render câu trả lời AI.
 * Không dùng hàm này cho kiểm quyền hoặc dữ liệu gửi lên API.
 */
export function formatAiAnswerText(text: string): string {
  let result = Object.entries(AI_PERMISSION_LABELS_VI).reduce(
    (result, [permission, label]) => result.split(permission).join(label),
    text,
  );

  result = Object.entries(AI_ROLE_LABELS_VI).reduce(
    (current, [role, label]) =>
      current
        .split(`'${role}'`)
        .join(`'${label}'`)
        .split(`"${role}"`)
        .join(`"${label}"`)
        .split(`\`${role}\``)
        .join(label),
    result,
  );

  // Published config evidence can contain feature IDs even when the model
  // already translated the surrounding sentence. Keep those IDs out of the UI
  // and out of copied conversation text as well.
  for (const featureId of [
    "erp.materials",
    "erp.purchase_requests",
    "erp.inventory",
    "crm.customers",
    "crm.opportunities",
  ]) {
    result = result.split(featureId).join(getFeatureLabel(featureId));
  }

  return result
    .replace(/The application has roles including/gi, "Ứng dụng có các vai trò gồm")
    .replace(
      /The ['"]([^'"]+)['"] role has permissions for/gi,
      "Vai trò '$1' có các quyền",
    )
    .replace(/The provided data includes/gi, "Dữ liệu hiện có gồm")
    .replace(/, and /gi, ", và ")
    .replace(/ and /gi, " và ");
}

export function conversationToHistoryItem(
  conversation: AiConversationSummary,
  appName: string,
): AiHistoryItem {
  const updatedAt = new Date(conversation.updatedAt);
  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const startOfYesterday = new Date(startOfToday);
  startOfYesterday.setDate(startOfYesterday.getDate() - 1);
  const sixDaysAgo = new Date(startOfToday);
  sixDaysAgo.setDate(sixDaysAgo.getDate() - 6);
  const thirteenDaysAgo = new Date(startOfToday);
  thirteenDaysAgo.setDate(thirteenDaysAgo.getDate() - 13);
  const group: AiHistoryItem["group"] =
    updatedAt >= startOfToday && updatedAt <= now
      ? "today"
      : updatedAt >= startOfYesterday && updatedAt < startOfToday
        ? "yesterday"
        : updatedAt >= sixDaysAgo && updatedAt < startOfYesterday
          ? "recent"
          : updatedAt >= thirteenDaysAgo && updatedAt < sixDaysAgo
            ? "last_week"
            : "older";

  return {
    id: conversation.id,
    appId: conversation.appId,
    appName,
    title: conversation.title || "Cuộc trò chuyện mới",
    timestamp: conversation.updatedAt,
    group,
  };
}

export function conversationToChatMessages(
  conversation: AiConversationDetail,
): AiChatMessage[] {
  return conversation.messages.map((message) => {
    if (message.role === "user") {
      return {
        id: message.id,
        role: "user",
        question: message.content,
      };
    }

    const response = message.response;
    if (
      response?.status === "action_proposal" &&
      response.proposal &&
      typeof response.proposal === "object"
    ) {
      const proposalStatus = response.proposal.status as AiActionProposalServerStatus;
      const status =
        proposalStatus === "proposed"
          ? "pending"
          : proposalStatus === "pending_approval"
            ? "pending_approval"
            : proposalStatus === "cancelled"
              ? "cancelled"
              : proposalStatus === "expired"
                ? "expired"
                : proposalStatus === "failed" ||
                    proposalStatus === "rejected" ||
                    proposalStatus === "revoked"
                  ? "failed"
                  : "confirmed";
      return {
        id: message.id,
        role: "assistant",
        actionProposal: {
          proposal: { ...response.proposal, appId: conversation.appId },
          status,
        },
      };
    }
    if (response?.status === "employee_import") {
      return {
        id: message.id,
        role: "assistant",
        status: "employee_import",
        employeeImport: response,
      };
    }
    if (message.status === "answered" && response?.status === "answered") {
      return {
        id: message.id,
        role: "assistant",
        status: "answered",
        answer: response.answer,
        segments: response.segments,
        citations: response.citations,
      };
    }

    if (message.status === "no_evidence") {
      return { id: message.id, role: "assistant", status: "no_evidence" };
    }

    if (message.status === "unavailable") {
      const reason =
        response?.status === "unavailable"
          ? response.reason
          : "temporarily_unavailable";
      return {
        id: message.id,
        role: "assistant",
        status: "unavailable",
        unavailableReason: reason,
        retryable: response?.status === "unavailable" && response.retryable,
      };
    }

    return {
      id: message.id,
      role: "assistant",
      status: "error",
      errorMessage: message.content,
    };
  });
}

/**
 * Lấy danh sách ứng dụng hỏi được qua GET /v1/runtime/apps (F08).
 */
export async function listAiApps(): Promise<AiAppOption[]> {
  const runtimeApps = await listRuntimeAppsAction();
  return runtimeApps.map((app) => ({
    id: app.appId,
    name: app.name,
    version: app.version,
    key: app.appKey,
  }));
}
