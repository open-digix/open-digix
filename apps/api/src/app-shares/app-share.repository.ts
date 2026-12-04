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

import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import { DATABASE_POOL } from '../database/database.module';
import type {
  AppShare,
  AppShareMutationInput,
  AppShareStatus,
  AppShareUpdateInput,
  IncomingAppShare,
} from './app-share.types';

export type ShareWriter = Pick<PoolClient, 'query'>;

interface AppShareRow extends QueryResultRow {
  id: string;
  tenant_id: string;
  source_application_id: string;
  target_application_id: string;
  resource_type: string;
  allowed_actions: ('read' | 'write')[];
  write_actions: string[];
  record_scope: AppShare['recordScope'];
  target_roles: string[];
  status: AppShareStatus;
  revision: number;
  created_by_membership_id: string;
  approved_by_membership_id: string;
  created_at: Date;
  updated_at: Date;
  revoked_at: Date | null;
  record_ids: string[];
}

interface IncomingAppShareRow extends AppShareRow {
  source_application_name: string;
  record_summaries: IncomingAppShare['recordSummaries'];
}

const columns = `
  s.id,
  s.tenant_id,
  s.source_application_id,
  s.target_application_id,
  s.resource_type,
  s.allowed_actions,
  s.write_actions,
  s.record_scope,
  s.target_roles,
  s.status,
  s.revision,
  s.created_by_membership_id,
  s.approved_by_membership_id,
  s.created_at,
  s.updated_at,
  s.revoked_at,
  COALESCE(
    array_agg(r.record_id) FILTER (WHERE r.record_id IS NOT NULL),
    ARRAY[]::uuid[]
  ) AS record_ids`;

function notFound(): never {
  throw new NotFoundException({
    error: { code: 'APP_SHARE_NOT_FOUND', message: 'App share not found.' },
  });
}

function revisionConflict(): never {
  throw new ConflictException({
    error: {
      code: 'APP_SHARE_REVISION_CONFLICT',
      message: 'The app share was changed by another request.',
    },
  });
}

function mapRow(row: AppShareRow): AppShare {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    sourceApplicationId: row.source_application_id,
    targetApplicationId: row.target_application_id,
    resourceType: row.resource_type,
    allowedActions: row.allowed_actions,
    writeActions: row.write_actions,
    recordScope: row.record_scope,
    targetRoles: row.target_roles,
    status: row.status,
    revision: row.revision,
    createdByMembershipId: row.created_by_membership_id,
    approvedByMembershipId: row.approved_by_membership_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    revokedAt: row.revoked_at,
  };
}

function mapIncomingRow(row: IncomingAppShareRow): IncomingAppShare {
  return {
    ...mapRow(row),
    sourceApplicationName: row.source_application_name,
    recordSummaries: row.record_summaries ?? [],
  };
}

@Injectable()
export class AppShareRepository {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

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

  async findById(tenantId: string, shareId: string): Promise<AppShare | null> {
    const result = await this.pool.query<AppShareRow>(
      `SELECT ${columns}
       FROM app_shares s
       LEFT JOIN app_share_record_ids r
         ON r.tenant_id = s.tenant_id AND r.share_id = s.id
       WHERE s.tenant_id = $1 AND s.id = $2
       GROUP BY s.id`,
      [tenantId, shareId],
    );
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  }

  async findByIdForUpdate(
    writer: ShareWriter,
    tenantId: string,
    shareId: string,
  ): Promise<AppShare | null> {
    const result = await writer.query<AppShareRow>(
      `SELECT s.*,
         ARRAY(
           SELECT r.record_id
           FROM app_share_record_ids r
           WHERE r.tenant_id = s.tenant_id AND r.share_id = s.id
         ) AS record_ids
       FROM app_shares s
       WHERE s.tenant_id = $1 AND s.id = $2
       FOR UPDATE`,
      [tenantId, shareId],
    );
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  }

  async list(tenantId: string, applicationId: string): Promise<AppShare[]> {
    const result = await this.pool.query<AppShareRow>(
      `SELECT ${columns}
       FROM app_shares s
       LEFT JOIN app_share_record_ids r
         ON r.tenant_id = s.tenant_id AND r.share_id = s.id
       WHERE s.tenant_id = $1
         AND s.source_application_id = $2
       GROUP BY s.id
       ORDER BY s.updated_at DESC, s.id DESC`,
      [tenantId, applicationId],
    );
    return result.rows.map(mapRow);
  }

  async listIncoming(
    tenantId: string,
    targetApplicationId: string,
    membershipId: string,
  ): Promise<IncomingAppShare[]> {
    const result = await this.pool.query<IncomingAppShareRow>(
      `SELECT ${columns},
         source.name AS source_application_name,
         COALESCE(
           jsonb_agg(
             DISTINCT jsonb_build_object(
               'id', m.id,
               'sku', m.sku,
               'name', m.name,
               'unit', m.unit,
               'note', m.note,
               'version', m.lock_version
             )
           ) FILTER (WHERE m.id IS NOT NULL),
           '[]'::jsonb
         ) AS record_summaries
       FROM app_shares s
       JOIN applications source
         ON source.tenant_id = s.tenant_id
        AND source.id = s.source_application_id
       JOIN app_membership_roles amr
         ON amr.tenant_id = s.tenant_id
        AND amr.application_id = s.target_application_id
        AND amr.membership_id = $3
       JOIN application_roles ar
         ON ar.tenant_id = amr.tenant_id
        AND ar.application_id = amr.application_id
        AND ar.id = amr.role_id
        AND ar.code = ANY(s.target_roles)
       LEFT JOIN app_share_record_ids r
         ON r.tenant_id = s.tenant_id AND r.share_id = s.id
       LEFT JOIN materials m
         ON m.tenant_id = r.tenant_id
        AND m.application_id = r.source_application_id
        AND m.id = r.record_id
       WHERE s.tenant_id = $1
         AND s.target_application_id = $2
         AND s.status = 'active'
         AND s.resource_type = 'materials'
       GROUP BY s.id, source.name
       ORDER BY s.updated_at DESC, s.id DESC`,
      [tenantId, targetApplicationId, membershipId],
    );
    return result.rows.map(mapIncomingRow);
  }

