/** Public B13b API contract. Authorization state never leaves the server. */

export interface AskAiRequest {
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

export type AskAiResponse =
  | {
      readonly status: 'answered';
      readonly answer: string;
      readonly citations: readonly [AiCitation, ...AiCitation[]];
    }
  | {
      readonly status: 'no_evidence' | 'unavailable';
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
      readonly citations: readonly AiCitation[];
    }
  | {
      readonly status: 'no_evidence' | 'unavailable';
      readonly citations: readonly [];
    };
