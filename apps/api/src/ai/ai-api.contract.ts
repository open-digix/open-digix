/** Public B13b API contract. Authorization state never leaves the server. */

export interface AskAiRequest {
  /** Server resolves the latest published application version; clients cannot select it. */
  readonly question: string;
}

export interface AiCitation {
  readonly sourceType: 'own' | 'shared';
  readonly sourceKind: 'file' | 'published_config';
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
