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

"use client";

import React, { useEffect } from "react";
import type { AiHistoryItem } from "../../lib/assistant/types";
import { formatAssistantTimestamp } from "../../lib/assistant/client";

export interface AssistantHistoryProps {
  isOpen: boolean;
  isVisible?: boolean;
  isCollapsed?: boolean;
  onClose: () => void;
  onToggleCollapsed?: () => void;
  historyItems: AiHistoryItem[];
  selectedId: string | null;
  onSelectHistory: (item: AiHistoryItem) => void | Promise<void>;
  onNewChat: () => void;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export default function AssistantHistory({
  isOpen,
  isVisible = true,
  isCollapsed = false,
  onClose,
  onToggleCollapsed,
  historyItems,
  selectedId,
  onSelectHistory,
  onNewChat,
  isLoading = false,
  error = null,
  onRetry,
}: AssistantHistoryProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const todayItems = historyItems.filter((i) => i.group === "today");
  const yesterdayItems = historyItems.filter((i) => i.group === "yesterday");
  const recentItems = historyItems.filter((i) => i.group === "recent");
  const lastWeekItems = historyItems.filter((i) => i.group === "last_week");
  const olderItems = historyItems.filter((i) => i.group === "older");

  return (
    <>
      {isOpen && (
        <div
          className="assistant-drawer-scrim"
          aria-hidden="true"
          onClick={onClose}
        />
      )}
      <aside
        aria-label="Cuộc trò chuyện"
        className={`assistant-sidebar-left ${isVisible ? "" : "nav-hidden"} ${isOpen ? "drawer-open" : ""} ${isCollapsed ? "is-collapsed" : ""}`}
        data-testid="assistant-history-sidebar"
      >
        <div className="assistant-history-brand-header">
          <button
            type="button"
            className="assistant-history-brand"
            onClick={isCollapsed ? onToggleCollapsed : undefined}
            aria-label={isCollapsed ? "Mở rộng lịch sử hội thoại" : "Lịch sử hội thoại"}
            aria-disabled={!isCollapsed}
          >
            <svg
              width="30"
              height="30"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="8.5" />
              <path d="M12 7.5v5l3.2 2" />
            </svg>
            <span>Lịch sử</span>
          </button>
          <button
            type="button"
            className="assistant-history-collapse-btn"
            onClick={onToggleCollapsed}
            aria-label={isCollapsed ? "Mở rộng lịch sử hội thoại" : "Thu gọn lịch sử hội thoại"}
            aria-expanded={!isCollapsed}
            data-testid="assistant-history-collapse"
            title={isCollapsed ? "Mở rộng lịch sử hội thoại" : "Thu gọn lịch sử hội thoại"}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              aria-hidden="true"
            >
              <path d={isCollapsed ? "M9 6l6 6-6 6" : "M15 6l-6 6 6 6"} />
            </svg>
          </button>
        </div>

        <div className="assistant-sidebar-header-mobile">
          <span style={{ fontWeight: 600, fontSize: 14 }}>Lịch sử hội thoại</span>
          <button
            type="button"
            className="assistant-drawer-close"
            onClick={onClose}
            aria-label="Đóng lịch sử"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <button
          type="button"
          className="assistant-btn-new-chat"
          onClick={() => {
            onNewChat();
            if (isOpen) onClose();
          }}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          Cuộc trò chuyện mới
        </button>

        <div className="assistant-history-list">
          {isLoading ? (
            <div className="assistant-history-state loading" data-testid="assistant-history-loading">
              Đang tải lịch sử…
            </div>
          ) : error ? (
            <div className="assistant-history-state error" data-testid="assistant-history-error">
              <span>{error}</span>
              <button type="button" onClick={() => onRetry?.()}>
                Thử lại
              </button>
            </div>
          ) : historyItems.length === 0 ? (
            <div className="assistant-history-state empty" data-testid="assistant-history-empty">
              Chưa có cuộc trò chuyện nào.
            </div>
          ) : (
            <>
              {todayItems.length > 0 && (
                <div className="assistant-history-group">
                  <div className="assistant-history-group-title">HÔM NAY</div>
                  {todayItems.map((item) => {
                    const isActive = item.id === selectedId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`assistant-history-item ${isActive ? "active" : ""}`}
                        onClick={() => {
                          onSelectHistory(item);
                          if (isOpen) onClose();
                        }}
                      >
                        <div className="assistant-history-item-title">{item.title}</div>
                        <div className="assistant-history-item-sub">
                          {item.appName} · {formatAssistantTimestamp(item.timestamp)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {yesterdayItems.length > 0 && (
                <div className="assistant-history-group">
                  <div className="assistant-history-group-title">HÔM QUA</div>
                  {yesterdayItems.map((item) => {
                    const isActive = item.id === selectedId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`assistant-history-item ${isActive ? "active" : ""}`}
                        onClick={() => {
                          onSelectHistory(item);
                          if (isOpen) onClose();
                        }}
                      >
                        <div className="assistant-history-item-title">{item.title}</div>
                        <div className="assistant-history-item-sub">
                          {item.appName} · {formatAssistantTimestamp(item.timestamp)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {recentItems.length > 0 && (
                <div className="assistant-history-group">
                  <div className="assistant-history-group-title">GẦN ĐÂY</div>
                  {recentItems.map((item) => {
                    const isActive = item.id === selectedId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`assistant-history-item ${isActive ? "active" : ""}`}
                        onClick={() => {
                          onSelectHistory(item);
                          if (isOpen) onClose();
                        }}
                      >
                        <div className="assistant-history-item-title">{item.title}</div>
                        <div className="assistant-history-item-sub">
                          {item.appName} · {formatAssistantTimestamp(item.timestamp)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {lastWeekItems.length > 0 && (
                <div className="assistant-history-group">
                  <div className="assistant-history-group-title">1 TUẦN TRƯỚC</div>
                  {lastWeekItems.map((item) => {
                    const isActive = item.id === selectedId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`assistant-history-item ${isActive ? "active" : ""}`}
                        onClick={() => {
                          onSelectHistory(item);
                          if (isOpen) onClose();
                        }}
                      >
                        <div className="assistant-history-item-title">{item.title}</div>
                        <div className="assistant-history-item-sub">
                          {item.appName} · {formatAssistantTimestamp(item.timestamp)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {olderItems.length > 0 && (
                <div className="assistant-history-group">
                  <div className="assistant-history-group-title">TRƯỚC ĐÓ</div>
                  {olderItems.map((item) => {
                    const isActive = item.id === selectedId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`assistant-history-item ${isActive ? "active" : ""}`}
                        onClick={() => {
                          onSelectHistory(item);
                          if (isOpen) onClose();
                        }}
                      >
                        <div className="assistant-history-item-title">{item.title}</div>
                        <div className="assistant-history-item-sub">
                          {item.appName} · {formatAssistantTimestamp(item.timestamp)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        <div className="assistant-history-footer">
          Lịch sử chỉ bạn xem được. Nội dung được lưu cho cuộc trò chuyện này, không dùng để huấn luyện.
        </div>
      </aside>
    </>
  );
}
