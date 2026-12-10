/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

export interface AiSourceMutationResult {
  readonly sourceId: string;
  readonly jobId: string;
  readonly applicationVersionId: string;
}

export interface AiFileListItem {
  readonly id: string;
  readonly originalName: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly checksumSha256: string;
  readonly scanStatus: 'pending' | 'clean' | 'rejected' | 'failed';
  readonly createdAt: string;
}

export interface AiSourceListItem {
  readonly sourceId: string;
  readonly applicationVersionId: string;
  readonly kind: 'file' | 'published_config';
  readonly version: number;
  readonly status: 'pending' | 'active' | 'revoked';
  readonly authRevision: number;
  readonly selectedByMembershipId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly readerRoles: ReadonlyArray<{
    readonly id: string;
    readonly code: string;
    readonly name: string;
  }>;
  readonly latestJob: {
    readonly status:
      'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
    readonly generation: number;
    readonly attempts: number;
    readonly errorCode: string | null;
  } | null;
}

export interface AiSourceDetail extends AiSourceListItem {
  readonly storedFileId: string | null;
  readonly contentHash: string;
  readonly chunkCount: number;
  readonly chunks: ReadonlyArray<{
    readonly id: string;
    readonly ordinal: number;
    readonly contentHash: string;
    readonly preview: string;
  }>;
}

export interface AiSourceGrant {
  readonly id: string;
  readonly tenantId: string;
  readonly sourceApplicationId: string;
  readonly sourceId: string;
  readonly targetApplicationId: string;
  readonly targetApplicationVersionId: string;
  readonly appShareId: string;
  readonly status: 'active' | 'revoked';
  readonly revision: number;
  readonly approvedByMembershipId: string;
  readonly createdByMembershipId: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly revokedAt: Date | null;
}
