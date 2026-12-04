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
import type { AiAppOption, AiCitation } from "./types";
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
  if (kind === "file") return "Tệp";
  if (kind === "runtime_data") return "Dữ liệu nghiệp vụ";
  return "Cấu hình ứng dụng";
}

export function formatSourceTypeVi(type: AiCitation["sourceType"]): string {
  return type === "shared" ? "Nguồn được chia sẻ" : "Nguồn ứng dụng";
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
