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

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import Link from "next/link";
import { notifyEmployeeRecordsChanged } from "@/lib/employees/records-changed";
import AssistantHistory from "./AssistantHistory";
import ConfirmDialog from "../common/ConfirmDialog";
import {
  askAction,
  createConversationAction,
  getConversationAction,
  getAiPolicyAction,
  listConversationsAction,
  proposeAiAction,
  getAiAction,
  confirmAiAction,
  cancelAiAction,
} from "../../lib/assistant/actions";
import {
  classifyClientAiIntent,
  aiWriteToolLabelVi,
  aiWriteToolMissingFieldsHint,
  aiWriteToolRequiresSecondApprover,
} from "../../lib/assistant/intent";
import {
  diffMarker,
  formatAssistantFieldDisplayValue,
  formatPreviewValue,
  getAssistantFieldLabelVi,
} from "../../lib/assistant/field-labels";
import {
  getAiSourceDetailAction,
  listAiSourcesAction,
} from "../../lib/ai-sources/actions";
import {
  clearAssistantSessionForApp,
  conversationToChatMessages,
  conversationToHistoryItem,
  formatAiRoleLabelVi,
  formatSourceKindVi,
  formatSourceTypeVi,
  formatAiAnswerText,
  validateQuestionInput,
} from "../../lib/assistant/client";
import type {
  AiActionProposalView,
  AiAppOption,
  AiChatActionProposal,
  AiChatActionProposalStatus,
  AiChatMessage,
  AiCitation,
  AiHistoryItem,
  AiTenantPolicy,
} from "../../lib/assistant/types";
import type {
  AiSourceDetail,
  AiSourceListItem,
} from "../../lib/ai-sources/types";
import { ASSISTANT_MAX_QUESTION_LENGTH } from "../../lib/assistant/types";
import { getAssistantPromptSuggestions } from "../../lib/assistant/prompt-suggestions";
import { uploadEmployeeImportAction } from "../../lib/employees/import-actions";
import EmployeeImportReview from "../employees/EmployeeImportReview";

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

function confirmButtonLabel(operation: string): string {
  switch (operation) {
    case "create":
      return "Xác nhận tạo";
    case "update":
      return "Xác nhận sửa";
    case "delete":
      return "Xác nhận xóa";
    case "receive":
      return "Xác nhận nhập kho";
    default:
      return "Xác nhận";
  }
}

/** True when the proposal TTL (15 minutes) has passed. */
function isProposalExpired(expiresAt: string): boolean {
  return new Date(expiresAt).getTime() <= Date.now();
}

/** Thông báo dùng chung khi bản xem trước đã hết hạn (TTL 15 phút). */
const EXPIRED_PROPOSAL_MESSAGE =
  "Bản xem trước đã hết hạn. Vui lòng gửi lại yêu cầu.";

/** Thông báo dùng chung khi thẻ bị thay thế bởi bản xem trước mới hơn. */
const SUPERSEDED_PROPOSAL_MESSAGE = "Đã thay bằng bản xem trước mới hơn.";

/** Dòng trạng thái hiển thị trong thẻ đề xuất sau khi nó không còn chờ xác nhận. */
function proposalStatusText(
  status: AiChatActionProposalStatus,
  resultMessage?: string,
): string | null {
  switch (status) {
    case "pending":
      return null;
    case "confirmed":
      return resultMessage ?? "Đã xác nhận và thực hiện xong.";
    case "pending_approval":
      return (
        resultMessage ??
        "Đã gửi đề xuất chờ phê duyệt cấp 2. Người phê duyệt phải khác người tạo."
      );
    case "cancelled":
      return resultMessage ?? "Đã huỷ bản xem trước này.";
    case "expired":
      return EXPIRED_PROPOSAL_MESSAGE;
    case "failed":
      return resultMessage ?? "Không thể thực hiện thao tác.";
    case "superseded":
      return SUPERSEDED_PROPOSAL_MESSAGE;
    default:
      return null;
  }
}

/**
 * Ép giá trị người dùng vừa sửa (chuỗi thô từ ô nhập) về đúng kiểu của
 * giá trị gốc. Chuỗi rỗng sau khi trim luôn là lỗi: trường bắt buộc
 * không được để trống.
 */
function coerceEditedValue(
  raw: string,
  original: unknown,
): { ok: true; value: unknown } | { ok: false; error: string } {
  if (typeof original === "number") {
    if (!raw.trim() || !Number.isFinite(Number(raw))) {
      return { ok: false, error: "phải là số" };
    }
    return { ok: true, value: Number(raw) };
  }
  if (typeof original === "boolean") {
    if (raw !== "true" && raw !== "false") {
      return { ok: false, error: "phải là đúng hoặc sai" };
    }
    return { ok: true, value: raw === "true" };
  }
  if (!raw.trim()) {
    return { ok: false, error: "không được để trống" };
  }
  return { ok: true, value: raw.trim() };
}

/** Giá trị hiển thị của một trường sau khi áp dụng chỉnh sửa (nếu có). */
function effectiveAfterValue(
  attachment: AiChatActionProposal,
  field: string,
  original: unknown,
): unknown {
  const raw = attachment.editedValues?.[field];
  if (raw === undefined) return original;
  const coerced = coerceEditedValue(raw, original);
  return coerced.ok ? coerced.value : raw;
}

/**
 * Các trường tạo nên payload của plan gốc (plan model gửi) — đây mới là
 * những gì server chấp nhận khi re-propose (validateAiWritePlan).
 * - Mặc định: các trường trong preview.diff mà payload có (create /
 *   update thường: diff chính là các trường của plan; soft_delete có
 *   thêm trường giả "deleted" không nằm trong payload nên bị loại).
 * - employees.update là ngoại lệ: payload server lưu là toàn bộ body đã
 *   gộp từ bản ghi hiện tại (maybeMergeEmployeePlan), còn plan gốc chỉ
 *   có workEmail/workPhone (Decision 7: chỉ liên hệ). Gửi lại toàn bộ
 *   body sẽ bị server từ chối vì field lạ.
 */
function planPayloadFields(proposal: AiActionProposalView): string[] {
  if (proposal.tool === "employees.update") {
    return ["workEmail", "workPhone"].filter(
      (field) => field in proposal.payload,
    );
  }
  return proposal.preview.diff
    .map((entry) => entry.field)
    .filter((field) => field in proposal.payload);
}

/** Giá trị gốc của một trường: ưu tiên after trong preview, rồi payload. */
function originalValue(attachment: AiChatActionProposal, field: string): unknown {
  return (
    attachment.proposal.preview.after[field] ?? attachment.proposal.payload[field]
  );
}

