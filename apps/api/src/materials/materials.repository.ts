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
import { encodeMaterialCursor } from './materials.cursor';
import type {
  MaterialListCursor,
  MaterialListResult,
  MaterialRecord,
} from './materials.types';

interface MaterialRow extends QueryResultRow {
  id: string;
  tenant_id: string;
  application_id: string;
  application_version_id: string;
  sku: string;
  name: string;
  unit: string;
  note: string | null;
  created_by_membership_id: string;
  lock_version: number;
  created_at: Date;
  created_at_cursor: string;
  updated_at: Date;
}

const MATERIAL_COLUMNS = `
  id,
  tenant_id,
  application_id,
  application_version_id,
  sku,
  name,
  unit,
  note,
  created_by_membership_id,
  lock_version,
  created_at,
  created_at::text AS created_at_cursor,
  updated_at
`;

const SHARED_MATERIAL_COLUMNS = `
  m.id,
  m.tenant_id,
  m.application_id,
  m.application_version_id,
  m.sku,
  m.name,
  m.unit,
  m.note,
  m.created_by_membership_id,
  m.lock_version,
  m.created_at,
  m.created_at::text AS created_at_cursor,
  m.updated_at
`;

@Injectable()
export class MaterialsRepository {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  async getPublishedFeatureStatus(
    tenantId: string,
    applicationId: string,
    featureId: string,
  ): Promise<'missing' | 'disabled' | 'enabled'> {
    const result = await this.pool.query<{ feature_enabled: boolean }>(
      `
        SELECT definition @> $3::jsonb AS feature_enabled
        FROM application_versions
        WHERE tenant_id = $1
          AND application_id = $2
          AND status = 'published'
        ORDER BY version DESC
        LIMIT 1
      `,
      [
        tenantId,
        applicationId,
        JSON.stringify({ features: [{ id: featureId, version: 1 }] }),
      ],
    );

    const row = result.rows[0];
    if (!row) return 'missing';
    return row.feature_enabled ? 'enabled' : 'disabled';
  }

  async create(input: {
    tenantId: string;
    applicationId: string;
    createdByMembershipId: string;
    sku: string;
    name: string;
    unit: string;
    note: string | null;
  }): Promise<MaterialRecord | null> {
    const result = await this.pool.query<MaterialRow>(
      `
        INSERT INTO materials (
          tenant_id,
          application_id,
          application_version_id,
          sku,
          name,
          unit,
          note,
          created_by_membership_id
        )
        SELECT $1, $2, v.id, $3, $4, $5, $6, $7
        FROM application_versions v
        WHERE v.tenant_id = $1
          AND v.application_id = $2
          AND v.status = 'published'
        ORDER BY v.version DESC
        LIMIT 1
        RETURNING ${MATERIAL_COLUMNS}
      `,
      [
        input.tenantId,
        input.applicationId,
        input.sku,
        input.name,
        input.unit,
        input.note,
        input.createdByMembershipId,
      ],
    );
    return result.rows[0] ? toMaterial(result.rows[0]) : null;
  }

  async list(
    tenantId: string,
    applicationId: string,
    limit: number,
    cursor?: MaterialListCursor,
  ): Promise<MaterialListResult> {
    const result = await this.pool.query<MaterialRow>(
      `
        SELECT ${MATERIAL_COLUMNS}
        FROM materials
        WHERE tenant_id = $1
          AND application_id = $2
          AND deleted_at IS NULL
          AND (
            $3::timestamptz IS NULL
            OR (created_at, id) < ($3::timestamptz, $4::uuid)
          )
        ORDER BY created_at DESC, id DESC
        LIMIT $5
      `,
      [
        tenantId,
        applicationId,
        cursor?.createdAt ?? null,
        cursor?.id ?? null,
        limit + 1,
      ],
    );
    const hasNextPage = result.rows.length > limit;
    const rows = hasNextPage ? result.rows.slice(0, limit) : result.rows;
    const lastRow = rows.at(-1);
    return {
      items: rows.map(toMaterial),
      nextCursor:
        hasNextPage && lastRow
          ? encodeMaterialCursor({
              createdAt: lastRow.created_at_cursor,
              id: lastRow.id,
            })
          : null,
    };
  }

  async findById(
    tenantId: string,
    applicationId: string,
    materialId: string,
  ): Promise<MaterialRecord | null> {
    const result = await this.pool.query<MaterialRow>(
      `
        SELECT ${MATERIAL_COLUMNS}
        FROM materials
        WHERE tenant_id = $1 AND application_id = $2 AND id = $3
          AND deleted_at IS NULL
      `,
      [tenantId, applicationId, materialId],
    );
    return result.rows[0] ? toMaterial(result.rows[0]) : null;
  }

