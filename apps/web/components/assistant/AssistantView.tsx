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
import ConfirmDialog from "../common/ConfirmDialog";
import {
  askAction,
  createConversationAction,
  getConversationAction,
  listConversationsAction,
} from "../../lib/assistant/actions";
import {
  getAiSourceDetailAction,
  listAiSourcesAction,
} from "../../lib/ai-sources/actions";
import {
  clearAssistantSessionForApp,
  formatAiAnswerText,
  formatAiRoleLabelVi,
  formatSourceKindVi,
  formatSourceTypeVi,
  validateQuestionInput,
} from "../../lib/assistant/client";
import type {
  AiAppOption,
  AiChatMessage,
  AiCitation,
  AiConversationDetail,
  AiHistoryItem,
} from "../../lib/assistant/types";
import type {
  AiSourceDetail,
  AiSourceListItem,
} from "../../lib/ai-sources/types";
import { ASSISTANT_MAX_QUESTION_LENGTH } from "../../lib/assistant/types";

function sourceIndexStatusVi(
  sourceStatus: AiSourceListItem["status"] | undefined,
  jobStatus: NonNullable<AiSourceDetail["latestJob"]>["status"] | undefined,
): string {
  if (sourceStatus === "revoked") return "Nguồn đã thu hồi";
  if (sourceStatus === "pending") return "Nguồn đang chờ xử lý";
  switch (jobStatus) {
    case "queued":
      return "Chờ lập chỉ mục";
    case "running":
      return "Đang lập chỉ mục";
    case "succeeded":
      return "Đã lập chỉ mục";
    case "failed":
      return "Lập chỉ mục lỗi";
    case "cancelled":
      return "Đã hủy lập chỉ mục";
    default:
      return "Chưa có trạng thái lập chỉ mục";
  }
}

export interface AssistantViewProps {
  initialApps?: AiAppOption[];
  initialSelectedAppId?: string;
  initialHistory?: AiHistoryItem[];
  userName?: string;
}

function historyGroup(timestamp: string): AiHistoryItem["group"] {
  const age = Date.now() - new Date(timestamp).getTime();
  return age <= 7 * 24 * 60 * 60 * 1000 ? "today" : "past_7_days";
}

function toHistoryItem(
  conversation: {
    id: string;
    appId: string;
    title: string;
    updatedAt: string;
  },
  appName: string,
): AiHistoryItem {
  return {
    id: conversation.id,
    appId: conversation.appId,
    appName,
    title: conversation.title,
    timestamp: conversation.updatedAt,
    group: historyGroup(conversation.updatedAt),
  };
}

function toChatMessages(conversation: AiConversationDetail): AiChatMessage[] {
  return conversation.messages.map((message) => {
    if (message.role === "user") {
      return {
        id: message.id,
        role: "user",
        question: message.content,
      };
    }

    const response = message.response;
    if (response?.status === "answered") {
      return {
        id: message.id,
        role: "assistant",
        status: "answered",
        answer: response.answer,
        segments: response.segments,
        citations: response.citations,
      };
    }
    if (response?.status === "unavailable") {
      return {
        id: message.id,
        role: "assistant",
        status: "unavailable",
        unavailableReason: response.reason,
        retryable: response.retryable,
      };
    }
    return {
      id: message.id,
      role: "assistant",
      status: "no_evidence",
    };
  });
}