/**
 * Một trường sửa được khi nó thuộc plan gốc và có giá trị gốc là scalar
 * (string/number/boolean) hoặc null (trường chưa có giá trị — sửa bằng
 * cách nhập chuỗi mới). Giá trị object/array không có ô nhập phù hợp
 * nên chỉ hiển thị. Các trường trong preview.after mà plan không chạm
 * tới (giá trị giữ nguyên từ bản ghi) cũng chỉ hiển thị: sửa chúng sẽ
 * lặng lẽ mở rộng phạm vi của đề xuất.
 */
function isEditableField(attachment: AiChatActionProposal, field: string): boolean {
  if (!planPayloadFields(attachment.proposal).includes(field)) return false;
  const original = originalValue(attachment, field);
  return (
    original === null ||
    typeof original === "string" ||
    typeof original === "number" ||
    typeof original === "boolean"
  );
}

/**
 * Kiểm tra các trường người dùng đã sửa. Trả về thông báo lỗi đầu tiên,
 * hoặc null khi mọi giá trị sửa đều hợp lệ. Chỉ kiểm tra các trường
 * thuộc plan gốc — các trường chỉ hiển thị không sửa được.
 */
function validateEditedValues(attachment: AiChatActionProposal): string | null {
  const fields = new Set(planPayloadFields(attachment.proposal));
  for (const [field, raw] of Object.entries(attachment.editedValues ?? {})) {
    if (!fields.has(field)) continue;
    const coerced = coerceEditedValue(raw, originalValue(attachment, field));
    if (!coerced.ok) {
      return `Trường ${getAssistantFieldLabelVi(field)} ${coerced.error}.`;
    }
  }
  return null;
}

/**
 * Payload mới để tạo lại đề xuất từ các trường đã sửa. Chỉ các trường
 * thuộc plan gốc mới được gửi, để server không nhận field lạ (đặc biệt
 * là employees.update: chỉ workEmail/workPhone, không phải toàn bộ
 * body đã gộp).
 */
function buildEditedPayload(
  attachment: AiChatActionProposal,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const field of planPayloadFields(attachment.proposal)) {
    const raw = attachment.editedValues?.[field];
    if (raw === undefined) {
      payload[field] = attachment.proposal.payload[field];
      continue;
    }
    const coerced = coerceEditedValue(raw, originalValue(attachment, field));
    if (coerced.ok) payload[field] = coerced.value;
  }
  return payload;
}

/** Có trường nào trong thẻ đã bị sửa so với bản đề xuất gốc không. */
function hasEditedValues(attachment: AiChatActionProposal): boolean {
  const fields = new Set(planPayloadFields(attachment.proposal));
  const edited = attachment.editedValues ?? {};
  return Object.keys(edited).some((field) => {
    if (!fields.has(field)) return false;
    const original = originalValue(attachment, field);
    const coerced = coerceEditedValue(edited[field], original);
    return coerced.ok && coerced.value !== original;
  });
}

export interface AssistantViewProps {
  initialApps?: AiAppOption[];
  initialSelectedAppId?: string;
  lockedAppId?: string;
  initialHistory?: AiHistoryItem[];
  userName?: string;
}

