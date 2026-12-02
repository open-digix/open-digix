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
}

export interface AiCitation {
  readonly sourceType: "own" | "shared";
  readonly sourceKind: "file" | "published_config";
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

export type SuggestWorkflowResponse =
  | {
      readonly status: "suggested";
      readonly snapshotChecksum: string;
      readonly lockVersion: number;
      readonly suggestion: Record<string, unknown>;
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

/** Trạng thái mô phỏng chỉ dùng ở chế độ mẫu (mock). */
export type AiMockSimulationMode =
  | "auto"
  | "answered"
  | "no_evidence"
  | "disabled"
  | "temporarily_unavailable"
  | "version_unavailable";

/** Nguồn mô phỏng chỉ hiển thị ở cột phải khi chạy chế độ mẫu (mock). */
export interface MockAiSource {
  id: string;
  number: number;
  name: string;
  type: string;
  version?: string;
  updatedAt?: string;
  status: "active" | "scanning";
  snippet?: string;
}

export interface AiAppOption {
  id: string;
  name: string;
  version?: number;
  key?: string;
  hasSources?: boolean;
}

export interface AiHistoryItem {
  id: string;
  appId: string;
  appName: string;
  title: string;
  timestamp: string;
  group: "today" | "past_7_days";
}

export interface AiChatMessage {
  id: string;
  role: "user" | "assistant";
  question?: string;
  status?: "answered" | "no_evidence" | "unavailable" | "error";
  answer?: string;
  segments?: readonly AiAnswerSegment[];
  citations?: readonly AiCitation[];
  unavailableReason?: "disabled" | "temporarily_unavailable";
  retryable?: boolean;
  retryQuestion?: string;
  errorCode?: string;
  errorMessage?: string;
  feedback?: "helpful" | "incorrect" | null;
}

export type AskActionResult =
  | {
      ok: true;
      response: AskAiResponse;
      isMock: boolean;
    }
  | {
      ok: false;
      status?: number;
      code: string;
      error: string;
      isMock: boolean;
    };

export type SuggestActionResult =
  | {
      ok: true;
      response: SuggestWorkflowResponse;
      isMock: boolean;
    }
  | {
      ok: false;
      status?: number;
      code: string;
      error: string;
      isMock: boolean;
    };

export const ASSISTANT_MAX_QUESTION_LENGTH = 4000;

export const ASSISTANT_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
