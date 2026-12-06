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

export interface AiScope {
  readonly tenantId: string;
  readonly applicationId: string;
  readonly applicationVersionId: string;
  readonly membershipId: string;
}

export interface EmbeddingModel {
  /** Deployment-pinned model name AND weights revision, not a mutable alias. */
  readonly id: string;
  readonly dimensions: number;
}

export interface EmbeddingAdapter {
  readonly model: EmbeddingModel;
  embed(texts: readonly string[], signal?: AbortSignal): Promise<number[][]>;
}

export interface InferenceAdapter {
  generate(
    system: string,
    evidence: string,
    question: string,
    signal?: AbortSignal,
    options?: InferenceOptions,
  ): Promise<string>;
}

export interface InferenceOptions {
  /** Override completion size for callers that need a structured document. */
  readonly maxTokens?: number;
  /** Per-call timeout; falls back to the adapter default when omitted. */
  readonly timeoutMs?: number;
}

export interface SourceReference {
  readonly sourceId: string;
  readonly version: number;
  readonly authRevision: number;
}

export interface ResolvedSharedSource extends SourceReference {
  readonly ownerApplicationId: string;
  /** Opaque snapshot of the source/grant/share revisions and caller scope.
   * Never accept this value as authority from an HTTP client.
   */
  readonly policyStamp: string;
}

/** B13c implements this against live source grants AND live app_shares.
 * Returning no sources is the fail-closed B13a implementation, not sharing.
 * Resolve before model input, then recheck immediately before response.
 */
export interface SharedSourceResolver {
  /** Server-side discovery of a bounded set of currently eligible sources. */
  discover(scope: AiScope): Promise<readonly ResolvedSharedSource[]>;
  resolve(
    scope: AiScope,
    requestedSourceIds: readonly string[],
  ): Promise<readonly ResolvedSharedSource[]>;
  /** Return only references still readable under live role/source/grant/share policy.
   * Never return a source absent from the supplied references.
   */
  recheck(
    scope: AiScope,
    references: readonly ResolvedSharedSource[],
  ): Promise<readonly ResolvedSharedSource[]>;
}

export class DenySharedSourceResolver implements SharedSourceResolver {
  discover(_scope: AiScope): Promise<readonly ResolvedSharedSource[]> {
    void _scope;
    return Promise.resolve([]);
  }

  resolve(
    _scope: AiScope,
    _requestedSourceIds: readonly string[],
  ): Promise<readonly ResolvedSharedSource[]> {
    void _scope;
    void _requestedSourceIds;
    return Promise.resolve([]);
  }

  recheck(
    _scope: AiScope,
    _references: readonly ResolvedSharedSource[],
  ): Promise<readonly ResolvedSharedSource[]> {
    void _scope;
    void _references;
    return Promise.resolve([]);
  }
}

export const SHARED_SOURCE_RESOLVER = Symbol('SHARED_SOURCE_RESOLVER');

export class AiUnavailableError extends Error {
  constructor(
    readonly code:
      | 'AI_DISABLED'
      | 'ADAPTER_UNAVAILABLE'
      | 'INVALID_MODEL_RESPONSE'
      | 'SOURCE_UNAVAILABLE'
      | 'UNSUPPORTED_SOURCE',
  ) {
    // Never include upstream messages, input text, URLs or response bodies.
    super(code);
  }
}
