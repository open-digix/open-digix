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
  ): Promise<string>;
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
 * B13b must re-resolve immediately before model input and before response.
 */
export interface SharedSourceResolver {
  resolve(
    scope: AiScope,
    requestedSourceIds: readonly string[],
  ): Promise<readonly ResolvedSharedSource[]>;
  recheck(
    scope: AiScope,
    references: readonly ResolvedSharedSource[],
  ): Promise<boolean>;
}

export class DenySharedSourceResolver implements SharedSourceResolver {
  resolve(): Promise<readonly ResolvedSharedSource[]> {
    return Promise.resolve([]);
  }

  recheck(): Promise<boolean> {
    return Promise.resolve(false);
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
