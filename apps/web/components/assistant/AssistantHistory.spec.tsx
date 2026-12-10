/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { conversationToHistoryItem } from "../../lib/assistant/client";
import AssistantHistory from "./AssistantHistory";

describe("AssistantHistory", () => {
  it("hiển thị cuộc trò chuyện hai ngày trước ở Gần đây và bảy ngày trước ở 1 tuần trước", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 11, 8, 12));
      const historyItems = [2, 7].map((daysAgo) => {
        const timestamp = new Date(2026, 11, 8 - daysAgo, 10).toISOString();
        return conversationToHistoryItem({
          id: `day-${daysAgo}`,
          appId: "app-1",
          title: `Cuộc trò chuyện ${daysAgo} ngày trước`,
          createdAt: timestamp,
          updatedAt: timestamp,
        }, "Nhân sự");
      });

      render(<AssistantHistory
        isOpen={false}
        onClose={() => undefined}
        historyItems={historyItems}
        selectedId={null}
        onSelectHistory={() => undefined}
        onNewChat={() => undefined}
      />);

      expect(screen.getByText("GẦN ĐÂY").nextElementSibling).toHaveTextContent("Cuộc trò chuyện 2 ngày trước");
      expect(screen.getByText("1 TUẦN TRƯỚC").nextElementSibling).toHaveTextContent("Cuộc trò chuyện 7 ngày trước");
      expect(screen.queryByText("7 NGÀY QUA")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
