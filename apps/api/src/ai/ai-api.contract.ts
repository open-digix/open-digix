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

/** Public B13b API contract. Authorization state never leaves the server. */

export interface AskAiRequest {
  /** Server resolves the latest published application version; clients cannot select it. */
  readonly question: string;
}

export interface AiCitation {
  readonly sourceType: 'own' | 'shared';
  readonly sourceKind: 'file' | 'published_config' | 'runtime_data';
  readonly sourceId: string;
  readonly sourceVersion: number;
  readonly chunkRef: string;
  /** Owning application; only expose after the final authorization check. */
  readonly appId: string;
  readonly title: string;
  readonly fileId?: string;
  readonly recordId?: string;
}

/** Public citation indexes are 1-based positions in citations[], never source IDs. */
export interface AiAnswerSegment {
  readonly text: string;
  readonly citationIndexes: readonly [number, ...number[]];
}

export type AskAiResponse =
  | {
      readonly status: 'answered';
      /** Must equal segments.map(segment => segment.text).join(''). */
      readonly answer: string;
      readonly segments: readonly [AiAnswerSegment, ...AiAnswerSegment[]];
      readonly citations: readonly [AiCitation, ...AiCitation[]];
    }
  | {
      readonly status: 'no_evidence';
      readonly citations: readonly [];
    }
  | {
      readonly status: 'unavailable';
      readonly reason: 'disabled';
      readonly retryable: false;
      readonly citations: readonly [];
    }
  | {
      readonly status: 'unavailable';
      readonly reason: 'temporarily_unavailable';
      readonly retryable: true;
      readonly citations: readonly [];
    };

/** POST /v1/apps/{appId}/drafts/{version}/ai-suggestions has no body.
 * Tenant and membership come from the authenticated context.
 */
export type SuggestWorkflowResponse =
  | {
      readonly status: 'suggested';
      readonly snapshotChecksum: string;
      readonly lockVersion: number;
      /** Complete draft v2.5 definition, validated before returning in PR4. */
      readonly suggestion: Record<string, unknown>;
      readonly citations: readonly [AiCitation, ...AiCitation[]];
    }
  | {
      readonly status: 'no_evidence';
      readonly citations: readonly [];
    }
  | {
      readonly status: 'unavailable';
      readonly reason: 'disabled';
      readonly retryable: false;
      readonly citations: readonly [];
    }
  | {
      readonly status: 'unavailable';
      readonly reason: 'temporarily_unavailable';
      readonly retryable: true;
      readonly citations: readonly [];
    };
