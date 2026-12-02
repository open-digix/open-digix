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

import { clearSessionMockStoreCache } from "./data-source";
import { clearAssistantSessionForApp } from "../assistant/client";

const FILTER_PREFIXES = [
  "filter_",
  "search_",
  "table_",
  "ws_app_filter_",
  "digix_app_filter:",
];

/**
 * Xóa toàn bộ trạng thái cục bộ gắn với ứng dụng cũ khi người dùng chuyển ứng dụng (F07):
 * 1. Kho dữ liệu mẫu phiên (RAM cache + sessionStorage `digix_mock_runtime:...`)
 * 2. Hội thoại / nguồn trợ lý của app cũ (`lib/assistant`)
 * 3. Bộ lọc / từ khóa tìm kiếm lưu tạm trong sessionStorage
 */
export function clearAppScopedState(oldAppId?: string | null): void {
  const normalizedId = (oldAppId || "").trim();

  // 1. Xóa RAM cache của MockDataSource
  clearSessionMockStoreCache();

  // 2. Xóa sessionStorage dữ liệu mẫu + bộ lọc / tìm kiếm của app cũ
  if (typeof window !== "undefined" && window.sessionStorage) {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const key = window.sessionStorage.key(i);
        if (!key) continue;

        if (key.startsWith("digix_mock_runtime:")) {
          if (!normalizedId || key.endsWith(`:${normalizedId}`) || key.includes(normalizedId)) {
            keysToRemove.push(key);
          }
          continue;
        }

        const isFilterKey = FILTER_PREFIXES.some((prefix) =>
          key.startsWith(prefix),
        );
        if (isFilterKey) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        window.sessionStorage.removeItem(key);
      }
    } catch {
      // Ignore storage failures
    }
  }

  // 3. Xóa hội thoại / nguồn trợ lý của app cũ
  clearAssistantSessionForApp(normalizedId || null);
}