  async create(
    writer: ShareWriter,
    tenantId: string,
    membershipId: string,
    input: AppShareMutationInput,
  ): Promise<AppShare> {
    const result = await writer.query<AppShareRow>(
      `INSERT INTO app_shares (
         tenant_id, source_application_id, target_application_id,
         resource_type, allowed_actions, write_actions, record_scope,
         target_roles, created_by_membership_id, approved_by_membership_id
       ) VALUES ($1, $2, $3, $4, $5::text[], $6::text[], $7::jsonb, $8::text[], $9, $9)
       RETURNING *, ARRAY[]::uuid[] AS record_ids`,
      [
        tenantId,
        input.sourceApplicationId,
        input.targetApplicationId,
        input.resourceType,
        input.allowedActions,
        input.writeActions,
        JSON.stringify({ type: 'ids', ids: input.recordIds }),
        input.targetRoles,
        membershipId,
      ],
    );
    const share = result.rows[0];
    await this.insertRecordIds(writer, tenantId, share.id, input);
    return {
      ...mapRow(share),
      recordScope: { type: 'ids', ids: [...input.recordIds] },
    };
  }

  async update(
    writer: ShareWriter,
    tenantId: string,
    shareId: string,
    input: AppShareUpdateInput,
  ): Promise<AppShare> {
    const current = await this.lock(writer, tenantId, shareId);
    if (
      current.status !== 'active' ||
      current.revision !== input.expectedRevision
    ) {
      return revisionConflict();
    }
    const result = await writer.query<AppShareRow>(
      `UPDATE app_shares
       SET resource_type = $3,
           allowed_actions = $4::text[],
           write_actions = $5::text[],
           record_scope = $6::jsonb,
           target_roles = $7::text[],
           revision = revision + 1,
           updated_at = now()
       WHERE tenant_id = $1 AND id = $2
       RETURNING *, ARRAY[]::uuid[] AS record_ids`,
      [
        tenantId,
        shareId,
        input.resourceType,
        input.allowedActions,
        input.writeActions,
        JSON.stringify({ type: 'ids', ids: input.recordIds }),
        input.targetRoles,
      ],
    );
    await writer.query(
      `DELETE FROM app_share_record_ids WHERE tenant_id = $1 AND share_id = $2`,
      [tenantId, shareId],
    );
    await this.insertRecordIds(writer, tenantId, shareId, {
      sourceApplicationId: current.sourceApplicationId,
      recordIds: input.recordIds,
    });
    return {
      ...mapRow(result.rows[0]),
      recordScope: { type: 'ids', ids: [...input.recordIds] },
    };
  }

  async revoke(
    writer: ShareWriter,
    tenantId: string,
    shareId: string,
    expectedRevision: number,
  ): Promise<AppShare> {
    const current = await this.lock(writer, tenantId, shareId);
    if (current.status !== 'active' || current.revision !== expectedRevision) {
      return revisionConflict();
    }
    const result = await writer.query<AppShareRow>(
      `UPDATE app_shares
       SET status = 'revoked', revision = revision + 1,
           revoked_at = now(), updated_at = now()
       WHERE tenant_id = $1 AND id = $2
       RETURNING *, ARRAY[]::uuid[] AS record_ids`,
      [tenantId, shareId],
    );
    return {
      ...mapRow(result.rows[0]),
      recordScope: current.recordScope,
    };
  }

  private async lock(
    writer: ShareWriter,
    tenantId: string,
    shareId: string,
  ): Promise<AppShare> {
    const result = await writer.query<AppShareRow>(
      `SELECT s.*
       FROM app_shares s
       WHERE s.tenant_id = $1 AND s.id = $2
       FOR UPDATE`,
      [tenantId, shareId],
    );
    const row = result.rows[0];
    if (!row) return notFound();

    const records = await writer.query<{ record_id: string }>(
      `SELECT record_id
       FROM app_share_record_ids
       WHERE tenant_id = $1
         AND share_id = $2
         AND source_application_id = $3
       ORDER BY record_id`,
      [tenantId, shareId, row.source_application_id],
    );
    return mapRow({
      ...row,
      record_ids: records.rows.map((item) => item.record_id),
    });
  }

  private async insertRecordIds(
    writer: ShareWriter,
    tenantId: string,
    shareId: string,
    input: Pick<AppShareMutationInput, 'sourceApplicationId' | 'recordIds'>,
  ): Promise<void> {
    await writer.query(
      `INSERT INTO app_share_record_ids (
         tenant_id, share_id, source_application_id, record_id
       )
       SELECT $1, $2, $3, record_id
       FROM unnest($4::uuid[]) AS record_id`,
      [tenantId, shareId, input.sourceApplicationId, input.recordIds],
    );
  }
}