export default function AssistantView({
  initialApps,
  initialSelectedAppId,
  lockedAppId,
  initialHistory,
  userName = "bạn",
}: AssistantViewProps) {
  const isAppLocked = Boolean(lockedAppId);
  const resolvedInitialApps = useMemo(() => initialApps ?? [], [initialApps]);
  const resolvedInitialHistory = useMemo(() => initialHistory ?? [], [initialHistory]);

  const [apps] = useState<AiAppOption[]>(resolvedInitialApps);
  const [selectedAppId, setSelectedAppId] = useState<string>(
    lockedAppId || initialSelectedAppId || resolvedInitialApps[0]?.id || "",
  );
  const currentAppId = lockedAppId || selectedAppId;
  const [history, setHistory] = useState<AiHistoryItem[]>(resolvedInitialHistory);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);

  // Hội thoại trong bộ nhớ RAM (không bao giờ lưu câu hỏi vào localStorage)
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  // Tin nhắn đề xuất đang bận xác nhận / tạo lại (nếu có).
  const [busyProposalMessageId, setBusyProposalMessageId] = useState<string | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const importBusyRef = useRef(false);
  const [attachedImport, setAttachedImport] = useState<{ appId: string; file: File } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importDialog, setImportDialog] = useState<{ appId: string; id: string } | null>(null);
  const closeImportDialog = useCallback(() => setImportDialog(null), []);
  const currentImport = attachedImport?.appId === currentAppId ? attachedImport : null;
  const [isLoading, setIsLoading] = useState(false);
  const [isConversationLoading, setIsConversationLoading] = useState(false);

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
  const [isHistoryCollapsed, setIsHistoryCollapsed] = useState(false);
  const [activeNav, setActiveNav] = useState<"history" | "sources">("history");
  const historyCollapsedBeforeSourcesRef = useRef<boolean | null>(null);
  const [isSourcesDrawerOpen, setIsSourcesDrawerOpen] = useState(false);
  const [isSourcesCollapsed, setIsSourcesCollapsed] = useState(true);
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
  const [egressPolicy, setEgressPolicy] = useState<AiTenantPolicy | null>(null);
  const [egressPolicyAppId, setEgressPolicyAppId] = useState<string | null>(null);

  // App switch confirmation
  const [pendingSwitchAppId, setPendingSwitchAppId] = useState<string | null>(null);
  const [isSwitchConfirmOpen, setIsSwitchConfirmOpen] = useState(false);

  // Copy feedback tracking
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const abortRef = useRef<boolean>(false);
  const msgSeqRef = useRef<number>(10);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const importFileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const last = messages[messages.length - 1];
    if (last?.actionProposal && messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
  }, [messages]);

  const refreshHistory = useCallback(
    async (appId: string) => {
      if (!appId) return;
      setHistoryLoading(true);
      setHistoryError(null);
      try {
        const result = await listConversationsAction(appId);
        if (!result.ok) {
          setHistoryError(result.error);
          return;
        }
        const appName = apps.find((app) => app.id === appId)?.name || "Ứng dụng";
        setHistory(
          result.data.map((conversation) =>
            conversationToHistoryItem(conversation, appName),
          ),
        );
      } catch {
        setHistoryError("Không thể tải lịch sử trò chuyện.");
      } finally {
        setHistoryLoading(false);
      }
    },
    [apps],
  );

  useEffect(() => {
    if (!currentAppId) return;
    void Promise.resolve().then(() => {
      void refreshHistory(currentAppId);
    });
  }, [currentAppId, refreshHistory]);

  useEffect(() => {
    if (!currentAppId) return;
    let cancelled = false;
    void listAiSourcesAction(currentAppId)
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setSources([]);
          setSourcesAccessDenied(result.status === 403);
          setSourcesError(
            result.status === 403
              ? null
              : result.error || "Không thể tải danh sách nguồn.",
          );
          return;
        }
        setSources((result.data ?? []).filter((source) => source.status !== "revoked"));
        setSourcesAccessDenied(false);
        setSourcesError(null);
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

  useEffect(() => {
    if (!currentAppId) {
      return;
    }
    let cancelled = false;
    void getAiPolicyAction(currentAppId).then((result) => {
      if (!cancelled) {
        setEgressPolicy(result.ok ? result.data : null);
        setEgressPolicyAppId(currentAppId);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [currentAppId]);

  // Lắng nghe sự kiện đổi app từ AppSelect (F07) để xóa hội thoại
  useEffect(() => {
    const onCleared = () => {
      setMessages([]);
      setSelectedHistoryId(null);
      setConversationId(null);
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

  const prevLockedAppIdRef = useRef<string | undefined>(lockedAppId);

  // Khi đổi app ở chế độ khoá app (chuyển trang /app/<appId>/tro-ly), làm mới hội thoại theo app mới
  useEffect(() => {
    if (!lockedAppId) return;
    const prev = prevLockedAppIdRef.current;
    if (prev && prev !== lockedAppId) {
      clearAssistantSessionForApp(prev);
      setMessages([]);
      setSelectedHistoryId(null);
      setConversationId(null);
      setHistory([]);
      setHistoryError(null);
      setActiveCitation(null);
      setInput("");
      setInputError(null);
      setIsDisabledForApp(false);
    }
    prevLockedAppIdRef.current = lockedAppId;
  }, [lockedAppId]);

  const currentApp = apps.find((a) => a.id === currentAppId) || apps[0];
  const promptSuggestions = useMemo(
    () => getAssistantPromptSuggestions(currentApp),
    [currentApp],
  );

  const restoreHistoryAfterSources = useCallback(() => {
    const previousCollapsed = historyCollapsedBeforeSourcesRef.current;
    historyCollapsedBeforeSourcesRef.current = null;
    setIsSourcesDrawerOpen(false);
    setIsSourcesCollapsed(true);
    setActiveNav("history");
    setIsHistoryCollapsed(previousCollapsed ?? false);
  }, []);

  const handleSelectHistory = (item: AiHistoryItem) => {
    if (importBusyRef.current) return;
    setSelectedHistoryId(item.id);
    setMessages([]);
    setHistoryError(null);
    if (!isAppLocked && item.appId !== currentAppId) {
      executeAppSwitch(item.appId);
    }
    setIsConversationLoading(true);
    void getConversationAction(item.appId, item.id)
      .then((result) => {
        if (!result.ok) {
          setHistoryError(result.error);
          return;
        }
        setConversationId(result.data.id);
        setMessages(conversationToChatMessages(result.data));
        setActiveCitation(null);
        setInputError(null);
        setIsDisabledForApp(false);
      })
      .catch(() => {
        setHistoryError("Không thể mở cuộc trò chuyện.");
      })
      .finally(() => {
        setIsConversationLoading(false);
      });
  };

  const handleNewChat = () => {
    if (importBusyRef.current) return;
    setMessages([]);
    setSelectedHistoryId(null);
    setConversationId(null);
    setHistoryError(null);
    setActiveCitation(null);
    setInput("");
    setInputError(null);
    setIsDisabledForApp(false);
    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  };

  const handleAppChangeRequest = (newAppId: string) => {
    if (importBusyRef.current) return;
    if (isAppLocked || newAppId === currentAppId) return;

    if (messages.length > 0) {
      setPendingSwitchAppId(newAppId);
      setIsSwitchConfirmOpen(true);
    } else {
      executeAppSwitch(newAppId);
    }
  };

  const executeAppSwitch = (newAppId: string) => {
    if (importBusyRef.current) return;
    clearAssistantSessionForApp(currentAppId);
    setSelectedAppId(newAppId);
    setMessages([]);
    setSelectedHistoryId(null);
    setConversationId(null);
    setActiveCitation(null);
    setInput("");
    setInputError(null);
    setIsDisabledForApp(false);
    setIsSwitchConfirmOpen(false);
    setPendingSwitchAppId(null);
  };

  const handleSend = async (
    questionText?: string,
    options?: {
      isRetry?: boolean;
      skipUserMessage?: boolean;
      conversationIdOverride?: string;
    },
  ) => {
    if (isLoading || isConversationLoading || isDisabledForApp || !currentAppId) return;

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

    if (!options?.isRetry && !options?.skipUserMessage) {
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
      let activeConversationId =
        options?.conversationIdOverride ?? conversationId;
      if (!activeConversationId) {
        const created = await createConversationAction(
          currentAppId,
          textToSend.slice(0, 200),
        );
        if (!created.ok) {
          if (!options?.isRetry) {
            setMessages((prev) => prev.filter((m) => m.id !== userMsgId));
          }
          setInputError(created.error);
          return;
        }
        activeConversationId = created.data.id;
        setConversationId(activeConversationId);
      }

      const result = await askAction(
        currentAppId,
        textToSend,
        activeConversationId,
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
      if (res.conversationId) {
        setConversationId(res.conversationId);
      }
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
      void refreshHistory(currentAppId);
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

  /** Thêm một tin nhắn trợ lý vào cuối đoạn chat (RAM, theo phiên). */
  const appendAssistantMessage = (message: Omit<AiChatMessage, "id">) => {
    msgSeqRef.current += 1;
    const id = `asst-${msgSeqRef.current}`;
    setMessages((prev) => [...prev, { ...message, id }]);
    return id;
  };

  /**
   * Cập nhật phần đề xuất gắn trên một tin nhắn chat. `patch` là một
   * phần của attachment, hoặc một hàm nhận attachment hiện tại và trả
   * về phần cần cập nhật (dùng khi patch phụ thuộc vào giá trị hiện
   * tại, ví dụ cộng dồn editedValues).
   */
  const patchProposalMessage = (
    messageId: string,
    patch:
      | Partial<AiChatActionProposal>
      | ((current: AiChatActionProposal) => Partial<AiChatActionProposal>),
  ) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId && m.actionProposal
          ? {
              ...m,
              actionProposal: {
                ...m.actionProposal,
                ...(typeof patch === "function"
                  ? patch(m.actionProposal)
                  : patch),
              },
            }
          : m,
      ),
    );
  };

  // A second approver executes deletes after the creator's confirmation.
  // Observe only pending employee deletions; never refresh on pending/rejected.
  const pendingEmployeeDeletes = messages
    .filter((message) =>
      message.actionProposal?.status === "pending_approval" &&
      message.actionProposal.proposal.tool === "employees.soft_delete" &&
      message.actionProposal.proposal.appId === currentAppId,
    )
    .map((message) => ({ messageId: message.id, proposal: message.actionProposal!.proposal }));
  const pendingEmployeeDeleteIds = pendingEmployeeDeletes.map(({ proposal }) => proposal.id).join(",");
  const notifiedEmployeeDeletes = useRef(new Set<string>());
  useEffect(() => {
    if (!pendingEmployeeDeleteIds) return;
    let active = true;
    let checking = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        for (const { messageId, proposal } of pendingEmployeeDeletes) {
          const result = await getAiAction(proposal.appId, proposal.id);
          if (!active || !result.ok) continue;
          if (result.data.status === "executed") {
            patchProposalMessage(messageId, {
              proposal: { ...result.data, appId: proposal.appId },
              status: "confirmed",
              resultMessage: "Xóa nhân viên đã xong.",
            });
            if (!notifiedEmployeeDeletes.current.has(proposal.id)) {
              notifiedEmployeeDeletes.current.add(proposal.id);
              notifyEmployeeRecordsChanged({ appId: proposal.appId });
            }
          } else if (["rejected", "cancelled", "expired", "failed", "revoked"].includes(result.data.status)) {
            patchProposalMessage(messageId, {
              proposal: { ...result.data, appId: proposal.appId },
              status: "failed",
              resultMessage: "Đề xuất xóa nhân viên không được thực thi.",
            });
          }
        }
      } finally {
        checking = false;
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
    // The ID set changes only when proposals enter/leave pending approval.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentAppId, pendingEmployeeDeleteIds]);

  /** Các thẻ đang chờ khác bị thay thế khi có bản xem trước mới. */
  const supersedePendingProposals = (exceptMessageId?: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.actionProposal &&
        m.actionProposal.status === "pending" &&
        m.id !== exceptMessageId
          ? {
              ...m,
              actionProposal: {
                ...m.actionProposal,
                status: "superseded",
                resultMessage: SUPERSEDED_PROPOSAL_MESSAGE,
              },
            }
          : m,
      ),
    );
  };

  /**
   * Generic proposal preview for ANY write tool (not just customers).
   * Enter only ever reaches here — it never executes a write.
   * The proposal is appended as an assistant chat message (after the
   * user's own message), so it stays in the conversation.
   * - Server says "not a write" (AI_WRITE_INTENT_UNCLEAR): fall back
   *   to the read-only ask flow for the same text.
   * - Server says a required value is missing (AI_WRITE_MISSING_FIELDS
   *   / INVALID_AI_WRITE_PLAN): show a tool-specific notice asking
   *   for the missing fields, and do NOT fall back to ask.
   */
  const handleActionPreview = async (expectedTool: string) => {
    if (!input.trim() || actionBusy || isLoading || !currentAppId) return;
    const appId = currentAppId;
    const questionText = input.trim();
    msgSeqRef.current += 1;
    const userMsgId = `user-${msgSeqRef.current}`;
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", question: questionText },
    ]);
    setInput("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    setActionBusy(true);
    let fallbackToAsk = false;
    let activeConversationId = conversationId;
    try {
      if (!activeConversationId) {
        const created = await createConversationAction(
          appId,
          questionText.slice(0, 200),
        );
        if (!created.ok) {
          setMessages((prev) => prev.filter((m) => m.id !== userMsgId));
          setInputError(created.error);
          return;
        }
        activeConversationId = created.data.id;
        setConversationId(activeConversationId);
      }
      const response = await proposeAiAction(appId, {
        question: questionText,
        conversationId: activeConversationId,
      });
      if (appId !== currentAppId) {
        // Đổi app giữa chừng: gỡ câu người dùng vừa thêm để nó không
        // trơ lại một mình khi không còn câu trả lời nào đi kèm.
        setMessages((prev) => prev.filter((m) => m.id !== userMsgId));
        return;
      }
      if (response.ok) {
        supersedePendingProposals();
        appendAssistantMessage({
          role: "assistant",
          actionProposal: {
            proposal: { ...response.data, appId },
            status: "pending",
          },
        });
        void refreshHistory(appId);
      } else if (response.code === "AI_WRITE_INTENT_UNCLEAR") {
        fallbackToAsk = true;
      } else if (
        response.code === "AI_WRITE_MISSING_FIELDS" ||
        response.code === "INVALID_AI_WRITE_PLAN"
      ) {
        appendAssistantMessage({
          role: "assistant",
          status: "error",
          errorMessage: `Thiếu thông tin cần thiết để ${aiWriteToolLabelVi(expectedTool).toLowerCase()}. Vui lòng bổ sung ${aiWriteToolMissingFieldsHint(expectedTool)}.`,
        });
      } else {
        appendAssistantMessage({
          role: "assistant",
          status: "error",
          errorMessage: response.error,
        });
      }
    } finally {
      setActionBusy(false);
    }
    if (fallbackToAsk)
      void handleSend(questionText, {
        skipUserMessage: true,
        conversationIdOverride: activeConversationId ?? undefined,
      });
  };

  /**
   * Confirm the proposal carried by one chat message, by button only
   * (proposalId + checksum, never chat text). Confirming updates that
   * same message in place — its buttons disappear — and appends the
   * outcome as a new chat message. If any field was edited, the edited
   * payload is re-proposed first so the confirm always carries the
   * fresh proposalId + checksum matching the displayed values.
   */
  const handleActionConfirm = async (messageId: string) => {
    if (actionBusy || !currentAppId) return;
    const target = messages.find((m) => m.id === messageId);
    const attachment = target?.actionProposal;
    if (!target || !attachment || attachment.status !== "pending") return;
    const proposal = attachment.proposal;
    if (proposal.appId !== currentAppId) return;

    // Expired proposals can never be confirmed (TTL 15 minutes).
    if (isProposalExpired(proposal.expiresAt)) {
      patchProposalMessage(messageId, {
        status: "expired",
        resultMessage: EXPIRED_PROPOSAL_MESSAGE,
      });
      appendAssistantMessage({
        role: "assistant",
        status: "error",
        errorMessage: EXPIRED_PROPOSAL_MESSAGE,
      });
      return;
    }

    const fieldError = validateEditedValues(attachment);
    if (fieldError) {
      patchProposalMessage(messageId, { fieldError });
      return;
    }

    const label = aiWriteToolLabelVi(proposal.tool);
    setActionBusy(true);
    setBusyProposalMessageId(messageId);
    try {
      let proposalToConfirm = proposal;
      if (hasEditedValues(attachment)) {
        const firstPlan = {
          tool: proposal.tool,
          targetId: proposal.targetId,
          expectedVersion: proposal.expectedVersion,
          payload: buildEditedPayload(attachment),
        };
        // Đề xuất gộp (batch) phải re-propose dạng batch, nếu không
        // các mục còn lại trong batchItems sẽ bị mất.
        const reProposed = await proposeAiAction(
          proposal.appId,
          proposal.batchItems?.length
            ? {
                batch: [firstPlan, ...proposal.batchItems],
                conversationId: proposal.conversationId ?? conversationId ?? undefined,
              }
            : {
                plan: firstPlan,
                conversationId: proposal.conversationId ?? conversationId ?? undefined,
              },
        );
        if (!reProposed.ok) {
          appendAssistantMessage({
            role: "assistant",
            status: "error",
            errorMessage: reProposed.error,
          });
          return;
        }
        proposalToConfirm = { ...reProposed.data, appId: proposal.appId };
        patchProposalMessage(messageId, {
          proposal: proposalToConfirm,
          editedValues: {},
          fieldError: null,
        });
      }

      const response = await confirmAiAction(
        proposalToConfirm.appId,
        proposalToConfirm.id,
        proposalToConfirm.proposalChecksum,
        proposalToConfirm.idempotencyKey,
      );
      if (!response.ok) {
        if (response.code === "AI_ACTION_EXPIRED") {
          patchProposalMessage(messageId, {
            status: "expired",
            resultMessage: EXPIRED_PROPOSAL_MESSAGE,
          });
        } else {
          patchProposalMessage(messageId, {
            status: "failed",
            resultMessage: response.error,
          });
        }
        appendAssistantMessage({
          role: "assistant",
          status: "error",
          errorMessage: response.error,
        });
        return;
      }
      if (response.data.status === "pending_approval") {
        const text = `Đã gửi đề xuất ${label.toLowerCase()} chờ phê duyệt cấp 2. Người phê duyệt phải khác người tạo.`;
        patchProposalMessage(messageId, {
          proposal: { ...proposalToConfirm, status: response.data.status },
          status: "pending_approval",
          resultMessage: text,
        });
        appendAssistantMessage({
          role: "assistant",
          status: "answered",
          answer: text,
        });
      } else {
        const text = `${label} đã xong.`;
        patchProposalMessage(messageId, {
          proposal: { ...proposalToConfirm, status: response.data.status },
          status: "confirmed",
          resultMessage: text,
        });
        appendAssistantMessage({
          role: "assistant",
          status: "answered",
          answer: text,
        });
        if (response.data.status === "executed") {
          const tools = [
            proposalToConfirm.tool,
            ...(proposalToConfirm.batchItems ?? []).map(
              (item) => typeof item === "object" && item !== null && "tool" in item ? item.tool : null,
            ),
          ];
          if (tools.some((tool) => typeof tool === "string" && tool.startsWith("employees."))) {
            const created = tools.filter((tool) => tool === "employees.create").length;
            notifyEmployeeRecordsChanged({
              appId: proposalToConfirm.appId,
              ...(created ? { created } : {}),
            });
          }
        }
      }
    } finally {
      setActionBusy(false);
      setBusyProposalMessageId(null);
    }
  };

  /** Cancel a pending proposal (server-side) and hide its buttons. */
  const handleActionCancel = async (messageId: string) => {
    if (actionBusy || !currentAppId) return;
    const attachment = messages.find((m) => m.id === messageId)?.actionProposal;
    if (!attachment || attachment.status !== "pending") return;
    const proposal = attachment.proposal;
    if (proposal.appId !== currentAppId) return;
    setActionBusy(true);
    setBusyProposalMessageId(messageId);
    try {
      const response = await cancelAiAction(proposal.appId, proposal.id);
      if (!response.ok) {
        appendAssistantMessage({
          role: "assistant",
          status: "error",
          errorMessage: response.error,
        });
        // Máy chủ chưa huỷ được, nhưng người dùng vẫn cần một cách để
        // ẩn thẻ này đi; đề xuất còn sống trên server sẽ tự hết hạn
        // sau 15 phút, và có thể tạo lại bằng một yêu cầu mới.
        patchProposalMessage(messageId, {
          status: "cancelled",
          resultMessage:
            "Đã ẩn bản xem trước này. Máy chủ chưa xác nhận huỷ, đề xuất sẽ tự hết hạn.",
        });
        return;
      }
      patchProposalMessage(messageId, {
        status: "cancelled",
        resultMessage: "Đã huỷ bản xem trước này.",
      });
    } finally {
      setActionBusy(false);
      setBusyProposalMessageId(null);
    }
  };

  /** Keep the user's in-progress edits on the proposal chat message. */
  const handleProposalFieldChange = (
    messageId: string,
    field: string,
    value: string,
  ) => {
    patchProposalMessage(messageId, (current) => ({
      editedValues: {
        ...current.editedValues,
        [field]: value,
      },
      fieldError: null,
    }));
  };

  /**
   * The proposal preview card, rendered as an assistant chat message.
   * Chỉ các trường thuộc plan gốc mới sửa được khi đề xuất đang chờ
   * (xem isEditableField); mọi trạng thái khác ẩn nút xác nhận/huỷ và
   * hiển thị kết quả thay thế.
   */
  const renderActionProposalCard = (message: AiChatMessage) => {
    const attachment = message.actionProposal;
    if (!attachment) return null;
    const proposal = attachment.proposal;
    const isPending = attachment.status === "pending";
    // Nút "Đang xử lý…" chỉ hiện trên đúng thẻ đang bận, nhưng mọi nút
    // trên mọi thẻ đều vô hiệu trong lúc có thao tác đề xuất đang chạy
    // (kể cả lúc đang tải một bản xem trước mới — bấm lúc đó sẽ bị
    // handler bỏ qua trong im lặng).
    const isBusy = actionBusy && busyProposalMessageId === message.id;
    const isDisabled = actionBusy;
    const statusText = proposalStatusText(
      attachment.status,
      attachment.resultMessage,
    );
    return (
      <div
        key={message.id}
        className="assistant-bubble-row"
        data-testid="assistant-action-proposal-message"
      >
        <div className="assistant-avatar teal" aria-hidden="true">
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
        <section
          className="assistant-action-preview"
          role="group"
          aria-label="Xem trước thao tác AI"
          data-testid="assistant-action-preview"
        >
          <div className="assistant-action-preview-header">
            <span className="assistant-action-preview-eyebrow">Xem trước thao tác</span>
            <h3>AI đề xuất {aiWriteToolLabelVi(proposal.tool).toLowerCase()}</h3>
            <p>Kiểm tra trước khi xác nhận. Chưa có dữ liệu nào được tạo hoặc thay đổi.</p>
          </div>
          <div className="assistant-action-preview-body">
            <div className="assistant-action-preview-meta">
              <span>Công cụ: {proposal.tool}</span>
              <span>Miền: {proposal.domain}</span>
              <span>Thao tác: {proposal.operation}</span>
            </div>
            <h4>Thay đổi</h4>
            <ul className="assistant-action-preview-list assistant-action-preview-diff">
              {proposal.preview.diff.map((entry) => {
                const editable = isPending && isEditableField(attachment, entry.field);
                const rawValue = attachment.editedValues?.[entry.field];
                const fieldLabel = getAssistantFieldLabelVi(entry.field);
                // Dấu chỉ có ý nghĩa khi hàng thực sự thêm hoặc bớt giá trị.
                const diffMarkerText = diffMarker(entry.before, entry.after);
                return (
                  <li key={entry.field}>
                    <span
                      aria-hidden="true"
                      className="assistant-action-preview-diff-marker"
                    >
                      {diffMarkerText}
                    </span>
                    <span className="assistant-action-preview-field">{fieldLabel}</span>
                    <span className="assistant-action-preview-value">
                      <span>
                        {formatAssistantFieldDisplayValue(entry.field, entry.before)}
                      </span>
                      <span aria-hidden="true">→</span>
                      {editable ? (
                        typeof entry.after === "boolean" ? (
                          <input
                            type="checkbox"
                            checked={
                              rawValue === undefined
                                ? entry.after === true
                                : rawValue === "true"
                            }
                            onChange={(e) =>
                              handleProposalFieldChange(
                                message.id,
                                entry.field,
                                e.target.checked ? "true" : "false",
                              )
                            }
                            aria-label={`Giá trị mới cho ${fieldLabel}`}
                            data-testid={`assistant-action-preview-field-${entry.field}`}
                            disabled={isDisabled}
                          />
                        ) : (
                          <input
                            type="text"
                            className="assistant-action-preview-field-input"
                            value={
                              rawValue ??
                              (entry.after === null
                                ? ""
                                : formatPreviewValue(entry.after))
                            }
                            onChange={(e) =>
                              handleProposalFieldChange(
                                message.id,
                                entry.field,
                                e.target.value,
                              )
                            }
                            aria-label={`Giá trị mới cho ${fieldLabel}`}
                            data-testid={`assistant-action-preview-field-${entry.field}`}
                            disabled={isDisabled}
                          />
                        )
                      ) : (
                        <strong>
                          {formatAssistantFieldDisplayValue(
                            entry.field,
                            effectiveAfterValue(attachment, entry.field, entry.after),
                          )}
                        </strong>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
            {isPending && attachment.fieldError && (
              <p
                className="assistant-action-preview-field-error"
                role="alert"
                data-testid="assistant-action-preview-field-error"
              >
                {attachment.fieldError}
              </p>
            )}
            <details className="assistant-action-preview-details">
              <summary>Sau khi xác nhận</summary>
              <ul className="assistant-action-preview-list">
                {Object.entries(proposal.preview.after).map(([field, value]) => (
                  <li key={field}>
                    <span className="assistant-action-preview-field">
                      {getAssistantFieldLabelVi(field)}
                    </span>
                    <strong className="assistant-action-preview-value">
                      {formatAssistantFieldDisplayValue(
                        field,
                        effectiveAfterValue(attachment, field, value),
                      )}
                    </strong>
                  </li>
                ))}
              </ul>
            </details>
            {aiWriteToolRequiresSecondApprover(proposal.tool) && (
              <p className="assistant-action-preview-warning">
                Cần phê duyệt cấp 2: người phê duyệt phải khác người tạo.
              </p>
            )}
            <p className="assistant-action-preview-expiry">
              Hết hạn: {new Date(proposal.expiresAt).toLocaleString("vi-VN")}
            </p>
            {statusText && (
              <p className="assistant-action-preview-status" role="status">
                {statusText}
              </p>
            )}
          </div>
          {isPending && (
            <div className="assistant-action-preview-footer">
              <button
                type="button"
                className="assistant-btn-primary"
                disabled={isDisabled}
                onClick={() => void handleActionConfirm(message.id)}
              >
                {isBusy ? "Đang xử lý…" : confirmButtonLabel(proposal.operation)}
              </button>
              <button
                type="button"
                className="assistant-btn-secondary"
                disabled={isDisabled}
                onClick={() => void handleActionCancel(message.id)}
              >
                Huỷ
              </button>
            </div>
          )}
        </section>
      </div>
    );
  };

  const handleStop = () => {
    abortRef.current = true;
    setIsLoading(false);
  };

  /**
   * Enter is the single common button for asking AND adding: the
   * client intent detector routes a write request to the proposal
   * preview and everything else to the existing read-only ask flow.
   * Shift+Enter is still a newline. The send button uses this too,
   * so keyboard and mouse behave the same.
   */
  const handleImportSend = async () => {
    if (!currentImport || !currentAppId || importBusyRef.current || isLoading || isConversationLoading) return;
    importBusyRef.current = true;
    setImportBusy(true);
    setImportError(null);
    const appId = currentAppId;
    const file = currentImport.file;
    try {
      let activeConversationId = conversationId;
      if (!activeConversationId) {
        const created = await createConversationAction(appId, `Tệp nhân sự: ${file.name}`);
        if (!created.ok) { setImportError(created.error); return; }
        activeConversationId = created.data.id;
        setConversationId(activeConversationId);
      }
      const form = new FormData();
      form.append("file", file);
      const result = await uploadEmployeeImportAction(appId, form, activeConversationId);
      if (!result.ok) { setImportError(result.error); return; }
      msgSeqRef.current += 1;
      const userId = `user-${msgSeqRef.current}`;
      msgSeqRef.current += 1;
      const assistantId = `asst-${msgSeqRef.current}`;
      setMessages((previous) => [...previous,
        { id: userId, role: "user", question: `Tệp nhân sự: ${file.name}` },
        { id: assistantId, role: "assistant", status: "employee_import", employeeImport: {
          status: "employee_import", importId: result.data.id, fileName: file.name, summary: result.data.summary,
        } },
      ]);
      setAttachedImport(null);
      void refreshHistory(appId);
    } catch {
      setImportError("Không thể xử lý tệp nhân sự. Vui lòng thử lại.");
    } finally {
      importBusyRef.current = false;
      setImportBusy(false);
    }
  };

  const handleSubmit = () => {
    if (currentImport) { void handleImportSend(); return; }
    const intent = classifyClientAiIntent(input);
    if (intent.kind === "write") void handleActionPreview(intent.tool);
    else void handleSend();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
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
      textToCopy = msg.segments.map((s) => formatAiAnswerText(s.text)).join("");
    }
    textToCopy = formatAiAnswerText(textToCopy);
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

  const handleOpenCitation = async (
    messageId: string,
    oneBasedIndex: number,
    citations?: readonly AiCitation[],
  ) => {
    if (!citations || oneBasedIndex < 1 || oneBasedIndex > citations.length) {
      return;
    }
    const citation = citations[oneBasedIndex - 1];
    const isOpen =
      activeCitation?.messageId === messageId &&
      activeCitation.index === oneBasedIndex;
    if (isOpen) {
      setActiveCitation(null);
      return;
    }

    const canLoadDetail =
      citation.sourceKind === "file" || citation.sourceKind === "published_config";
    setActiveCitation({
      messageId,
      index: oneBasedIndex,
      citation,
      loading: canLoadDetail,
      detail: null,
      error: null,
    });
    if (!canLoadDetail) return;

    const result = await getAiSourceDetailAction(
      citation.appId || currentAppId,
      citation.sourceId,
    );
    setActiveCitation((prev) => {
      if (!prev || prev.messageId !== messageId || prev.index !== oneBasedIndex) {
        return prev;
      }
      if (result.ok && result.data) {
        return { ...prev, detail: result.data, loading: false };
      }
      return {
        ...prev,
        loading: false,
        error: result.error || "Không thể tải chi tiết nguồn.",
      };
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
        isVisible
        isCollapsed={isHistoryCollapsed}
        onClose={() => setIsHistoryDrawerOpen(false)}
        onToggleCollapsed={() => {
          if (activeNav === "sources") {
            restoreHistoryAfterSources();
            return;
          }
          setActiveNav("history");
          setIsSourcesDrawerOpen(false);
          setIsSourcesCollapsed(true);
          setIsHistoryCollapsed((collapsed) => !collapsed);
        }}
        historyItems={history}
        selectedId={selectedHistoryId}
        onSelectHistory={handleSelectHistory}
        onNewChat={handleNewChat}
        isLoading={historyLoading || isConversationLoading}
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
              className="assistant-btn-drawer-trigger assistant-sources-trigger"
              onClick={() => {
                const shouldCloseSources =
                  activeNav === "sources" &&
                  (!isSourcesCollapsed || isSourcesDrawerOpen);
                if (shouldCloseSources) {
                  restoreHistoryAfterSources();
                  return;
                }

                if (activeNav !== "sources") {
                  historyCollapsedBeforeSourcesRef.current = isHistoryCollapsed;
                }
                setActiveNav("sources");
                setIsHistoryCollapsed(true);
                const isNarrowViewport =
                  typeof window !== "undefined" &&
                  typeof window.matchMedia === "function" &&
                  window.matchMedia("(max-width: 1099px)").matches;
                if (isNarrowViewport) {
                  setIsSourcesCollapsed(false);
                  setIsSourcesDrawerOpen((open) => !open);
                } else {
                  setIsSourcesDrawerOpen(false);
                  setIsSourcesCollapsed((collapsed) => !collapsed);
                }
              }}
              aria-label={activeNav === "sources" ? "Đóng nguồn AI" : "Mở nguồn AI"}
              aria-expanded={activeNav === "sources" && !isSourcesCollapsed}
              data-testid="assistant-sources-trigger"
            >
              <span>Nguồn</span>
            </button>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              </div>
              <div className="assistant-center-subtitle">
                Digi có thể giúp bạn hiểu dữ liệu và xử lý công việc từ các nguồn được phép.
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            {!isAppLocked && apps.length > 0 && (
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
          ref={messagesContainerRef}
          role="region"
          aria-label="Vùng tin nhắn trò chuyện"
        >
          <div
            className="assistant-messages-inner"
            aria-live="polite"
            aria-atomic="false"
          >
            {!currentAppId && apps.length === 0 ? (
              <div className="assistant-state-box" data-testid="assistant-no-apps">
                <h2 className="assistant-state-title">
                  Chưa có ứng dụng nào sẵn sàng cho Digi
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
                  className="assistant-state-icon digix-outline"
                  aria-hidden="true"
                >
                  <svg
                    width="42"
                    height="42"
                    viewBox="106 106 300 300"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="10"
                    strokeLinejoin="round"
                  >
                    <path d="M136 120H200L240 200V232H208L136 160Z" />
                    <path d="M376 120V184L296 240H264V208L336 120Z" />
                    <path d="M376 392H312L272 312V280H304L376 352Z" />
                    <path d="M136 392V328L216 272H248V304L176 392Z" />
                  </svg>
                </div>
                <h2 className="assistant-state-title">
                  Chào {userName}, bạn cần hỏi gì?
                </h2>
                <p className="assistant-state-desc">
                  Đang hỏi trong <strong>{currentApp?.name}</strong>.{" "}
                  Digi chỉ trả lời khi có căn cứ từ nguồn bạn được phép xem.
                </p>

                {promptSuggestions.length > 0 && <div className="assistant-start-suggestions">
                  <button
                    type="button"
                    className="assistant-start-suggestion-btn"
                    onClick={() => void handleSend(promptSuggestions[0])}
                  >
                    {promptSuggestions[0]}
                  </button>
                  <button
                    type="button"
                    className="assistant-start-suggestion-btn"
                    onClick={() =>
                      void handleSend(promptSuggestions[1])
                    }
                  >
                    {promptSuggestions[1]}
                  </button>
                  <button
                    type="button"
                    className="assistant-start-suggestion-btn"
                    onClick={() => void handleSend(promptSuggestions[2])}
                  >
                    {promptSuggestions[2]}
                  </button>
                </div>}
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

                if (m.actionProposal) {
                  return renderActionProposalCard(m);
                }
                if (m.status === "employee_import" && m.employeeImport) {
                  const employeeImport = m.employeeImport;
                  return <div key={m.id} className="assistant-bubble-row" data-testid="assistant-import-response">
                    <div className="assistant-avatar teal" aria-hidden="true">D</div>
                    <div className="assistant-card-response assistant-import-response">
                      <strong>Đã đối soát tệp {employeeImport.fileName}</strong>
                      <p>{employeeImport.summary.valid} hợp lệ · {employeeImport.summary.duplicate} trùng · {employeeImport.summary.error} lỗi</p>
                      <button type="button" className="assistant-btn-primary" onClick={() => setImportDialog({ appId: currentAppId, id: employeeImport.importId })}>Xem trước</button>
                    </div>
                  </div>;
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
                            ? "Digi chưa bật cho ứng dụng này"
                            : "Tạm thời không trả lời được"}
                        </div>
                        <div style={{ marginTop: 4 }}>
                          {isDisabled
                            ? "Các ứng dụng, việc cần duyệt và hồ sơ vẫn hoạt động bình thường. Hãy liên hệ quản trị viên khi cần bật Digi."
                            : "Digi đang bận hoặc tạm gián đoạn. Bạn có thể thử gửi lại câu hỏi."}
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
                                Đang tải chi tiết chunk…
                              </div>
                            )}
                            {activeForMsg.error && (
                              <div style={{ color: "var(--ws-danger)", marginTop: 2 }}>
                                {activeForMsg.error}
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
                                          Không tìm thấy nội dung chunk này.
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

            {importError && <p className="assistant-import-error" role="alert">{importError}</p>}
            <input ref={importFileInputRef} type="file" accept=".csv,.xlsx" className="sr-only" tabIndex={-1} aria-label="Chọn tệp nhân viên" onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file || !currentAppId) return;
              setAttachedImport({ appId: currentAppId, file });
              setImportError(null);
              event.target.value = "";
            }} />
            {/* Khung nhập chính */}
            {isDisabledForApp ? (
              <div
                className="assistant-input-box locked"
                data-testid="assistant-input-locked"
              >
                <span style={{ flex: 1, fontSize: 14 }}>
                  Digi chưa bật cho ứng dụng này
                </span>
              </div>
            ) : (
              <div className="assistant-input-box assistant-input-box-with-files">
                {currentImport && <div className="assistant-import-attachment" data-testid="assistant-import-attachment">
                  <span className="assistant-import-file-type" aria-hidden="true">{currentImport.file.name.toLowerCase().endsWith(".xlsx") ? "XLSX" : "CSV"}</span>
                  <button type="button" className="assistant-import-remove" aria-label="Xóa tệp khỏi thanh chat" disabled={importBusy} onClick={() => {
                    setAttachedImport(null);
                    setImportError(null);
                    setImportDialog(null);
                  }}>×</button>
                  <span className="assistant-import-file-name" title={currentImport.file.name}>{currentImport.file.name}</span>
                  <span className="assistant-import-ready">{importBusy ? "Đang đối soát..." : "Sẵn sàng gửi"}</span>
                </div>}
                <div className="assistant-input-controls">
                  {currentAppId && <button type="button" className="assistant-import-add" aria-label="Thêm tệp nhân viên CSV hoặc Excel" title="Thêm tệp nhân viên CSV hoặc Excel" disabled={importBusy} onClick={() => importFileInputRef.current?.click()}>+</button>}
                <label
                  htmlFor="assistant-query-input"
                  className="sr-only"
                >
                  Câu hỏi cho Digi
                </label>
                <textarea
                  id="assistant-query-input"
                  ref={textareaRef}
                  rows={2}
                  placeholder={
                    currentApp
                      ? `Hỏi về ứng dụng ${currentApp.name} hoặc yêu cầu tạo mới, ví dụ: thêm nhân viên…`
                      : "Chọn ứng dụng để đặt câu hỏi hoặc yêu cầu tạo mới…"
                  }
                  value={input}
                  onChange={handleTextareaInput}
                  onKeyDown={handleKeyDown}
                  disabled={
                    isLoading || importBusy || apps.length === 0
                  }
                  data-testid="assistant-query-input"
                />
                <button
                  type="button"
                  className={`assistant-btn-send ${input.trim() || currentImport ? "has-text" : ""}`}
                  onClick={() => handleSubmit()}
                  disabled={
                    isLoading || importBusy || apps.length === 0
                  }
                  aria-label={currentImport ? "Gửi tệp nhân viên để đối soát" : "Gửi câu hỏi hoặc xem trước thao tác"}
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
              </div>
            )}

            <div className="assistant-input-hint">
              Digi có thể sai, hãy mở nguồn để đối chiếu.
            </div>
          </div>
        </div>
      </main>

      {importDialog && <EmployeeImportReview key={`${importDialog.appId}:${importDialog.id}`} appId={importDialog.appId} importId={importDialog.id} onClose={closeImportDialog} />}

      {isSourcesDrawerOpen && (
        <div
          className="assistant-drawer-scrim assistant-sources-scrim"
          aria-hidden="true"
              onClick={restoreHistoryAfterSources}
        />
      )}
      <aside
        className={`assistant-sidebar-right ${activeNav !== "sources" ? "nav-hidden" : ""} ${isSourcesCollapsed ? "collapsed" : ""} ${isSourcesDrawerOpen ? "drawer-open" : ""}`}
        aria-label="Nguồn AI"
        data-testid="assistant-sources-sidebar"
      >
        <div className="assistant-sources-header">
          <div>
            <h2 className="assistant-sidebar-title">Nguồn đang dùng</h2>
            <p className="assistant-sidebar-subtitle">
              Nguồn được phép đọc cho ứng dụng hiện tại.
            </p>
          </div>
          <button
            type="button"
            className="assistant-drawer-close assistant-source-close"
            onClick={restoreHistoryAfterSources}
            aria-label="Đóng nguồn AI"
            data-testid="assistant-sources-close"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <div className="assistant-sources-list">
          <div
            className="assistant-source-card assistant-runtime-source-card"
            data-testid="assistant-runtime-source"
          >
            <div className="assistant-source-card-title">Dữ liệu nghiệp vụ động</div>
            <div className="assistant-source-card-meta">Live snapshot · không cần lập chỉ mục</div>
            <div className="assistant-source-card-status">Quyền được kiểm tra theo từng câu hỏi</div>
            <div className="assistant-source-card-role">
              Phạm vi: cùng doanh nghiệp và ứng dụng. Có thể gồm vật tư, tồn kho, yêu cầu mua và phiếu nhập.
            </div>
          </div>
          {egressPolicyAppId === currentAppId && egressPolicy ? (
            <div
              className="assistant-source-card assistant-egress-card"
              data-testid="assistant-egress-policy"
            >
              <div className="assistant-source-card-title">Chính sách gửi dữ liệu AI</div>
              <div className="assistant-source-card-status">
                {egressPolicy.enabled ? "Đang cho phép" : "Đang tắt"} · {egressPolicy.provider}
              </div>
              <div className="assistant-source-card-role">
                {egressPolicy.enabled
                  ? `Cho phép: ${[
                    egressPolicy.allowRuntimeData ? "dữ liệu nghiệp vụ" : null,
                    egressPolicy.allowPublishedConfig ? "cấu hình đã xuất bản" : null,
                    egressPolicy.allowFiles ? "tệp" : null,
                  ]
                    .filter(Boolean)
                    .join(", ") || "chưa có loại dữ liệu nào"}.`
                  : "AI sẽ không gửi evidence ra nhà cung cấp khi chính sách đang tắt."}
              </div>
            </div>
          ) : null}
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
                  <div className="assistant-source-detail" data-testid={`assistant-source-detail-loading-${source.sourceId}`}>
                    Đang tải chi tiết nguồn…
                  </div>
                ) : null}
                {selectedSourceId === source.sourceId && sourceDetailError ? (
                  <div className="assistant-source-detail error" data-testid={`assistant-source-detail-error-${source.sourceId}`}>
                    <span>{sourceDetailError}</span>
                    <button type="button" onClick={() => void handleSelectSource(source)}>
                      Thử lại
                    </button>
                  </div>
                ) : null}
                {selectedSourceId === source.sourceId && selectedSourceDetail ? (
                  <div className="assistant-source-detail" data-testid={`assistant-source-detail-${source.sourceId}`}>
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

      {/* Hộp thoại xác nhận đổi app (chỉ khi không khoá app) */}
      {!isAppLocked && (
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
      )}
    </div>
  );
}
