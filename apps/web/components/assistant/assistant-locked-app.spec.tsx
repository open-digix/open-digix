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
