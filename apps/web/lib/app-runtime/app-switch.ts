/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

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
 * 1. Dữ liệu xem trước cũ trong sessionStorage (`digix_mock_runtime:...`) và bộ lọc / tìm kiếm
 * 2. Hội thoại / nguồn trợ lý của app cũ (`lib/assistant`)
 */
export function clearAppScopedState(oldAppId?: string | null): void {
  const normalizedId = (oldAppId || "").trim();

  // 1. Xóa sessionStorage dữ liệu xem trước + bộ lọc / tìm kiếm của app cũ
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

  // 2. Xóa hội thoại / nguồn trợ lý của app cũ
  clearAssistantSessionForApp(normalizedId || null);
}
