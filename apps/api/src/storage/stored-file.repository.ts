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

import { Inject, Injectable } from '@nestjs/common';
import type { Pool, QueryResultRow } from 'pg';
import { DATABASE_POOL } from '../database/database.module';

export type StoredFileScanStatus = 'pending' | 'clean' | 'rejected' | 'failed';

export interface CreatePendingStoredFileInput {
  tenantId: string;
  applicationId?: string;
  recordId?: string;
  storageKey: string;
  originalName: string;
  contentType: string;
  sizeBytes: number;
  checksumSha256: string;
  createdByMembershipId: string;
}

export interface StoredFileMetadata {
  id: string;
  tenantId: string;
  applicationId: string | null;
  recordId: string | null;
  storageKey: string;
  originalName: string;
  contentType: string;
  sizeBytes: number;
  checksumSha256: string;
  scanStatus: StoredFileScanStatus;
  createdByMembershipId: string;
  createdAt: Date;
}

export interface ReadableStoredFileMetadata extends StoredFileMetadata {
  applicationId: string;
}

interface StoredFileRow extends QueryResultRow {
  id: string;
  tenant_id: string;
  application_id: string | null;
  record_id: string | null;
  storage_key: string;
  original_name: string;
  content_type: string;
  size_bytes: string;
  checksum_sha256: string;
  scan_status: StoredFileScanStatus;
  created_by_membership_id: string;
  created_at: Date;
}

const CREATE_PENDING_STORED_FILE_QUERY = `
  INSERT INTO stored_files (
    tenant_id,
    application_id,
    record_id,
    storage_key,
    original_name,
    content_type,
    size_bytes,
    checksum_sha256,
    scan_status,
    created_by_membership_id
  )
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9)
  RETURNING
    id,
    tenant_id,
    application_id,
    record_id,
    storage_key,
    original_name,
    content_type,
    size_bytes::text AS size_bytes,
    checksum_sha256,
    scan_status,
    created_by_membership_id,
    created_at
`;

@Injectable()
export class StoredFileRepository {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  async setScanStatus(
    tenantId: string,
    id: string,
    status: Exclude<StoredFileScanStatus, 'pending'>,
  ): Promise<void> {
    const result = await this.pool.query(
      `UPDATE stored_files SET scan_status = $3
       WHERE tenant_id = $1 AND id = $2 AND scan_status = 'pending'`,
      [tenantId, id, status],
    );
    if (result.rowCount !== 1)
      throw new Error('File scan state changed unexpectedly');
  }

  // A readable file must belong to a record requested by the caller. App
  // membership is checked separately on every request by FileAccess.
  async findReadable(
    tenantId: string,
    fileId: string,
    membershipId: string,
  ): Promise<ReadableStoredFileMetadata | null> {
    const result = await this.pool.query<StoredFileRow>(
      `SELECT f.id, f.tenant_id, f.record_id, r.application_id, f.storage_key,
              f.original_name, f.content_type, f.size_bytes::text AS size_bytes,
              f.checksum_sha256, f.scan_status, f.created_by_membership_id, f.created_at
       FROM stored_files f
       JOIN business_records r ON r.tenant_id = f.tenant_id AND r.id = f.record_id
       WHERE f.tenant_id = $1 AND f.id = $2 AND r.requester_membership_id = $3
         AND f.scan_status = 'clean'`,
      [tenantId, fileId, membershipId],
    );
    const row = result.rows[0];
    return row?.application_id
      ? {
          id: row.id,
          tenantId: row.tenant_id,
          recordId: row.record_id,
          applicationId: row.application_id,
          storageKey: row.storage_key,
          originalName: row.original_name,
          contentType: row.content_type,
          sizeBytes: Number(row.size_bytes),
          checksumSha256: row.checksum_sha256,
          scanStatus: row.scan_status,
          createdByMembershipId: row.created_by_membership_id,
          createdAt: row.created_at,
        }
      : null;
  }

