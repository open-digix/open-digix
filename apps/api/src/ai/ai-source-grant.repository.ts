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
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import { DATABASE_POOL } from '../database/database.module';
import type { AiScope, ResolvedSharedSource } from './ai.types';
import type { AiSourceGrant } from './ai-source.types';

interface SharedSourceRow extends QueryResultRow {
  source_id: string;
  source_version: number;
  source_auth_revision: number;
  owner_application_id: string;
  policy_stamp: string;
}

interface AiSourceGrantRow extends QueryResultRow {
  id: string;
  tenant_id: string;
  source_application_id: string;
  source_id: string;
  target_application_id: string;
  target_application_version_id: string;
  app_share_id: string;
  status: 'active' | 'revoked';
  revision: number;
  approved_by_membership_id: string;
  created_by_membership_id: string;
  created_at: Date;
  updated_at: Date;
  revoked_at: Date | null;
}

function mapGrant(row: AiSourceGrantRow): AiSourceGrant {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    sourceApplicationId: row.source_application_id,
    sourceId: row.source_id,
    targetApplicationId: row.target_application_id,
    targetApplicationVersionId: row.target_application_version_id,
    appShareId: row.app_share_id,
    status: row.status,
    revision: row.revision,
    approvedByMembershipId: row.approved_by_membership_id,
    createdByMembershipId: row.created_by_membership_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    revokedAt: row.revoked_at,
  };
}

const SHARED_SOURCE_ELIGIBILITY = `
  s.status = 'active'
  AND g.status = 'active'
  AND share.status = 'active'
  AND share.resource_type = 'materials'
  AND 'read' = ANY(share.allowed_actions)
  AND tm.status = 'active'
  AND owner_tm.status = 'active'
  AND target_role.code = ANY(share.target_roles)
  AND target_permission.permission = 'ai.ask'
  AND owner_permission.permission = 'ai.sources.manage'
  AND source_version.status = 'published'
  AND EXISTS (
    SELECT 1
    FROM stored_files f
    JOIN business_records r
      ON r.tenant_id = f.tenant_id
     AND r.id = f.record_id
     JOIN ai_material_source_links link
       ON link.tenant_id = s.tenant_id
      AND link.application_id = s.application_id
      AND link.application_version_id = s.application_version_id
      AND link.source_id = s.id
     JOIN app_share_record_ids shared_record
       ON shared_record.tenant_id = link.tenant_id
      AND shared_record.share_id = share.id
      AND shared_record.source_application_id = link.application_id
      AND shared_record.record_id = link.material_id
    WHERE f.tenant_id = s.tenant_id
      AND f.id = s.stored_file_id
      AND f.scan_status = 'clean'
       AND r.application_id = s.application_id
       AND r.application_version_id = s.application_version_id
       AND r.requester_membership_id = s.selected_by_membership_id
       AND EXISTS (
         SELECT 1 FROM application_role_permissions material_permission
         JOIN app_membership_roles material_role
           ON material_role.tenant_id = material_permission.tenant_id
          AND material_role.application_id = material_permission.application_id
          AND material_role.role_id = material_permission.role_id
         WHERE material_role.tenant_id = s.tenant_id
           AND material_role.application_id = s.application_id
           AND material_role.membership_id = s.selected_by_membership_id
           AND material_permission.permission = 'erp.materials.materials.read'
       )
  )`;

/** Reads the live policy used by SharedSourceResolver.
 *
 * This repository deliberately does not reuse the generic app-share listing
 * query: AI needs an additional grant and owner approval, and it must bind a
 * source to the target application version and current role permissions.
 */
@Injectable()
export class AiSourceGrantRepository {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  async linkMaterial(
    writer: PoolClient,
    input: {
      tenantId: string;
      applicationId: string;
      sourceId: string;
      materialId: string;
      membershipId: string;
    },
  ): Promise<string | null> {
    const result = await writer.query<{ id: string }>(
      `INSERT INTO ai_material_source_links (
         tenant_id, application_id, application_version_id,
         material_id, source_id, created_by_membership_id
       )
       SELECT s.tenant_id, s.application_id, s.application_version_id,
              m.id, s.id, $5
       FROM knowledge_sources s
       JOIN stored_files f
         ON f.tenant_id = s.tenant_id AND f.id = s.stored_file_id
       JOIN business_records r
         ON r.tenant_id = f.tenant_id AND r.id = f.record_id
       JOIN materials m
         ON m.tenant_id = s.tenant_id AND m.application_id = s.application_id
        AND m.application_version_id = s.application_version_id AND m.id = $4
       JOIN application_versions v
         ON v.tenant_id = s.tenant_id AND v.application_id = s.application_id
        AND v.id = s.application_version_id
       WHERE s.tenant_id = $1 AND s.application_id = $2 AND s.id = $3
         AND s.kind = 'file' AND s.status = 'active'
         AND s.selected_by_membership_id = $5
         AND r.requester_membership_id = $5
         AND r.application_id = s.application_id
         AND r.application_version_id = s.application_version_id
         AND f.scan_status = 'clean' AND v.status = 'published'
       ON CONFLICT (tenant_id, application_id, source_id, material_id)
       DO UPDATE SET material_id = EXCLUDED.material_id
       RETURNING id`,
      [
        input.tenantId,
        input.applicationId,
        input.sourceId,
        input.materialId,
        input.membershipId,
      ],
    );
    return result.rows[0]?.id ?? null;
  }