  async findBySharedId(input: {
    tenantId: string;
    targetApplicationId: string;
    sourceApplicationId: string;
    shareId: string;
    materialId: string;
    actorMembershipId: string;
    shareRevision: number;
  }): Promise<MaterialRecord | null> {
    const result = await this.pool.query<MaterialRow>(
      `
        SELECT ${SHARED_MATERIAL_COLUMNS}
        FROM materials m
        JOIN app_shares s
          ON s.tenant_id = m.tenant_id
         AND s.source_application_id = m.application_id
         AND s.target_application_id = $2
         AND s.id = $4
         AND s.status = 'active'
         AND s.revision = $6
         AND 'read' = ANY(s.allowed_actions)
         AND s.resource_type = 'materials'
        JOIN app_share_record_ids sr
          ON sr.tenant_id = s.tenant_id
         AND sr.share_id = s.id
         AND sr.source_application_id = m.application_id
         AND sr.record_id = m.id
         AND EXISTS (
           SELECT 1
           FROM app_membership_roles amr
           JOIN application_roles ar
             ON ar.tenant_id = amr.tenant_id
            AND ar.application_id = amr.application_id
            AND ar.id = amr.role_id
           JOIN application_role_permissions arp
             ON arp.tenant_id = ar.tenant_id
            AND arp.application_id = ar.application_id
            AND arp.role_id = ar.id
            AND arp.permission = 'erp.materials.materials.read'
           WHERE amr.tenant_id = s.tenant_id
             AND amr.application_id = s.target_application_id
             AND amr.membership_id = $7
             AND ar.code = ANY(s.target_roles)
         )
        WHERE m.tenant_id = $1
          AND m.application_id = $3
          AND m.id = $5
      `,
      [
        input.tenantId,
        input.targetApplicationId,
        input.sourceApplicationId,
        input.shareId,
        input.materialId,
        input.shareRevision,
        input.actorMembershipId,
      ],
    );
    return result.rows[0] ? toMaterial(result.rows[0]) : null;
  }

  async updateNoteIfVersionMatches(input: {
    tenantId: string;
    applicationId: string;
    materialId: string;
    note: string;
    expectedVersion: number;
  }): Promise<MaterialRecord | null> {
    const result = await this.pool.query<MaterialRow>(
      `
        UPDATE materials
        SET note = $4,
            lock_version = lock_version + 1,
            updated_at = now()
        WHERE tenant_id = $1
          AND application_id = $2
          AND id = $3
          AND lock_version = $5
          AND deleted_at IS NULL
        RETURNING ${MATERIAL_COLUMNS}
      `,
      [
        input.tenantId,
        input.applicationId,
        input.materialId,
        input.note,
        input.expectedVersion,
      ],
    );
    return result.rows[0] ? toMaterial(result.rows[0]) : null;
  }

  async updateSharedNoteIfVersionMatches(input: {
    tenantId: string;
    targetApplicationId: string;
    sourceApplicationId: string;
    shareId: string;
    materialId: string;
    note: string;
    expectedVersion: number;
    actorMembershipId: string;
    shareRevision: number;
  }): Promise<MaterialRecord | null> {
    const result = await this.pool.query<MaterialRow>(
      `
        UPDATE materials m
        SET note = $6,
            lock_version = m.lock_version + 1,
            updated_at = now()
        FROM app_shares s
        JOIN app_share_record_ids sr
          ON sr.tenant_id = s.tenant_id
         AND sr.share_id = s.id
         AND sr.source_application_id = s.source_application_id
        WHERE m.tenant_id = $1
          AND m.application_id = $3
          AND m.id = $5
          AND m.lock_version = $7
          AND s.tenant_id = m.tenant_id
          AND s.source_application_id = m.application_id
          AND s.target_application_id = $2
          AND s.id = $4
          AND s.status = 'active'
          AND s.revision = $8
          AND s.resource_type = 'materials'
          AND 'write' = ANY(s.allowed_actions)
          AND 'update_note' = ANY(s.write_actions)
          AND sr.record_id = m.id
          AND EXISTS (
            SELECT 1
            FROM app_membership_roles amr
            JOIN application_roles ar
              ON ar.tenant_id = amr.tenant_id
             AND ar.application_id = amr.application_id
             AND ar.id = amr.role_id
            JOIN application_role_permissions arp
              ON arp.tenant_id = ar.tenant_id
             AND arp.application_id = ar.application_id
             AND arp.role_id = ar.id
             AND arp.permission = 'erp.materials.materials.update_note'
            WHERE amr.tenant_id = s.tenant_id
              AND amr.application_id = s.target_application_id
              AND amr.membership_id = $9
              AND ar.code = ANY(s.target_roles)
          )
        RETURNING ${SHARED_MATERIAL_COLUMNS}
      `,
      [
        input.tenantId,
        input.targetApplicationId,
        input.sourceApplicationId,
        input.shareId,
        input.materialId,
        input.note,
        input.expectedVersion,
        input.shareRevision,
        input.actorMembershipId,
      ],
    );
    return result.rows[0] ? toMaterial(result.rows[0]) : null;
  }

