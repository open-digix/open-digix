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

/** Public B13b API contract (khớp apps/api/src/ai/ai-api.contract.ts). */

export interface AskAiRequest {
  readonly question: string;
  readonly conversationId?: string;
}

export interface AiCitation {
  readonly sourceType: "own" | "shared";
  readonly sourceKind:
    | "file"
    | "published_config"
    | "runtime_data"
    | "builder_draft"
    | "builder_catalog"
    | "builder_file";
  readonly sourceId: string;
  readonly sourceVersion: number;
  readonly chunkRef: string;
  readonly appId: string;
  readonly title: string;
  readonly fileId?: string;
  readonly recordId?: string;
}

/** Chỉ số nguồn 1-based trong citations[], không bao giờ là sourceId. */
export interface AiAnswerSegment {
  readonly text: string;
  readonly citationIndexes: readonly [number, ...number[]];
}

export type AskAiResponse =
  | {
      readonly status: "answered";
      readonly answer: string;
      readonly segments: readonly [AiAnswerSegment, ...AiAnswerSegment[]];
      readonly citations: readonly [AiCitation, ...AiCitation[]];
      readonly conversationId?: string;
    }
  | {
      readonly status: "no_evidence";
      readonly citations: readonly [];
      readonly conversationId?: string;
    }
  | {
      readonly status: "unavailable";
      readonly reason: "disabled";
      readonly retryable: false;
      readonly citations: readonly [];
      readonly conversationId?: string;
    }
  | {
      readonly status: "unavailable";
      readonly reason: "temporarily_unavailable";
      readonly retryable: true;
      readonly citations: readonly [];
      readonly conversationId?: string;
    };

export type SuggestWorkflowResponse =
  | {
      readonly status: "suggested";
      readonly snapshotChecksum: string;
      readonly lockVersion: number;
      readonly suggestion: Record<string, unknown>;
      readonly patch: readonly JsonPatchOperation[];
      readonly citations: readonly [AiCitation, ...AiCitation[]];
    }
  | {
      readonly status: "no_evidence";
      readonly citations: readonly [];
    }
  | {
      readonly status: "unavailable";
      readonly reason: "disabled";
      readonly retryable: false;
      readonly citations: readonly [];
    }
  | {
      readonly status: "unavailable";
      readonly reason: "temporarily_unavailable";
      readonly retryable: true;
      readonly citations: readonly [];
    };

export interface JsonPatchOperation {
  readonly op: "add" | "remove" | "replace";
  readonly path: string;
  readonly value?: unknown;
}

export interface SuggestWorkflowInput {
  readonly definition?: Record<string, unknown>;
  readonly baseLockVersion?: number;
  readonly baseSnapshotChecksum?: string;
}

export interface AiAppOption {
  id: string;
  name: string;
  version?: number;
  key?: string;
}

export interface AiHistoryItem {
  id: string;
  appId: string;
  appName: string;
  title: string;
  timestamp: string;
  group: "today" | "yesterday" | "recent" | "last_week" | "older";
}

export interface AiChatMessage {
  id: string;
  role: "user" | "assistant";
  question?: string;
  status?: "answered" | "no_evidence" | "unavailable" | "error" | "employee_import";
  employeeImport?: EmployeeImportChatResponse;
  answer?: string;
  segments?: readonly AiAnswerSegment[];
  citations?: readonly AiCitation[];
  unavailableReason?: "disabled" | "temporarily_unavailable";
  retryable?: boolean;
  retryQuestion?: string;
  errorCode?: string;
  errorMessage?: string;
  feedback?: "helpful" | "incorrect" | null;
  actionProposal?: AiChatActionProposal;
}

export interface AiActionProposalChatResponse {
  readonly status: "action_proposal";
  readonly proposal: AiActionProposalView;
}

/**
 * Trạng thái proposal phía server (CHECK trong migration
 * ai_action_proposals: proposed, confirmed, pending_approval, executed,
 * rejected, cancelled, expired, failed, revoked, restored).
 */