  async unlinkMaterial(
    writer: PoolClient,
    tenantId: string,
    applicationId: string,
    sourceId: string,
    materialId: string,
    membershipId: string,
  ): Promise<void> {
    await writer.query(
      `DELETE FROM ai_material_source_links link
       USING knowledge_sources s
       WHERE link.tenant_id = $1 AND link.application_id = $2
         AND link.source_id = $3 AND link.material_id = $4
         AND s.tenant_id = link.tenant_id
         AND s.application_id = link.application_id AND s.id = link.source_id
         AND s.selected_by_membership_id = $5`,
      [tenantId, applicationId, sourceId, materialId, membershipId],
    );
  }

  async findEligible(
    scope: AiScope,
    sourceIds: readonly string[] | null,
  ): Promise<ResolvedSharedSource[]> {
    if (sourceIds?.length === 0) return [];

    const result = await this.pool.query<SharedSourceRow>(
      `SELECT DISTINCT ON (s.id)
         s.id AS source_id,
         s.version AS source_version,
         s.auth_revision AS source_auth_revision,
         s.application_id AS owner_application_id,
         concat_ws(':',
           s.id,
           s.auth_revision,
           g.id,
           g.revision,
           share.id,
           share.revision,
            scope_version.id,
            (SELECT string_agg(link.id::text, ',' ORDER BY link.id)
             FROM ai_material_source_links link
             JOIN app_share_record_ids sr
               ON sr.tenant_id = link.tenant_id
              AND sr.source_application_id = link.application_id
              AND sr.record_id = link.material_id
              AND sr.share_id = share.id
             WHERE link.tenant_id = s.tenant_id
               AND link.application_id = s.application_id
               AND link.application_version_id = s.application_version_id
               AND link.source_id = s.id)
          ) AS policy_stamp
       FROM knowledge_sources s
       JOIN knowledge_source_grants g
         ON g.tenant_id = s.tenant_id
        AND g.source_application_id = s.application_id
        AND g.source_id = s.id
       JOIN app_shares share
         ON share.tenant_id = g.tenant_id
        AND share.id = g.app_share_id
        AND share.source_application_id = g.source_application_id
        AND share.target_application_id = g.target_application_id
       JOIN application_versions scope_version
         ON scope_version.tenant_id = g.tenant_id
        AND scope_version.application_id = g.target_application_id
        AND scope_version.id = g.target_application_version_id
       JOIN application_versions source_version
         ON source_version.tenant_id = s.tenant_id
        AND source_version.application_id = s.application_id
        AND source_version.id = s.application_version_id
       JOIN applications target_application
         ON target_application.tenant_id = g.tenant_id
        AND target_application.id = g.target_application_id
       JOIN applications source_application
         ON source_application.tenant_id = s.tenant_id
        AND source_application.id = s.application_id
       JOIN tenant_memberships tm
         ON tm.tenant_id = g.tenant_id AND tm.id = $4
       JOIN app_membership_roles target_membership_role
         ON target_membership_role.tenant_id = tm.tenant_id
        AND target_membership_role.membership_id = tm.id
        AND target_membership_role.application_id = g.target_application_id
       JOIN application_roles target_role
         ON target_role.tenant_id = target_membership_role.tenant_id
        AND target_role.application_id = target_membership_role.application_id
        AND target_role.id = target_membership_role.role_id
       JOIN application_role_permissions target_permission
         ON target_permission.tenant_id = target_membership_role.tenant_id
        AND target_permission.application_id = target_membership_role.application_id
        AND target_permission.role_id = target_membership_role.role_id
       JOIN tenant_memberships owner_tm
         ON owner_tm.tenant_id = g.tenant_id
        AND owner_tm.id = s.selected_by_membership_id
       JOIN app_membership_roles owner_membership_role
         ON owner_membership_role.tenant_id = owner_tm.tenant_id
        AND owner_membership_role.membership_id = owner_tm.id
        AND owner_membership_role.application_id = g.source_application_id
       JOIN application_role_permissions owner_permission
         ON owner_permission.tenant_id = owner_membership_role.tenant_id
        AND owner_permission.application_id = owner_membership_role.application_id
        AND owner_permission.role_id = owner_membership_role.role_id
       WHERE s.tenant_id = $1
         AND g.target_application_id = $2
         AND g.target_application_version_id = $3
         AND ($5::uuid[] IS NULL OR s.id = ANY($5::uuid[]))
         AND target_application.status = 'active'
         AND source_application.status = 'active'
         AND scope_version.status = 'published'
         AND ${SHARED_SOURCE_ELIGIBILITY}
       ORDER BY s.id, g.updated_at DESC, g.id DESC
       LIMIT 100`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.applicationVersionId,
        scope.membershipId,
        sourceIds,
      ],
    );

