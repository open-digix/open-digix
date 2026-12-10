/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

export interface AiReaderRole {
  /** UUID application_roles.id (dùng làm readerRoleIds). */
  id: string;
  code: string;
  name: string;
  isSystem: boolean;
}

export interface AiSourceSelection {
  sourceId: string;
  jobId: string;
  applicationVersionId: string;
}

export interface AiFileListItem {
  id: string;
  originalName: string;
  contentType: string;
  sizeBytes: number;
  checksumSha256: string;
  scanStatus: "pending" | "clean" | "rejected" | "failed";
  createdAt: string;
}

export interface BuilderAiSourceItem {
  sourceId: string;
  fileId: string;
  originalName: string;
  contentType: string;
  sizeBytes: number;
  checksumSha256: string;
  scanStatus: "pending" | "clean" | "rejected" | "failed";
  status: "active" | "revoked";
  createdAt: string;
  updatedAt: string;
}

export interface AiSourceRevokeResult {
  sourceId: string;
  status: "revoked";
}

export interface AiSourceListItem {
  sourceId: string;
  applicationVersionId: string;
  kind: "file" | "published_config";
  version: number;
  status: "pending" | "active" | "revoked";
  authRevision: number;
  selectedByMembershipId: string;
  createdAt: string;
  updatedAt: string;
  readerRoles: Array<{
    id: string;
    code: string;
    name: string;
  }>;
  latestJob: {
    status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
    generation: number;
    attempts: number;
    errorCode: string | null;
  } | null;
}

export interface AiSourceDetail extends AiSourceListItem {
  storedFileId: string | null;
  contentHash: string;
  chunkCount: number;
  chunks: Array<{
    id: string;
    ordinal: number;
    contentHash: string;
    preview: string;
  }>;
}

export interface AiSourceActionResult<T> {
  ok: boolean;
  data?: T;
  status?: number;
  code?: string;
  error?: string;
}

export const AI_SOURCE_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
