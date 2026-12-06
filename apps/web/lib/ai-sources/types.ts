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