    const unique = new Map<string, ResolvedSharedSource>();
    for (const row of result.rows) {
      if (!unique.has(row.source_id)) {
        unique.set(row.source_id, {
          sourceId: row.source_id,
          version: row.source_version,
          authRevision: row.source_auth_revision,
          ownerApplicationId: row.owner_application_id,
          policyStamp: row.policy_stamp,
        });
      }
    }
    if (sourceIds === null) return [...unique.values()].slice(0, 20);
    return sourceIds.flatMap((sourceId) => {
      const source = unique.get(sourceId);
      return source ? [source] : [];
    });
  }

  async transaction<T>(
    operation: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await operation(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async create(
    writer: PoolClient,
    input: {
      readonly tenantId: string;
      readonly sourceApplicationId: string;
      readonly sourceId: string;
      readonly targetApplicationId: string;
      readonly targetApplicationVersionId: string;
      readonly appShareId: string;
      readonly membershipId: string;
    },
  ): Promise<AiSourceGrant> {
    const existing = await writer.query<AiSourceGrantRow>(
      `SELECT * FROM knowledge_source_grants
       WHERE tenant_id = $1 AND source_application_id = $2 AND source_id = $3
         AND target_application_id = $4 AND target_application_version_id = $5
         AND app_share_id = $6
       FOR UPDATE`,
      [
        input.tenantId,
        input.sourceApplicationId,
        input.sourceId,
        input.targetApplicationId,
        input.targetApplicationVersionId,
        input.appShareId,
      ],
    );
    if (existing.rows[0]) {
      if (existing.rows[0].status === 'revoked') {
        throw new Error('AI_SOURCE_GRANT_REVOKED');
      }
      return mapGrant(existing.rows[0]);
    }

    const result = await writer.query<AiSourceGrantRow>(
      `INSERT INTO knowledge_source_grants (
         tenant_id, source_application_id, source_id, target_application_id,
         target_application_version_id, app_share_id, approved_by_membership_id,
         created_by_membership_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$7)
       RETURNING *`,
      [
        input.tenantId,
        input.sourceApplicationId,
        input.sourceId,
        input.targetApplicationId,
        input.targetApplicationVersionId,
        input.appShareId,
        input.membershipId,
      ],
    );
    return mapGrant(result.rows[0]);
  }

  async revoke(
    writer: PoolClient,
    tenantId: string,
    sourceApplicationId: string,
    sourceId: string,
    grantId: string,
  ): Promise<AiSourceGrant> {
    const current = await writer.query<AiSourceGrantRow>(
      `SELECT * FROM knowledge_source_grants
       WHERE tenant_id = $1 AND source_application_id = $2
         AND source_id = $3 AND id = $4
       FOR UPDATE`,
      [tenantId, sourceApplicationId, sourceId, grantId],
    );
    if (!current.rows[0]) {
      throw new Error('AI_SOURCE_GRANT_NOT_FOUND');
    }
    if (current.rows[0].status === 'revoked') return mapGrant(current.rows[0]);
    const result = await writer.query<AiSourceGrantRow>(
      `UPDATE knowledge_source_grants
       SET status = 'revoked', revision = revision + 1,
           revoked_at = now(), updated_at = now()
       WHERE tenant_id = $1 AND source_application_id = $2
         AND source_id = $3 AND id = $4
       RETURNING *`,
      [tenantId, sourceApplicationId, sourceId, grantId],
    );
    return mapGrant(result.rows[0]);
  }
}
