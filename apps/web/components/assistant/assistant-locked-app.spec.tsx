/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import AssistantView from "./AssistantView";

const mockAskAction = vi.fn();
const mockCreateConversationAction = vi.fn();
const mockGetAiPolicyAction = vi.fn();

vi.mock("../../lib/assistant/actions", () => ({
  askAction: (...args: unknown[]) => mockAskAction(...args),
  createConversationAction: (...args: unknown[]) => mockCreateConversationAction(...args),
  getAiPolicyAction: (...args: unknown[]) => mockGetAiPolicyAction(...args),
}));

const APP_ID = "7b7b4d22-941a-4f13-a13e-2a5d28c4fa97";

describe("AssistantView voi lockedAppId (WEB-SPLIT01)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateConversationAction.mockResolvedValue({
      ok: true,
      data: { id: "conversation-test" },
    });
    mockAskAction.mockResolvedValue({
      ok: true,
      response: {
        status: "unavailable",
        reason: "disabled",
        retryable: false,
        citations: [],
      },
    });
    mockGetAiPolicyAction.mockResolvedValue({ ok: true, data: null });
  });

  it("an o chon ung dung va goi askAction dung lockedAppId", async () => {
    render(
      <AssistantView
        userName="Nguoi mua"
        lockedAppId={APP_ID}
        initialApps={[
          { id: APP_ID, name: "ERP A Demo", version: 5 },
          { id: "c41afbef-dfbd-42db-a1fb-339d3ebcb0de", name: "CRM A Demo", version: 2 },
        ]}
      />,
    );

    expect(screen.queryByTestId("assistant-app-select")).not.toBeInTheDocument();
    expect(screen.queryByText("Hỏi trong ứng dụng")).not.toBeInTheDocument();

    const textarea = screen.getByRole("textbox");
    fireEvent.change(textarea, {
      target: { value: "Yêu cầu mua cần ai duyệt?" },
    });
    const sendBtn = screen.getByRole("button", { name: /gửi câu hỏi/i });
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(mockAskAction).toHaveBeenCalledWith(
        APP_ID,
        "Yêu cầu mua cần ai duyệt?",
        "conversation-test",
      );
    });
  });
});