export type AiActionProposalServerStatus =
  | "proposed"
  | "confirmed"
  | "pending_approval"
  | "executed"
  | "rejected"
  | "cancelled"
  | "expired"
  | "failed"
  | "revoked"
  | "restored";

/**
 * AI write proposal view (subset of the API response). The confirm step
 * is a button press carrying proposalId + proposalChecksum — never chat
 * text (Decision 4).
 */
export interface AiActionProposalView {
  id: string;
  conversationId?: string | null;
  tool: string;
  domain: string;
  operation: string;
  targetId: string | null;
  payload: Record<string, unknown>;
  batchItems: unknown[] | null;
  beforeSnapshot: Record<string, unknown> | null;
  expectedVersion: number | null;
  proposalChecksum: string;
  idempotencyKey: string;
  status: AiActionProposalServerStatus;
  expiresAt: string;
  preview: {
    before: Record<string, unknown> | null;
    after: Record<string, unknown>;
    diff: readonly { field: string; before: unknown; after: unknown }[];
  };
}

/**
 * Lifecycle of a proposal shown as a chat message. Only `pending` still
 * shows the confirm/cancel buttons; every other state hides them.
 */
export type AiChatActionProposalStatus =
  | "pending"
  | "confirmed"
  | "pending_approval"
  | "cancelled"
  | "expired"
  | "failed"
  | "superseded";

/**
 * A proposal attached to an assistant chat message. `editedValues` holds
 * the user's raw in-progress edits per field; they are never confirmed
 * against the original proposalId + checksum — confirming with edits
 * first re-proposes to obtain a fresh proposal.
 */
export interface AiChatActionProposal {
  proposal: AiActionProposalView & { appId: string };
  status: AiChatActionProposalStatus;
  resultMessage?: string;
  editedValues?: Record<string, string>;
  fieldError?: string | null;
}

export interface EmployeeImportChatResponse {
  readonly status: "employee_import";
  readonly importId: string;
  readonly fileName: string;
  readonly summary: { readonly valid: number; readonly duplicate: number; readonly error: number };
}

export interface AiConversationSummary {
  readonly id: string;
  readonly appId: string;
  readonly membershipId?: string;
  readonly title: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AiConversationMessage {
  readonly id: string;
  readonly role: "user" | "assistant";
  readonly status: "answered" | "no_evidence" | "unavailable" | "error" | null;
  readonly content: string;
  readonly response?:
    | AskAiResponse
    | EmployeeImportChatResponse
    | AiActionProposalChatResponse;
  readonly createdAt: string;
}

export interface AiConversationDetail extends AiConversationSummary {
  readonly messages: readonly AiConversationMessage[];
}

export interface AiTenantPolicy {
  readonly tenantId: string;
  readonly enabled: boolean;
  readonly provider: "cloudflare" | "gemini";
  readonly allowRuntimeData: boolean;
  readonly allowFiles: boolean;
  readonly allowPublishedConfig: boolean;
  readonly updatedAt: string;
}

export interface AiTenantPolicyInput {
  readonly enabled: boolean;
  readonly provider: "cloudflare" | "gemini";
  readonly allowRuntimeData: boolean;
  readonly allowFiles: boolean;
  readonly allowPublishedConfig: boolean;
}

export type AiPolicyActionResult =
  | { ok: true; data: AiTenantPolicy | null }
  | { ok: false; status?: number; code: string; error: string };

export type ConversationActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; status?: number; code: string; error: string };

export type AskActionResult =
  | {
      ok: true;
      response: AskAiResponse;
    }
  | {
      ok: false;
      status?: number;
      code: string;
      error: string;
    };

export type SuggestActionResult =
  | {
      ok: true;
      response: SuggestWorkflowResponse;
    }
  | {
      ok: false;
      status?: number;
      code: string;
      error: string;
    };

export const ASSISTANT_MAX_QUESTION_LENGTH = 4000;

export const ASSISTANT_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