export default function AssistantView({
  initialApps,
  initialSelectedAppId,
  initialHistory,
  userName = "Dung",
}: AssistantViewProps) {
  const resolvedInitialApps = useMemo(() => initialApps ?? [], [initialApps]);
  const resolvedInitialHistory = useMemo(() => initialHistory ?? [], [initialHistory]);

  const [apps] = useState<AiAppOption[]>(resolvedInitialApps);
  const [currentAppId, setCurrentAppId] = useState<string>(
    initialSelectedAppId || resolvedInitialApps[0]?.id || "",
  );
  const [history, setHistory] = useState<AiHistoryItem[]>(resolvedInitialHistory);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);

  // Tin nhắn hiện tại nằm trong state của trang; bản ghi hội thoại được lưu qua API.
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Trạng thái disabled khóa ô nhập (không có nút Thử lại)
  const [isDisabledForApp, setIsDisabledForApp] = useState(false);

  // Thẻ chi tiết nguồn khi bấm số [n] hoặc chip nguồn
  const [activeCitation, setActiveCitation] = useState<{
    messageId: string;
    index: number;
    citation: AiCitation;
    detail?: AiSourceDetail | null;
    loading?: boolean;
    error?: string | null;
  } | null>(null);

  // Drawer states
  const [isHistoryDrawerOpen, setIsHistoryDrawerOpen] = useState(false);
  const [isSourcesDrawerOpen, setIsSourcesDrawerOpen] = useState(false);
  const [sources, setSources] = useState<AiSourceListItem[]>([]);
  const [isSourcesLoading, setIsSourcesLoading] = useState(false);
  const [sourcesError, setSourcesError] = useState<string | null>(null);
  const [sourcesAccessDenied, setSourcesAccessDenied] = useState(false);
  const [sourcesRefreshNonce, setSourcesRefreshNonce] = useState(0);
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [selectedSourceDetail, setSelectedSourceDetail] =
    useState<AiSourceDetail | null>(null);
  const [sourceDetailError, setSourceDetailError] = useState<string | null>(null);
  const [isSourceDetailLoading, setIsSourceDetailLoading] = useState(false);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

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
      setConversationId(null);
      setSelectedHistoryId(null);
      setActiveCitation(null);
      setInputError(null);
      setIsDisabledForApp(false);
      setSelectedSourceId(null);
      setSelectedSourceDetail(null);
      setSourceDetailError(null);
      setIsSourcesDrawerOpen(false);
    };
    window.addEventListener("digix:assistant-session-cleared", onCleared);
    return () => {
      window.removeEventListener("digix:assistant-session-cleared", onCleared);
    };
  }, []);

  const refreshHistory = async (appId: string = currentAppId) => {
    if (!appId) {
      setHistory([]);
      setIsHistoryLoading(false);
      return;
    }
    setIsHistoryLoading(true);
    setHistoryError(null);
    try {
      const result = await listConversationsAction(appId);
      if (!result.ok) {
        setHistoryError(result.error || "Không thể tải lịch sử.");
        return;
      }
      const appName = apps.find((app) => app.id === appId)?.name || "Ứng dụng";
      setHistory(result.data.map((item) => toHistoryItem(item, appName)));
    } catch {
      setHistoryError("Không thể tải lịch sử.");
    } finally {
      setIsHistoryLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    if (!currentAppId) {
      // The empty-app branch must clear the previous app's local session.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setHistory([]);
      setHistoryError(null);
      setIsHistoryLoading(false);
      return () => {
        cancelled = true;
      };
    }
    setIsHistoryLoading(true);
    setHistoryError(null);
    void listConversationsAction(currentAppId)
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setHistoryError(result.error || "Không thể tải lịch sử.");
          return;
        }
        const appName =
          apps.find((app) => app.id === currentAppId)?.name || "Ứng dụng";
        setHistory(result.data.map((item) => toHistoryItem(item, appName)));
      })
      .catch(() => {
        if (!cancelled) setHistoryError("Không thể tải lịch sử.");
      })
      .finally(() => {
        if (!cancelled) setIsHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apps, currentAppId]);

  useEffect(() => {
    let cancelled = false;
    // Reset source selection when the active application changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedSourceId(null);
    setSelectedSourceDetail(null);
    setSourceDetailError(null);
    if (!currentAppId) {
      setSources([]);
      setSourcesError(null);
      setSourcesAccessDenied(false);
      setIsSourcesLoading(false);
      return () => {
        cancelled = true;
      };
    }
    setIsSourcesLoading(true);
    setSourcesError(null);
    setSourcesAccessDenied(false);
    void listAiSourcesAction(currentAppId)
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setSources([]);
          if (result.status === 403) {
            setSourcesAccessDenied(true);
            setSourcesError(null);
            return;
          }
          setSourcesError(result.error || "Không thể tải danh sách nguồn.");
          return;
        }
        setSources((result.data ?? []).filter((source) => source.status !== "revoked"));
      })
      .catch(() => {
        if (!cancelled) setSourcesError("Không thể tải danh sách nguồn.");
      })
      .finally(() => {
        if (!cancelled) setIsSourcesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentAppId, sourcesRefreshNonce]);

  const currentApp = apps.find((a) => a.id === currentAppId) || apps[0];

  const handleSelectHistory = async (item: AiHistoryItem) => {
    setHistoryError(null);
    const result = await getConversationAction(item.appId, item.id);
    if (!result.ok) {
      setHistoryError(result.error || "Không thể tải cuộc trò chuyện.");
      return;
    }

    if (item.appId !== currentAppId) {
      setCurrentAppId(item.appId);
      setActiveCitation(null);
      setInput("");
      setInputError(null);
      setSelectedSourceId(null);
      setSelectedSourceDetail(null);
      setSourceDetailError(null);
      setIsSourcesDrawerOpen(false);
      setIsSwitchConfirmOpen(false);
      setPendingSwitchAppId(null);
    }

    setSelectedHistoryId(item.id);
    setConversationId(result.data.id);
    setMessages(toChatMessages(result.data));
    setIsDisabledForApp(false);
  };

  const handleNewChat = () => {
    setMessages([]);
    setConversationId(null);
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
    setConversationId(null);
    setSelectedHistoryId(null);
    setActiveCitation(null);
    setInput("");
    setInputError(null);
    setIsDisabledForApp(false);
    setSelectedSourceId(null);
    setSelectedSourceDetail(null);
    setSourceDetailError(null);
    setIsSourcesDrawerOpen(false);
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
      let activeConversationId = conversationId || undefined;
      if (!activeConversationId && !options?.isRetry) {
        const created = await createConversationAction(currentAppId, textToSend.slice(0, 120));
        if (created.ok) {
          activeConversationId = created.data.id;
          setConversationId(created.data.id);
        }
      }

      const result = await askAction(currentAppId, textToSend, activeConversationId);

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
      if (res.conversationId) {
        setConversationId(res.conversationId);
      }
      void refreshHistory(currentAppId);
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

    navigator.clipboard?.writeText(formatAiAnswerText(textToCopy.trim())).catch(() => {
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

  const handleOpenCitation = async (
    messageId: string,
    oneBasedIndex: number,
    citations?: readonly AiCitation[],
  ) => {
    if (!citations || oneBasedIndex < 1 || oneBasedIndex > citations.length) {
      return;
    }
    const citation = citations[oneBasedIndex - 1];
    const isOpen = activeCitation?.messageId === messageId && activeCitation.index === oneBasedIndex;
    if (isOpen) {
      setActiveCitation(null);
      return;
    }

    const canLoadDetail = citation.sourceKind === "file" || citation.sourceKind === "published_config";
    setActiveCitation({
      messageId,
      index: oneBasedIndex,
      citation,
      loading: canLoadDetail,
      detail: null,
      error: null,
    });

    if (!canLoadDetail) return;

    const result = await getAiSourceDetailAction(citation.appId || currentAppId, citation.sourceId);
    setActiveCitation((prev) => {
      if (!prev || prev.messageId !== messageId || prev.index !== oneBasedIndex) return prev;
      if (result.ok && result.data) {
        return { ...prev, detail: result.data, loading: false };
      }
      return { ...prev, loading: false, error: result.error || "Không thể tải chi tiết nguồn." };
    });
  };

  const handleSelectSource = async (source: AiSourceListItem) => {
    if (selectedSourceId === source.sourceId && selectedSourceDetail) {
      setSelectedSourceId(null);
      setSelectedSourceDetail(null);
      setSourceDetailError(null);
      return;
    }

    const requestedAppId = currentAppId;
    setSelectedSourceId(source.sourceId);
    setSelectedSourceDetail(null);
    setSourceDetailError(null);
    setIsSourceDetailLoading(true);
    try {
      const result = await getAiSourceDetailAction(
        requestedAppId,
        source.sourceId,
      );
      if (currentAppId !== requestedAppId) return;
      if (result.ok && result.data) {
        setSelectedSourceDetail(result.data);
      } else {
        setSourceDetailError(result.error || "Không thể tải chi tiết nguồn.");
      }
    } catch {
      if (currentAppId === requestedAppId) {
        setSourceDetailError("Không thể tải chi tiết nguồn.");
      }
    } finally {
      if (currentAppId === requestedAppId) setIsSourceDetailLoading(false);
    }
  };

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
        isLoading={isHistoryLoading}
        error={historyError}
        onRetry={() => void refreshHistory(currentAppId)}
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
            <button
              type="button"
              className="assistant-btn-drawer-trigger assistant-sources-trigger"
              onClick={() => setIsSourcesDrawerOpen(true)}
              aria-label="Mở nguồn AI"
              data-testid="assistant-sources-trigger"
            >
              <span>Nguồn</span>
            </button>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div className="assistant-center-title">Trợ lý AI</div>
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
                  Trợ lý chỉ trả lời khi có căn cứ từ nguồn bạn được phép xem.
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
                          Chưa tìm thấy thông tin phù hợp
                        </div>
                        <div style={{ marginTop: 4 }}>
                          Chưa tìm thấy thông tin trong các nguồn bạn được phép đọc. Hãy thử hỏi
                          cụ thể hơn hoặc liên hệ quản trị viên để bổ sung nguồn phù hợp.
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
                              <span>{formatAiAnswerText(seg.text)}</span>{" "}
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
                          <span>{formatAiAnswerText(m.answer || "")}</span>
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
                            <div style={{ color: "var(--ws-muted)", marginTop: 2 }}>
                              Trạng thái nguồn: {sourceIndexStatusVi(
                                activeForMsg.detail?.status,
                                activeForMsg.detail?.latestJob?.status,
                              )}
                            </div>
                            {activeForMsg.loading && (
                              <div style={{ color: "var(--ws-muted)", marginTop: 2 }}>
                                Đang tải chi tiết chunk...
                              </div>
                            )}
                            {activeForMsg.error && (
                              <div style={{ color: "var(--ws-danger)", marginTop: 2 }}>
                                {activeForMsg.error}
                              </div>
                            )}
                            {activeForMsg.citation.sourceKind === "runtime_data" && (
                              <div style={{ color: "var(--ws-muted)", marginTop: 2 }}>
                                Nguồn dữ liệu nghiệp vụ trực tiếp, không qua job lập chỉ mục.
                                <br />Mã tham chiếu: {activeForMsg.citation.chunkRef}
                              </div>
                            )}
                            {activeForMsg.detail && (
                              <div style={{ marginTop: 8 }} data-testid="citation-chunk-detail">
                                {(() => {
                                  const chunk = activeForMsg.detail.chunks.find(
                                    (item) => item.id === activeForMsg.citation.chunkRef,
                                  );
                                  return (
                                    <>
                                      <strong>Chunk {chunk?.ordinal ?? "?"}</strong>
                                      {chunk?.preview ? (
                                        <div style={{ marginTop: 4, whiteSpace: "pre-wrap" }}>
                                          {chunk.preview}
                                        </div>
                                      ) : (
                                        <div style={{ color: "var(--ws-muted)", marginTop: 4 }}>
                                          Không tìm thấy nội dung chunk này trong nguồn hiện tại.
                                        </div>
                                      )}
                                    </>
                                  );
                                })()}
                              </div>
                            )}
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
            {/* Hàng câu gợi ý pill (chỉ khi có app và không disabled) */}
            {apps.length > 0 && !isDisabledForApp && (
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
                    isLoading || apps.length === 0
                  }
                  data-testid="assistant-query-input"
                />
                <button
                  type="button"
                  className={`assistant-btn-send ${input.trim() ? "has-text" : ""}`}
                  onClick={() => void handleSend()}
                  disabled={
                    isLoading || apps.length === 0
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

      {isSourcesDrawerOpen && (
        <div
          className="assistant-drawer-scrim assistant-sources-scrim"
          aria-hidden="true"
          onClick={() => setIsSourcesDrawerOpen(false)}
        />
      )}
      <aside
        className={`assistant-sidebar-right ${isSourcesDrawerOpen ? "drawer-open" : ""}`}
        aria-label="Nguồn AI"
        data-testid="assistant-sources-sidebar"
      >
        <div className="assistant-sidebar-header-mobile">
          <span style={{ fontWeight: 600, fontSize: 14 }}>Nguồn AI</span>
          <button
            type="button"
            className="assistant-drawer-close"
            onClick={() => setIsSourcesDrawerOpen(false)}
            aria-label="Đóng nguồn AI"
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
        <div className="assistant-sources-header">
          <div>
            <h2 className="assistant-sidebar-title">Nguồn đang dùng</h2>
            <p className="assistant-sidebar-subtitle">
              Nguồn được phép đọc cho ứng dụng hiện tại.
            </p>
          </div>
        </div>
        <div className="assistant-sources-list">
          {isSourcesLoading ? (
            <div className="assistant-sources-state" data-testid="assistant-sources-loading">
              Đang tải danh sách nguồn…
            </div>
          ) : sourcesError ? (
            <div className="assistant-sources-state error" data-testid="assistant-sources-error">
              <span>{sourcesError}</span>
              <button type="button" onClick={() => setSourcesRefreshNonce((value) => value + 1)}>
                Thử lại
              </button>
            </div>
          ) : sources.length === 0 ? (
            <div className="assistant-sources-state" data-testid="assistant-sources-empty">
              {sourcesAccessDenied
                ? "Bạn không có quyền xem nguồn của ứng dụng này."
                : "Chưa có nguồn nào phù hợp với quyền đọc hiện tại của bạn."}
            </div>
          ) : (
            sources.map((source) => (
              <React.Fragment key={source.sourceId}>
                <button
                  type="button"
                  data-testid={`assistant-source-${source.sourceId}`}
                  className={`assistant-source-card ${selectedSourceId === source.sourceId ? "selected" : ""}`}
                  onClick={() => void handleSelectSource(source)}
                >
                  <div className="assistant-source-card-title">
                    {formatSourceKindVi(source.kind)} · phiên bản {source.version}
                  </div>
                  <div className="assistant-source-card-meta">
                    revision {source.authRevision}
                  </div>
                  <div className="assistant-source-card-status">
                    {sourceIndexStatusVi(source.status, source.latestJob?.status)}
                  </div>
                  <div className="assistant-source-card-role">
                    {source.readerRoles?.length
                      ? `Vai trò đọc: ${source.readerRoles
                          .map((role) => formatAiRoleLabelVi(role.name || role.code))
                          .join(", ")}`
                      : "Phạm vi: nguồn nội bộ của ứng dụng"}
                  </div>
                </button>
                {selectedSourceId === source.sourceId && isSourceDetailLoading ? (
                  <div
                    className="assistant-source-detail"
                    data-testid={`assistant-source-detail-loading-${source.sourceId}`}
                  >
                    Đang tải chi tiết nguồn…
                  </div>
                ) : null}
                {selectedSourceId === source.sourceId && sourceDetailError ? (
                  <div
                    className="assistant-source-detail error"
                    data-testid={`assistant-source-detail-error-${source.sourceId}`}
                  >
                    <span>{sourceDetailError}</span>
                    <button type="button" onClick={() => void handleSelectSource(source)}>
                      Thử lại
                    </button>
                  </div>
                ) : null}
                {selectedSourceId === source.sourceId && selectedSourceDetail ? (
                  <div
                    className="assistant-source-detail"
                    data-testid={`assistant-source-detail-${source.sourceId}`}
                  >
                    <div className="assistant-source-detail-title">
                      {formatSourceKindVi(selectedSourceDetail.kind)} · phiên bản {selectedSourceDetail.version}
                    </div>
                    <div className="assistant-source-detail-meta">
                      {selectedSourceDetail.chunkCount} đoạn nội dung được lập chỉ mục.
                    </div>
                    {selectedSourceDetail.chunks.map((chunk) => (
                      <div className="assistant-source-chunk" key={chunk.id}>
                        <div className="assistant-source-chunk-title">Đoạn {chunk.ordinal}</div>
                        <div className="assistant-source-chunk-content">{chunk.preview}</div>
                      </div>
                    ))}
                  </div>
                ) : null}
              </React.Fragment>
            ))
          )}
        </div>
        <div className="assistant-sources-footer">
          <Link href={`/builder/${currentAppId}`} className="assistant-link-manage">
            Quản lý nguồn trong Builder
          </Link>
          <span className="assistant-link-manage-hint">
            Chỉ hiển thị nguồn còn quyền đọc hiện tại.
          </span>
        </div>
      </aside>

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
