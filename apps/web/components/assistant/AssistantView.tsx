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

import React, { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import AssistantHistory from "./AssistantHistory";
import AssistantSources from "./AssistantSources";
import ConfirmDialog from "../common/ConfirmDialog";
import { askAction } from "../../lib/assistant/actions";
import {
  clearAssistantSessionForApp,
  formatSourceKindVi,
  formatSourceTypeVi,
  getMockSourcesForApp,
  MOCK_APPS,
  MOCK_INITIAL_HISTORY,
  validateQuestionInput,
} from "../../lib/assistant/client";
import type {
  AiAppOption,
  AiChatMessage,
  AiCitation,
  AiHistoryItem,
  AiMockSimulationMode,
  MockAiSource,
} from "../../lib/assistant/types";
import { ASSISTANT_MAX_QUESTION_LENGTH } from "../../lib/assistant/types";

export interface AssistantViewProps {
  initialApps?: AiAppOption[];
  initialSelectedAppId?: string;
  initialHistory?: AiHistoryItem[];
  userName?: string;
  canManageSources?: boolean;
  isApiMode?: boolean;
}

const DEMO_INITIAL_MESSAGES: AiChatMessage[] = [
  {
    id: "msg-1",
    role: "user",
    question: "Yêu cầu mua vật tư trên 50 triệu cần những ai duyệt?",
  },
  {
    id: "msg-2",
    role: "assistant",
    status: "answered",
    answer:
      "Với ứng dụng Mua sắm – Kho (MẪU THỬ), yêu cầu mua có tổng giá trị trên 50.000.000 đ cần qua hai bước duyệt:\n1. Trưởng bộ phận đề xuất duyệt nhu cầu và số lượng.\n2. Kế toán trưởng duyệt ngân sách trước khi chuyển kho.\n3. Người tạo yêu cầu không được tự duyệt yêu cầu của chính mình.",
    segments: [
      {
        text: "Với ứng dụng Mua sắm – Kho (MẪU THỬ), yêu cầu mua có tổng giá trị trên 50.000.000 đ cần qua hai bước duyệt:\n1. Trưởng bộ phận đề xuất duyệt nhu cầu và số lượng.",
        citationIndexes: [1],
      },
      {
        text: "\n2. Kế toán trưởng duyệt ngân sách trước khi chuyển kho.",
        citationIndexes: [1],
      },
      {
        text: "\n3. Người tạo yêu cầu không được tự duyệt yêu cầu của chính mình.",
        citationIndexes: [2],
      },
    ],
    citations: [
      {
        sourceType: "own",
        sourceKind: "file",
        sourceId: "src-1",
        sourceVersion: 3,
        chunkRef: "sec-4.2",
        appId: "11111111-1111-4111-8111-111111111111",
        title: "Quy chế mua sắm nội bộ (MẪU THỬ)",
        fileId: "file-mock-001",
      },
      {
        sourceType: "own",
        sourceKind: "published_config",
        sourceId: "src-2",
        sourceVersion: 1,
        chunkRef: "workflow-approval",
        appId: "11111111-1111-4111-8111-111111111111",
        title: "Cấu hình ứng dụng đã xuất bản (MẪU THỬ)",
      },
    ],
  },
  {
    id: "msg-3",
    role: "user",
    question: "Kiểm kê cuối năm làm vào ngày nào?",
  },
  {
    id: "msg-4",
    role: "assistant",
    status: "no_evidence",
  },
];

export default function AssistantView({
  initialApps,
  initialSelectedAppId,
  initialHistory,
  userName = "Dung",
  canManageSources = true,
  isApiMode = false,
}: AssistantViewProps) {
  const resolvedInitialApps = useMemo(
    () => (initialApps !== undefined ? initialApps : isApiMode ? [] : MOCK_APPS),
    [initialApps, isApiMode],
  );
  const resolvedInitialHistory = useMemo(
    () =>
      initialHistory !== undefined
        ? initialHistory
        : isApiMode
          ? []
          : MOCK_INITIAL_HISTORY,
    [initialHistory, isApiMode],
  );

  const [apps] = useState<AiAppOption[]>(resolvedInitialApps);
  const [currentAppId, setCurrentAppId] = useState<string>(
    initialSelectedAppId || resolvedInitialApps[0]?.id || "",
  );
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(
    isApiMode ? null : "src-1",
  );
  const [history] = useState<AiHistoryItem[]>(resolvedInitialHistory);
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(
    isApiMode ? null : "hist-1",
  );

  // Hội thoại trong bộ nhớ RAM (không bao giờ lưu câu hỏi vào localStorage)
  const [messages, setMessages] = useState<AiChatMessage[]>(() =>
    isApiMode ? [] : DEMO_INITIAL_MESSAGES,
  );
  const [input, setInput] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Trạng thái disabled khóa ô nhập (không có nút Thử lại)
  const [isDisabledForApp, setIsDisabledForApp] = useState(false);

  // Công tắc mô phỏng trạng thái (chỉ hiển thị ở chế độ mock)
  const [mockSimMode, setMockSimMode] = useState<AiMockSimulationMode>("auto");

  // Thẻ chi tiết nguồn khi bấm số [n] hoặc chip nguồn
  const [activeCitation, setActiveCitation] = useState<{
    messageId: string;
    index: number;
    citation: AiCitation;
  } | null>(null);

  // Drawer states
  const [isHistoryDrawerOpen, setIsHistoryDrawerOpen] = useState(false);
  const [isSourcesDrawerOpen, setIsSourcesDrawerOpen] = useState(false);

  // App switch confirmation
  const [pendingSwitchAppId, setPendingSwitchAppId] = useState<string | null>(null);
  const [isSwitchConfirmOpen, setIsSwitchConfirmOpen] = useState(false);

  // Copy feedback tracking
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const abortRef = useRef<boolean>(false);
  const msgSeqRef = useRef<number>(10);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Lắng nghe sự kiện đổi app từ AppSelect (F07) để xóa hội thoại
  useEffect(() => {
    const onCleared = () => {
      setMessages([]);
      setSelectedHistoryId(null);
      setActiveCitation(null);
      setInputError(null);
      setIsDisabledForApp(false);
    };
    window.addEventListener("digix:assistant-session-cleared", onCleared);
    return () => {
      window.removeEventListener("digix:assistant-session-cleared", onCleared);
    };
  }, []);

  const currentApp = apps.find((a) => a.id === currentAppId) || apps[0];

  // Cột "Nguồn đang dùng" ẩn hoàn toàn ở chế độ API (chỉ giữ ở mock)
  const mockSources: MockAiSource[] = useMemo(
    () => (isApiMode ? [] : getMockSourcesForApp(currentAppId)),
    [isApiMode, currentAppId],
  );
  const showMockSourcesPanel = !isApiMode && Boolean(currentApp?.hasSources);
  const isMockAppWithoutSources = !isApiMode && Boolean(currentApp) && !currentApp?.hasSources;

  const handleSelectHistory = (item: AiHistoryItem) => {
    setSelectedHistoryId(item.id);
    if (item.appId !== currentAppId) {
      executeAppSwitch(item.appId);
    }
  };

  const handleNewChat = () => {
    setMessages([]);
    setSelectedHistoryId(null);
    setActiveCitation(null);
    setInput("");
    setInputError(null);
    setIsDisabledForApp(false);
    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  };

  const handleAppChangeRequest = (newAppId: string) => {
    if (newAppId === currentAppId) return;

    if (messages.length > 0) {
      setPendingSwitchAppId(newAppId);
      setIsSwitchConfirmOpen(true);
    } else {
      executeAppSwitch(newAppId);
    }
  };

  const executeAppSwitch = (newAppId: string) => {
    clearAssistantSessionForApp(currentAppId);
    setCurrentAppId(newAppId);
    setMessages([]);
    setSelectedHistoryId(null);
    setSelectedSourceId(null);
    setActiveCitation(null);
    setInput("");
    setInputError(null);
    setIsDisabledForApp(false);
    setIsSwitchConfirmOpen(false);
    setPendingSwitchAppId(null);
  };

  const handleSend = async (
    questionText?: string,
    options?: { isRetry?: boolean },
  ) => {
    if (isLoading || isDisabledForApp || !currentAppId) return;

    const rawText = questionText !== undefined ? questionText : input;
    const validationErr = validateQuestionInput(rawText);
    if (validationErr) {
      setInputError(validationErr);
      return;
    }

    const textToSend = rawText.trim();
    setInputError(null);
    if (questionText === undefined) {
      setInput("");
      if (textareaRef.current) {
        textareaRef.current.style.height = "auto";
      }
    }

    msgSeqRef.current += 1;
    const userMsgId = `user-${msgSeqRef.current}`;
    msgSeqRef.current += 1;
    const assistantMsgId = `asst-${msgSeqRef.current}`;

    if (!options?.isRetry) {
      setMessages((prev) => [
        ...prev,
        {
          id: userMsgId,
          role: "user",
          question: textToSend,
        },
      ]);
    }

    setIsLoading(true);
    abortRef.current = false;

    try {
      const result = await askAction(
        currentAppId,
        textToSend,
        isApiMode ? undefined : { mockMode: mockSimMode },
      );

      if (abortRef.current) return;

      if (!result.ok) {
        if (result.status === 422) {
          setInputError(result.error);
          if (!options?.isRetry) {
            setMessages((prev) => prev.filter((m) => m.id !== userMsgId));
          }
          return;
        }
        setMessages((prev) => [
          ...prev,
          {
            id: assistantMsgId,
            role: "assistant",
            status: "error",
            errorCode: result.code,
            errorMessage: result.error,
          },
        ]);
        return;
      }

      const res = result.response;
      if (res.status === "unavailable") {
        if (res.reason === "disabled") {
          setIsDisabledForApp(true);
        }
        setMessages((prev) => [
          ...prev,
          {
            id: assistantMsgId,
            role: "assistant",
            status: "unavailable",
            unavailableReason: res.reason,
            retryable: res.retryable,
            retryQuestion: res.retryable ? textToSend : undefined,
          },
        ]);
      } else if (res.status === "no_evidence") {
        setMessages((prev) => [
          ...prev,
          {
            id: assistantMsgId,
            role: "assistant",
            status: "no_evidence",
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: assistantMsgId,
            role: "assistant",
            status: "answered",
            answer: res.answer,
            segments: res.segments,
            citations: res.citations,
          },
        ]);
      }
    } catch {
      if (!abortRef.current) {
        setMessages((prev) => [
          ...prev,
          {
            id: assistantMsgId,
            role: "assistant",
            status: "unavailable",
            unavailableReason: "temporarily_unavailable",
            retryable: true,
            retryQuestion: textToSend,
          },
        ]);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleStop = () => {
    abortRef.current = true;
    setIsLoading(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleTextareaInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setInput(val);
    if (val.trim().length > ASSISTANT_MAX_QUESTION_LENGTH) {
      setInputError(
        `Câu hỏi tối đa ${ASSISTANT_MAX_QUESTION_LENGTH} ký tự (hiện tại ${val.trim().length} ký tự).`,
      );
    } else if (inputError) {
      setInputError(null);
    }
    e.target.style.height = "auto";
    e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
  };

  const handleCopyMessage = (msg: AiChatMessage) => {
    let textToCopy = msg.answer || "";
    if (!textToCopy && msg.segments) {
      textToCopy = msg.segments.map((s) => s.text).join("");
    }
    if (msg.citations && msg.citations.length > 0) {
      textToCopy +=
        "\nNguồn: " +
        msg.citations
          .map((c, idx) => `[${idx + 1}] ${c.title} (phiên bản ${c.sourceVersion})`)
          .join(", ");
    }

    navigator.clipboard?.writeText(textToCopy.trim()).catch(() => {
      // fallback
    });

    setCopiedMsgId(msg.id);
    setTimeout(() => {
      setCopiedMsgId(null);
    }, 2000);
  };

  const handleFeedback = (msgId: string, type: "helpful" | "incorrect") => {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, feedback: type } : m)),
    );
  };

  const handleOpenCitation = (
    messageId: string,
    oneBasedIndex: number,
    citations?: readonly AiCitation[],
  ) => {
    if (!citations || oneBasedIndex < 1 || oneBasedIndex > citations.length) {
      return;
    }
    const citation = citations[oneBasedIndex - 1];
    setActiveCitation((prev) =>
      prev && prev.messageId === messageId && prev.index === oneBasedIndex
        ? null
        : { messageId, index: oneBasedIndex, citation },
    );

    if (!isApiMode) {
      const matchedMock = mockSources.find(
        (s) => s.id === citation.sourceId || s.number === oneBasedIndex,
      );
      if (matchedMock) {
        setSelectedSourceId(matchedMock.id);
      }
    }
  };

  const activeSourcesCount = mockSources.filter((s) => s.status === "active").length;

  return (
    <div className="assistant-view" data-testid="assistant-view">
      {/* Cột trái: Lịch sử */}
      <AssistantHistory
        isOpen={isHistoryDrawerOpen}
        onClose={() => setIsHistoryDrawerOpen(false)}
        historyItems={history}
        selectedId={selectedHistoryId}
        onSelectHistory={handleSelectHistory}
        onNewChat={handleNewChat}
      />

      {/* Cột giữa: Khung trò chuyện */}
      <main className="assistant-center">
        {/* Header cột giữa */}
        <div className="assistant-center-header">
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button
              type="button"
              className="assistant-btn-drawer-trigger assistant-history-trigger"
              onClick={() => setIsHistoryDrawerOpen(true)}
              aria-label="Mở lịch sử cuộc trò chuyện"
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
                <path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span>Lịch sử</span>
            </button>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div className="assistant-center-title">Trợ lý AI</div>
                {!isApiMode && (
                  <span className="badge" style={{ fontSize: 10 }}>
                    MẪU THỬ
                  </span>
                )}
              </div>
              <div className="assistant-center-subtitle">
                Trả lời từ nguồn quản trị đã chọn cho ứng dụng. Không tự thực hiện thao tác.
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            {apps.length > 0 && (
              <label className="assistant-app-select-label">
                <span>Hỏi trong ứng dụng</span>
                <select
                  className="assistant-app-select"
                  value={currentAppId}
                  onChange={(e) => handleAppChangeRequest(e.target.value)}
                  aria-label="Hỏi trong ứng dụng"
                  data-testid="assistant-app-select"
                >
                  {apps.map((app) => (
                    <option key={app.id} value={app.id}>
                      {app.version ? `${app.name} · v${app.version}` : app.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {/* Công tắc mô phỏng trạng thái — CHỈ hiển thị ở chế độ mẫu */}
            {!isApiMode && (
              <label className="assistant-app-select-label">
                <span>Mô phỏng (mẫu)</span>
                <select
                  className="assistant-app-select"
                  value={mockSimMode}
                  onChange={(e) => {
                    const nextMode = e.target.value as AiMockSimulationMode;
                    setMockSimMode(nextMode);
                    setIsDisabledForApp(false);
                  }}
                  aria-label="Mô phỏng trạng thái trợ lý"
                  data-testid="mock-ai-status-select"
                >
                  <option value="auto">Tự động (mẫu)</option>
                  <option value="answered">Trả lời có trích dẫn</option>
                  <option value="no_evidence">Không đủ bằng chứng</option>
                  <option value="disabled">Chưa bật (disabled)</option>
                  <option value="temporarily_unavailable">
                    Tạm lỗi (temporarily_unavailable)
                  </option>
                  <option value="version_unavailable">Chưa xuất bản (409)</option>
                </select>
              </label>
            )}

            {showMockSourcesPanel && (
              <button
                type="button"
                className="assistant-btn-drawer-trigger assistant-sources-trigger"
                onClick={() => setIsSourcesDrawerOpen(true)}
                aria-label={`Xem ${activeSourcesCount} nguồn`}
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
                  <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M4 4.5A2.5 2.5 0 0 1 6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15z" />
                </svg>
                <span>Nguồn ({activeSourcesCount})</span>
              </button>
            )}
          </div>
        </div>

        {/* Nội dung vùng tin nhắn */}
        <div
          className="assistant-center-messages"
          role="region"
          aria-label="Vùng tin nhắn trò chuyện"
        >
          <div
            className="assistant-messages-inner"
            aria-live="polite"
            aria-atomic="false"
          >
            {apps.length === 0 ? (
              <div className="assistant-state-box" data-testid="assistant-no-apps">
                <h2 className="assistant-state-title">
                  Chưa có ứng dụng nào sẵn sàng cho trợ lý
                </h2>
                <p className="assistant-state-desc">
                  Bạn cần có quyền truy cập ít nhất một ứng dụng đã xuất bản để đặt câu hỏi.
                </p>
                <Link href="/apps" className="assistant-btn-secondary">
                  Xem danh mục ứng dụng
                </Link>
              </div>
            ) : isMockAppWithoutSources ? (
              /* TRẠNG THÁI C (chế độ mẫu): Ứng dụng chưa có nguồn */
              <div className="assistant-state-box assistant-no-sources-box">
                <div
                  className="assistant-state-icon yellow"
                  aria-hidden="true"
                >
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M4 5a2 2 0 0 1 2-2h9l5 5v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
                    <path d="M14 3v5h5" />
                  </svg>
                </div>
                <h2 className="assistant-state-title">
                  Ứng dụng này chưa có nguồn cho trợ lý
                </h2>
                <p className="assistant-state-desc">
                  Trợ lý chỉ trả lời từ tài liệu được quản trị viên chọn, nên hiện chưa
                  hỏi được trong <strong>{currentApp?.name}</strong>.
                </p>

                <div className="assistant-no-sources-cards">
                  <div className="assistant-card-panel">
                    <div className="assistant-card-panel-title">
                      Nếu bạn là quản trị viên ứng dụng
                    </div>
                    <Link
                      href="/settings"
                      className="assistant-btn-primary"
                    >
                      Chọn nguồn cho trợ lý
                    </Link>
                  </div>

                  <div className="assistant-card-panel">
                    <div className="assistant-card-panel-title">Nếu không</div>
                    <div className="assistant-card-panel-desc">
                      Chuyển sang ứng dụng khác ở ô “Hỏi trong ứng dụng”, hoặc báo quản
                      trị viên.
                    </div>
                  </div>
                </div>
              </div>
            ) : messages.length === 0 ? (
              /* Màn bắt đầu */
              <div className="assistant-state-box assistant-start-screen">
                <div
                  className="assistant-state-icon teal"
                  aria-hidden="true"
                >
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M12 3l2.2 5.6L20 11l-5.8 2.4L12 19l-2.2-5.6L4 11l5.8-2.4z" />
                  </svg>
                </div>
                <h2 className="assistant-state-title">
                  Chào {userName}, bạn cần hỏi gì?
                </h2>
                <p className="assistant-state-desc">
                  Đang hỏi trong <strong>{currentApp?.name}</strong>.{" "}
                  {isApiMode
                    ? "Trợ lý chỉ trả lời khi có căn cứ từ nguồn bạn được phép xem."
                    : `Trợ lý dùng ${activeSourcesCount} nguồn MẪU THỬ và luôn ghi rõ nguồn.`}
                </p>

                <div className="assistant-start-suggestions">
                  <button
                    type="button"
                    className="assistant-start-suggestion-btn"
                    onClick={() => void handleSend("Yêu cầu mua trên 50 triệu cần ai duyệt?")}
                  >
                    Yêu cầu mua trên 50 triệu cần ai duyệt?
                  </button>
                  <button
                    type="button"
                    className="assistant-start-suggestion-btn"
                    onClick={() =>
                      void handleSend("Khi nào được nhập kho một yêu cầu mua?")
                    }
                  >
                    Khi nào được nhập kho một yêu cầu mua?
                  </button>
                  <button
                    type="button"
                    className="assistant-start-suggestion-btn"
                    onClick={() => void handleSend("Tồn kho được tính như thế nào?")}
                  >
                    Tồn kho được tính như thế nào?
                  </button>
                </div>
              </div>
            ) : (
              /* Danh sách tin nhắn */
              messages.map((m) => {
                if (m.role === "user") {
                  return (
                    <div
                      key={m.id}
                      className="assistant-bubble-user"
                      style={{ whiteSpace: "pre-line" }}
                    >
                      {m.question}
                    </div>
                  );
                }

                if (m.status === "error") {
                  return (
                    <div
                      key={m.id}
                      className="assistant-bubble-row"
                      data-testid="assistant-error-card"
                    >
                      <div className="assistant-avatar yellow" aria-hidden="true">
                        !
                      </div>
                      <div className="assistant-card-response warning" role="alert">
                        <div className="assistant-response-title-warning">
                          {m.errorMessage || "Không thể xử lý câu hỏi."}
                        </div>
                      </div>
                    </div>
                  );
                }

                if (m.status === "unavailable") {
                  const isDisabled = m.unavailableReason === "disabled";
                  return (
                    <div
                      key={m.id}
                      className="assistant-bubble-row"
                      data-testid={
                        isDisabled
                          ? "assistant-disabled-card"
                          : "assistant-temp-unavailable-card"
                      }
                    >
                      <div
                        className="assistant-avatar yellow"
                        aria-hidden="true"
                      >
                        !
                      </div>
                      <div className="assistant-card-response warning" role="status">
                        <div className="assistant-response-title-warning">
                          {isDisabled
                            ? "Trợ lý chưa bật cho ứng dụng này"
                            : "Tạm thời không trả lời được"}
                        </div>
                        <div style={{ marginTop: 4 }}>
                          {isDisabled
                            ? "Các ứng dụng, việc cần duyệt và hồ sơ vẫn hoạt động bình thường. Hãy liên hệ quản trị viên khi cần bật trợ lý."
                            : "Hệ thống trợ lý đang bận hoặc tạm gián đoạn. Bạn có thể thử gửi lại câu hỏi."}
                        </div>
                        {!isDisabled && m.retryable && m.retryQuestion && (
                          <div style={{ marginTop: 10 }}>
                            <button
                              type="button"
                              className="assistant-btn-primary"
                              onClick={() =>
                                void handleSend(m.retryQuestion, { isRetry: true })
                              }
                              disabled={isLoading}
                              data-testid="btn-retry-ask"
                            >
                              Thử lại
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }

                if (m.status === "no_evidence") {
                  return (
                    <div
                      key={m.id}
                      className="assistant-bubble-row"
                      data-testid="assistant-no-evidence-card"
                    >
                      <div
                        className="assistant-avatar yellow"
                        aria-hidden="true"
                      >
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <circle cx="12" cy="12" r="9" />
                          <path d="M12 7v6M12 16v.5" />
                        </svg>
                      </div>
                      <div className="assistant-card-response warning">
                        <div className="assistant-response-title-warning">
                          Chưa tìm thấy trong nguồn đang dùng
                        </div>
                        <div style={{ marginTop: 4 }}>
                          Mình không trả lời khi chưa có căn cứ. Bạn có thể hỏi cụ
                          thể hơn, hoặc nhờ quản trị viên ứng dụng thêm nguồn ở
                          Thiết kế ứng dụng → Trợ lý AI.
                        </div>
                      </div>
                    </div>
                  );
                }

                const messageCitations = m.citations || [];
                const activeForMsg =
                  activeCitation && activeCitation.messageId === m.id
                    ? activeCitation
                    : null;

                return (
                  <div
                    key={m.id}
                    className="assistant-bubble-row"
                    data-testid="assistant-answered-card"
                  >
                    <div
                      className="assistant-avatar teal"
                      aria-hidden="true"
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path d="M12 3l2.2 5.6L20 11l-5.8 2.4L12 19l-2.2-5.6L4 11l5.8-2.4z" />
                      </svg>
                    </div>
                    <div className="assistant-card-response">
                      {/* Render từng segment bằng chữ thường (giữ \n, tuyệt đối không HTML) + số nguồn [n] */}
                      <div
                        style={{ whiteSpace: "pre-line", lineHeight: 1.65 }}
                        data-testid="assistant-answer-segments"
                      >
                        {m.segments && m.segments.length > 0 ? (
                          m.segments.map((seg, segIdx) => (
                            <React.Fragment key={segIdx}>
                              <span>{seg.text}</span>{" "}
                              {seg.citationIndexes.map((citeIdx) => (
                                <button
                                  key={`${segIdx}-${citeIdx}`}
                                  type="button"
                                  className="assistant-cite-btn"
                                  onClick={() =>
                                    handleOpenCitation(
                                      m.id,
                                      citeIdx,
                                      messageCitations,
                                    )
                                  }
                                  aria-label={`Xem nguồn số ${citeIdx}`}
                                  data-testid={`cite-btn-${citeIdx}`}
                                >
                                  [{citeIdx}]
                                </button>
                              ))}
                            </React.Fragment>
                          ))
                        ) : (
                          <span>{m.answer || ""}</span>
                        )}
                      </div>

                      {/* Thẻ chi tiết nguồn khi bấm [n] */}
                      {activeForMsg && (
                        <div
                          className="info-banner"
                          role="region"
                          aria-label="Chi tiết nguồn trích dẫn"
                          style={{
                            marginTop: 10,
                            marginBottom: 4,
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start",
                            gap: 10,
                          }}
                          data-testid="citation-detail-card"
                        >
                          <div style={{ fontSize: 13 }}>
                            <div>
                              <strong>
                                [{activeForMsg.index}] {activeForMsg.citation.title}
                              </strong>
                            </div>
                            <div style={{ color: "var(--ws-muted)", marginTop: 2 }}>
                              {formatSourceKindVi(activeForMsg.citation.sourceKind)} · phiên bản{" "}
                              {activeForMsg.citation.sourceVersion} ·{" "}
                              {formatSourceTypeVi(activeForMsg.citation.sourceType)}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="button secondary"
                            style={{ padding: "2px 8px", height: "auto", fontSize: 12 }}
                            onClick={() => setActiveCitation(null)}
                            aria-label="Đóng thẻ nguồn"
                          >
                            Đóng
                          </button>
                        </div>
                      )}

                      {/* Hàng Nguồn: cuối câu trả lời */}
                      {messageCitations.length > 0 && (
                        <div
                          className="assistant-citations-row"
                          data-testid="assistant-citations-row"
                        >
                          <span className="assistant-citations-label">Nguồn:</span>
                          {messageCitations.map((c, idx) => {
                            const citeNumber = idx + 1;
                            const isSelected =
                              activeForMsg?.index === citeNumber;
                            return (
                              <button
                                key={`${c.sourceId}-${c.chunkRef}-${citeNumber}`}
                                type="button"
                                className={`assistant-citation-chip ${isSelected ? "selected" : ""}`}
                                onClick={() =>
                                  handleOpenCitation(
                                    m.id,
                                    citeNumber,
                                    messageCitations,
                                  )
                                }
                              >
                                <strong>[{citeNumber}]</strong> {c.title} · phiên bản{" "}
                                {c.sourceVersion}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Hàng nút hành động */}
                      <div className="assistant-actions-row">
                        <button
                          type="button"
                          className="assistant-action-btn"
                          onClick={() => handleCopyMessage(m)}
                          aria-label="Sao chép câu trả lời"
                        >
                          <span>
                            {copiedMsgId === m.id ? "Đã sao chép" : "Sao chép"}
                          </span>
                        </button>

                        <button
                          type="button"
                          className={`assistant-action-btn ${m.feedback === "helpful" ? "active" : ""}`}
                          onClick={() => handleFeedback(m.id, "helpful")}
                          aria-label="Hữu ích"
                        >
                          <span>Hữu ích</span>
                        </button>

                        <button
                          type="button"
                          className={`assistant-action-btn ${m.feedback === "incorrect" ? "active" : ""}`}
                          onClick={() => handleFeedback(m.id, "incorrect")}
                          aria-label="Chưa đúng"
                        >
                          <span>Chưa đúng</span>
                        </button>

                        {m.feedback === "helpful" && (
                          <span className="assistant-feedback-text">
                            Cảm ơn, đã ghi nhận.
                          </span>
                        )}
                        {m.feedback === "incorrect" && (
                          <span className="assistant-feedback-text">
                            Đã ghi nhận. Quản trị viên sẽ xem lại nguồn.
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}

            {/* Trạng thái đang tải */}
            {isLoading && (
              <div className="assistant-loading-box">
                <span className="assistant-loading-spinner" aria-hidden="true" />
                <span>Đang tìm trong nguồn của ứng dụng…</span>
                <button
                  type="button"
                  className="assistant-btn-stop"
                  onClick={handleStop}
                >
                  Dừng
                </button>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Khung nhập dính đáy */}
        <div className="assistant-center-input-wrap">
          <div className="assistant-input-inner">
            {/* Hàng câu gợi ý pill (chỉ khi có app, không disabled, không thiếu nguồn mock) */}
            {apps.length > 0 && !isMockAppWithoutSources && !isDisabledForApp && (
              <div className="assistant-prompt-pills">
                <button
                  type="button"
                  className="assistant-prompt-pill"
                  onClick={() => void handleSend("Nhập kho khi nào?")}
                >
                  Nhập kho khi nào?
                </button>
                <button
                  type="button"
                  className="assistant-prompt-pill"
                  onClick={() => void handleSend("Ai được sửa yêu cầu đã gửi?")}
                >
                  Ai được sửa yêu cầu đã gửi?
                </button>
                <button
                  type="button"
                  className="assistant-prompt-pill"
                  onClick={() => void handleSend("Tồn kho tính thế nào?")}
                >
                  Tồn kho tính thế nào?
                </button>
              </div>
            )}

            {/* Lỗi tại ô nhập (422 / rỗng / > 4000 ký tự) */}
            {inputError && (
              <div
                className="info-banner"
                role="alert"
                style={{
                  marginBottom: 8,
                  borderColor: "var(--ws-danger)",
                  color: "var(--ws-danger)",
                  fontSize: 12,
                }}
                data-testid="assistant-input-error"
              >
                {inputError}
              </div>
            )}

            {/* Khung nhập chính */}
            {isDisabledForApp ? (
              <div
                className="assistant-input-box locked"
                data-testid="assistant-input-locked"
              >
                <span style={{ flex: 1, fontSize: 14 }}>
                  Trợ lý chưa bật cho ứng dụng này
                </span>
              </div>
            ) : (
              <div className="assistant-input-box">
                <label
                  htmlFor="assistant-query-input"
                  className="sr-only"
                >
                  Câu hỏi cho trợ lý
                </label>
                <textarea
                  id="assistant-query-input"
                  ref={textareaRef}
                  rows={2}
                  placeholder={
                    currentApp
                      ? `Hỏi về quy chế, cách dùng ứng dụng ${currentApp.name}…`
                      : "Chọn ứng dụng để đặt câu hỏi…"
                  }
                  value={input}
                  onChange={handleTextareaInput}
                  onKeyDown={handleKeyDown}
                  disabled={
                    isLoading || apps.length === 0 || isMockAppWithoutSources
                  }
                  data-testid="assistant-query-input"
                />
                <button
                  type="button"
                  className={`assistant-btn-send ${input.trim() ? "has-text" : ""}`}
                  onClick={() => void handleSend()}
                  disabled={
                    isLoading || apps.length === 0 || isMockAppWithoutSources
                  }
                  aria-label="Gửi câu hỏi"
                  data-testid="assistant-send-btn"
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                </button>
              </div>
            )}

            <div className="assistant-input-hint">
              Enter để gửi · Shift + Enter để xuống dòng · Trợ lý có thể sai, hãy mở
              nguồn để đối chiếu.
            </div>
          </div>
        </div>
      </main>

      {/* Cột phải: Nguồn đang dùng — CHỈ hiện ở chế độ mẫu (ẩn ở chế độ API) */}
      {showMockSourcesPanel && (
        <AssistantSources
          isOpen={isSourcesDrawerOpen}
          onClose={() => setIsSourcesDrawerOpen(false)}
          sources={mockSources}
          selectedSourceId={selectedSourceId}
          onSelectSource={(id) => setSelectedSourceId(id)}
          canManageSources={canManageSources}
        />
      )}

      {/* Hộp thoại xác nhận đổi app */}
      <ConfirmDialog
        isOpen={isSwitchConfirmOpen}
        onClose={() => setIsSwitchConfirmOpen(false)}
        title="Đổi ứng dụng đang hỏi?"
        description="Hội thoại hiện tại và nguồn đối chiếu sẽ được làm mới theo ứng dụng mới."
      >
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 20 }}>
          <button
            type="button"
            className="button secondary"
            onClick={() => setIsSwitchConfirmOpen(false)}
          >
            Giữ lại
          </button>
          <button
            type="button"
            className="button primary"
            onClick={() => {
              if (pendingSwitchAppId) {
                executeAppSwitch(pendingSwitchAppId);
              }
            }}
          >
            Đổi ứng dụng
          </button>
        </div>
      </ConfirmDialog>
    </div>
  );
}
