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
import type {
  AiAppOption,
  AiCitation,
  AiHistoryItem,
  MockAiSource,
} from "./types";
import { ASSISTANT_MAX_QUESTION_LENGTH } from "./types";

const ASSISTANT_STORAGE_PREFIX = "digix_assistant:";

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

export function formatSourceKindVi(kind: AiCitation["sourceKind"]): string {
  return kind === "file" ? "Tệp" : "Cấu hình ứng dụng";
}

export function formatSourceTypeVi(type: AiCitation["sourceType"]): string {
  return type === "shared" ? "Nguồn được chia sẻ" : "Nguồn ứng dụng";
}

export const MOCK_APPS: AiAppOption[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Vật tư và mua hàng",
    version: 1,
    key: "erp",
    hasSources: true,
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    name: "Khách hàng của đội kinh doanh",
    version: 1,
    key: "crm",
    hasSources: false,
  },
];

export const MOCK_ERP_SOURCES: MockAiSource[] = [
  {
    id: "src-1",
    number: 1,
    name: "Quy chế mua sắm nội bộ (MẪU THỬ)",
    type: "Tệp",
    version: "phiên bản 3",
    updatedAt: "12/11/2026",
    status: "active",
    snippet:
      "Mục 4.2: Yêu cầu trên 50.000.000 đ do trưởng bộ phận và kế toán trưởng lần lượt duyệt. (Nội dung MẪU THỬ)",
  },
  {
    id: "src-2",
    number: 2,
    name: "Cấu hình ứng dụng đã xuất bản (MẪU THỬ)",
    type: "Cấu hình ứng dụng",
    version: "phiên bản 1",
    status: "active",
  },
  {
    id: "src-4",
    number: 3,
    name: "Hướng dẫn kiểm kê cuối năm (MẪU THỬ)",
    type: "Tệp",
    status: "scanning",
  },
];

export const MOCK_INITIAL_HISTORY: AiHistoryItem[] = [
  {
    id: "hist-1",
    appId: "11111111-1111-4111-8111-111111111111",
    appName: "Vật tư và mua hàng",
    title: "Duyệt yêu cầu mua trên 50 triệu",
    timestamp: "15:40",
    group: "today",
  },
  {
    id: "hist-2",
    appId: "11111111-1111-4111-8111-111111111111",
    appName: "Vật tư và mua hàng",
    title: "Nhập kho khi đã duyệt một phần",
    timestamp: "10:12",
    group: "today",
  },
];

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
    hasSources:
      app.appId === "11111111-1111-4111-8111-111111111111" ||
      app.startingPoint === "erp",
  }));
}

/**
 * Danh sách nguồn chỉ dùng cho cột phải ở chế độ mẫu (mock).
 * Không gọi route `/ai/sources` ở chế độ API.
 */
export function getMockSourcesForApp(appId: string): MockAiSource[] {
  if (
    appId === "11111111-1111-4111-8111-111111111111" ||
    appId === "app-erp" ||
    appId === "erp"
  ) {
    return MOCK_ERP_SOURCES;
  }
  return [];
}