  /**
   * Soft-delete (migration 0208). The row stays in the table and can be
   * restored; there is no hard-delete. Only a live row at the expected
   * version can be deleted.
   */
  async softDeleteIfVersionMatches(input: {
    tenantId: string;
    applicationId: string;
    materialId: string;
    expectedVersion: number;
    deletedByMembershipId: string;
  }): Promise<MaterialRecord | null> {
    const result = await this.pool.query<MaterialRow>(
      `
        UPDATE materials
        SET deleted_at = now(),
            deleted_by_membership_id = $4,
            lock_version = lock_version + 1,
            updated_at = now()
        WHERE tenant_id = $1
          AND application_id = $2
          AND id = $3
          AND lock_version = $5
          AND deleted_at IS NULL
        RETURNING ${MATERIAL_COLUMNS}
      `,
      [
        input.tenantId,
        input.applicationId,
        input.materialId,
        input.deletedByMembershipId,
        input.expectedVersion,
      ],
    );
    return result.rows[0] ? toMaterial(result.rows[0]) : null;
  }

  async restoreIfVersionMatches(input: {
    tenantId: string;
    applicationId: string;
    materialId: string;
  }): Promise<MaterialRecord | null> {
    const result = await this.pool.query<MaterialRow>(
      `
        UPDATE materials
        SET deleted_at = NULL,
            deleted_by_membership_id = NULL,
            lock_version = lock_version + 1,
            updated_at = now()
        WHERE tenant_id = $1
          AND application_id = $2
          AND id = $3
          AND deleted_at IS NOT NULL
        RETURNING ${MATERIAL_COLUMNS}
      `,
      [input.tenantId, input.applicationId, input.materialId],
    );
    return result.rows[0] ? toMaterial(result.rows[0]) : null;
  }

  async currentVersion(
    tenantId: string,
    applicationId: string,
    materialId: string,
  ): Promise<number | null> {
    const result = await this.pool.query<{ lock_version: number }>(
      `
        SELECT lock_version
        FROM materials
        WHERE tenant_id = $1 AND application_id = $2 AND id = $3
          AND deleted_at IS NULL
      `,
      [tenantId, applicationId, materialId],
    );
    return result.rows[0]?.lock_version ?? null;
  }

  async currentSharedVersion(input: {
    tenantId: string;
    targetApplicationId: string;
    sourceApplicationId: string;
    shareId: string;
    materialId: string;
    actorMembershipId: string;
    shareRevision: number;
  }): Promise<number | null> {
    const result = await this.pool.query<{ lock_version: number }>(
      `
        SELECT m.lock_version
        FROM materials m
        JOIN app_shares s
          ON s.tenant_id = m.tenant_id
         AND s.source_application_id = m.application_id
         AND s.target_application_id = $2
         AND s.id = $4
         AND s.status = 'active'
         AND s.revision = $6
         AND 'write' = ANY(s.allowed_actions)
         AND 'update_note' = ANY(s.write_actions)
         AND s.resource_type = 'materials'
        JOIN app_share_record_ids sr
          ON sr.tenant_id = s.tenant_id
         AND sr.share_id = s.id
         AND sr.source_application_id = m.application_id
         AND sr.record_id = m.id
         AND EXISTS (
           SELECT 1
           FROM app_membership_roles amr
           JOIN application_roles ar
             ON ar.tenant_id = amr.tenant_id
            AND ar.application_id = amr.application_id
            AND ar.id = amr.role_id
           JOIN application_role_permissions arp
             ON arp.tenant_id = ar.tenant_id
            AND arp.application_id = ar.application_id
            AND arp.role_id = ar.id
            AND arp.permission = 'erp.materials.materials.update_note'
           WHERE amr.tenant_id = s.tenant_id
             AND amr.application_id = s.target_application_id
             AND amr.membership_id = $7
             AND ar.code = ANY(s.target_roles)
         )
        WHERE m.tenant_id = $1
          AND m.application_id = $3
          AND m.id = $5
      `,
      [
        input.tenantId,
        input.targetApplicationId,
        input.sourceApplicationId,
        input.shareId,
        input.materialId,
        input.shareRevision,
        input.actorMembershipId,
      ],
    );
    return result.rows[0]?.lock_version ?? null;
  }
}

function toMaterial(row: MaterialRow): MaterialRecord {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    applicationId: row.application_id,
    applicationVersionId: row.application_version_id,
    sku: row.sku,
    name: row.name,
    unit: row.unit,
    note: row.note,
    createdByMembershipId: row.created_by_membership_id,
    lockVersion: row.lock_version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