  async findReadableForApplication(
    tenantId: string,
    fileId: string,
    applicationId: string,
    applicationVersionId: string,
    membershipId: string,
  ): Promise<ReadableStoredFileMetadata | null> {
    const result = await this.pool.query<StoredFileRow>(
      `SELECT f.id, f.tenant_id, f.record_id,
              COALESCE(f.application_id, r.application_id) AS application_id,
              f.storage_key, f.original_name, f.content_type,
              f.size_bytes::text AS size_bytes, f.checksum_sha256,
              f.scan_status, f.created_by_membership_id, f.created_at
       FROM stored_files f
       LEFT JOIN business_records r
         ON r.tenant_id = f.tenant_id AND r.id = f.record_id
       WHERE f.tenant_id = $1 AND f.id = $2 AND f.scan_status = 'clean'
         AND (
           (f.application_id = $3 AND f.record_id IS NULL)
           OR (
             r.application_id = $3
             AND r.application_version_id = $4
             AND r.requester_membership_id = $5
           )
         )`,
      [tenantId, fileId, applicationId, applicationVersionId, membershipId],
    );
    const row = result.rows[0];
    return row?.application_id
      ? {
          id: row.id,
          tenantId: row.tenant_id,
          recordId: row.record_id,
          applicationId: row.application_id,
          storageKey: row.storage_key,
          originalName: row.original_name,
          contentType: row.content_type,
          sizeBytes: Number(row.size_bytes),
          checksumSha256: row.checksum_sha256,
          scanStatus: row.scan_status,
          createdByMembershipId: row.created_by_membership_id,
          createdAt: row.created_at,
        }
      : null;
  }

  async findOwnedRecordApplication(
    tenantId: string,
    recordId: string,
    membershipId: string,
  ): Promise<string | null> {
    const result = await this.pool.query<{ application_id: string }>(
      `SELECT application_id FROM business_records
        WHERE tenant_id = $1 AND id = $2 AND requester_membership_id = $3`,
      [tenantId, recordId, membershipId],
    );
    return result.rows[0]?.application_id ?? null;
  }

  async listApplicationFiles(
    tenantId: string,
    applicationId: string,
  ): Promise<StoredFileMetadata[]> {
    const result = await this.pool.query<StoredFileRow>(
      `SELECT id, tenant_id, application_id, record_id, storage_key,
              original_name, content_type, size_bytes::text AS size_bytes,
              checksum_sha256, scan_status, created_by_membership_id, created_at
       FROM stored_files
       WHERE tenant_id = $1 AND application_id = $2 AND record_id IS NULL
       ORDER BY created_at DESC`,
      [tenantId, applicationId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      applicationId: row.application_id,
      recordId: row.record_id,
      storageKey: row.storage_key,
      originalName: row.original_name,
      contentType: row.content_type,
      sizeBytes: Number(row.size_bytes),
      checksumSha256: row.checksum_sha256,
      scanStatus: row.scan_status,
      createdByMembershipId: row.created_by_membership_id,
      createdAt: row.created_at,
    }));
  }

  async createPending(
    input: CreatePendingStoredFileInput,
  ): Promise<StoredFileMetadata> {
    const result = await this.pool.query<StoredFileRow>(
      CREATE_PENDING_STORED_FILE_QUERY,
      [
        input.tenantId,
        input.applicationId ?? null,
        input.recordId ?? null,
        input.storageKey,
        input.originalName,
        input.contentType,
        input.sizeBytes,
        input.checksumSha256,
        input.createdByMembershipId,
      ],
    );
    const row = result.rows[0];

    if (!row) {
      throw new Error('Database did not return the created file metadata');
    }

    return {
      id: row.id,
      tenantId: row.tenant_id,
      applicationId: row.application_id,
      recordId: row.record_id,
      storageKey: row.storage_key,
      originalName: row.original_name,
      contentType: row.content_type,
      sizeBytes: Number(row.size_bytes),
      checksumSha256: row.checksum_sha256,
      scanStatus: row.scan_status,
      createdByMembershipId: row.created_by_membership_id,
      createdAt: row.created_at,
    };
  }
}
