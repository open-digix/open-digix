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

import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { AiConfig } from './ai.config';
import type { AiScope, EmbeddingModel, ResolvedSharedSource } from './ai.types';
import { AiUnavailableError } from './ai.types';
import type { IndexSource } from './knowledge-source.reader';
import type { TextChunk } from './chunk-text';
import { validateVectors } from './third-party-ai.adapter';
import type { AiSourceDetail, AiSourceListItem } from './ai-source.types';

export interface IndexJob {
  id: string;
  tenant_id: string;
  application_id: string;
  source_id: string;
  auth_revision: number;
  content_hash: string;
  kind: 'index' | 'delete';
  model_id: string;
  dimensions: number;
  pipeline_revision: string;
  generation: number;
  attempts: number;
  lease_token: string;
}

export interface SearchChunk {
  id: string;
  source_id: string;
  kind: 'file' | 'published_config';
  stored_file_id: string | null;
  version: number;
  auth_revision: number;
  content: string;
  score: number;
}

export interface SharedSearchChunk extends SearchChunk {
  owner_application_id: string;
  record_id: string;
  title: string;
}

// Repeated inside finalization and retrieval, not just at enqueue/read time.
const SELECTOR_ALLOWED = `
  EXISTS (
    SELECT 1 FROM tenant_memberships tm
    JOIN app_membership_roles amr ON amr.tenant_id = tm.tenant_id
      AND amr.membership_id = tm.id AND amr.application_id = s.application_id
    JOIN application_role_permissions p ON p.tenant_id = amr.tenant_id
      AND p.application_id = amr.application_id AND p.role_id = amr.role_id
    WHERE tm.tenant_id = s.tenant_id AND tm.id = s.selected_by_membership_id
      AND tm.status = 'active' AND p.permission = 'ai.sources.manage'
  )`;

const ORIGIN_ALLOWED = `
  EXISTS (SELECT 1 FROM application_versions v
    JOIN applications a ON a.tenant_id = v.tenant_id AND a.id = v.application_id
    WHERE v.tenant_id = s.tenant_id AND v.application_id = s.application_id
      AND v.id = s.application_version_id AND v.status = 'published'
      AND a.status <> 'retired'
      AND (s.kind <> 'published_config' OR v.version = s.version))
  AND (s.kind <> 'file' OR EXISTS (
    SELECT 1 FROM stored_files f
    LEFT JOIN business_records r
      ON r.tenant_id = f.tenant_id AND r.id = f.record_id
    WHERE f.tenant_id = s.tenant_id AND f.id = s.stored_file_id
      AND f.scan_status = 'clean'
      AND (
        (f.application_id = s.application_id AND f.record_id IS NULL)
        OR (
          r.application_id = s.application_id
          AND r.application_version_id = s.application_version_id
          AND r.requester_membership_id = s.selected_by_membership_id
        )
      )
  ))`;

export class AiIndexRepository {
  constructor(private readonly pool: Pool) {}

  async listSources(
    tenantId: string,
    applicationId: string,
    readableByMembershipId?: string,
  ): Promise<AiSourceListItem[]> {
    const readableFilter = readableByMembershipId
      ? `
       AND s.status <> 'revoked'
       AND ${SELECTOR_ALLOWED}
       AND ${ORIGIN_ALLOWED}
       AND EXISTS (
         SELECT 1 FROM tenant_memberships tm
         JOIN app_membership_roles amr ON amr.tenant_id = tm.tenant_id
           AND amr.membership_id = tm.id AND amr.application_id = s.application_id
         JOIN knowledge_source_roles sr ON sr.tenant_id = amr.tenant_id
           AND sr.application_id = amr.application_id AND sr.role_id = amr.role_id
           AND sr.source_id = s.id
         WHERE tm.tenant_id = s.tenant_id AND tm.id = $3 AND tm.status = 'active'
       )
       AND (
         (s.kind = 'published_config' AND EXISTS (
           SELECT 1 FROM tenant_memberships tm
           JOIN app_membership_roles amr ON amr.tenant_id = tm.tenant_id
             AND amr.membership_id = tm.id AND amr.application_id = s.application_id
           JOIN application_role_permissions p ON p.tenant_id = amr.tenant_id
             AND p.application_id = amr.application_id AND p.role_id = amr.role_id
           WHERE tm.tenant_id = s.tenant_id AND tm.id = $3
             AND tm.status = 'active' AND p.permission = 'app.draft.read'
         ))
         OR (s.kind = 'file' AND EXISTS (
           SELECT 1 FROM stored_files f
           LEFT JOIN business_records r
             ON r.tenant_id = f.tenant_id AND r.id = f.record_id
           WHERE f.tenant_id = s.tenant_id AND f.id = s.stored_file_id
             AND f.scan_status = 'clean'
             AND (
               (f.application_id = s.application_id AND f.record_id IS NULL)
               OR (
                 r.application_id = s.application_id
                 AND r.application_version_id = s.application_version_id
                 AND r.requester_membership_id = $3
               )
             )
         ))
       )`
      : '';
    const params = readableByMembershipId
      ? [tenantId, applicationId, readableByMembershipId]
      : [tenantId, applicationId];
    const result = await this.pool.query<{
      source_id: string;
      application_version_id: string;
      kind: AiSourceListItem['kind'];
      version: number;
      status: AiSourceListItem['status'];
      auth_revision: number;
      selected_by_membership_id: string;
      created_at: Date;
      updated_at: Date;
      reader_roles: unknown;
      job_status:
        'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled' | null;
      job_generation: number | null;
      job_attempts: number | null;
      job_error_code: string | null;
    }>(
      `SELECT s.id AS source_id, s.application_version_id, s.kind, s.version,
              s.status, s.auth_revision, s.selected_by_membership_id,
              s.created_at, s.updated_at,
              COALESCE(
                jsonb_agg(
                  jsonb_build_object('id', r.id, 'code', r.code, 'name', r.name)
                  ORDER BY r.code
                ) FILTER (WHERE r.id IS NOT NULL),
                '[]'::jsonb
              ) AS reader_roles,
              job.status AS job_status, job.generation AS job_generation,
              job.attempts AS job_attempts, job.error_code AS job_error_code
       FROM knowledge_sources s
       LEFT JOIN knowledge_source_roles sr
         ON sr.tenant_id = s.tenant_id
        AND sr.application_id = s.application_id
        AND sr.source_id = s.id
       LEFT JOIN application_roles r
         ON r.tenant_id = sr.tenant_id
        AND r.application_id = sr.application_id
        AND r.id = sr.role_id
       LEFT JOIN LATERAL (
         SELECT j.status, j.generation, j.attempts, j.error_code
         FROM index_jobs j
         WHERE j.tenant_id = s.tenant_id
           AND j.application_id = s.application_id
           AND j.source_id = s.id
         ORDER BY j.generation DESC, j.created_at DESC
         LIMIT 1
       ) job ON true
       WHERE s.tenant_id = $1 AND s.application_id = $2${readableFilter}
       GROUP BY s.id, job.status, job.generation, job.attempts, job.error_code
       ORDER BY s.created_at DESC, s.id DESC`,
      params,
    );

    return result.rows.map((row) => ({
      sourceId: row.source_id,
      applicationVersionId: row.application_version_id,
      kind: row.kind,
      version: row.version,
      status: row.status,
      authRevision: row.auth_revision,
      selectedByMembershipId: row.selected_by_membership_id,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      readerRoles: Array.isArray(row.reader_roles) ? row.reader_roles : [],
      latestJob:
        row.job_status &&
        row.job_generation !== null &&
        row.job_attempts !== null
          ? {
              status: row.job_status,
              generation: row.job_generation,
              attempts: row.job_attempts,
              errorCode: row.job_error_code,
            }
          : null,
    }));
  }

  async getSourceDetail(
    tenantId: string,
    applicationId: string,
    sourceId: string,
    readableByMembershipId?: string,
  ): Promise<AiSourceDetail | null> {
    const readableFilter = readableByMembershipId
      ? `
       AND s.status <> 'revoked'
       AND ${SELECTOR_ALLOWED}
       AND ${ORIGIN_ALLOWED}
       AND EXISTS (
         SELECT 1 FROM tenant_memberships tm
         JOIN app_membership_roles amr ON amr.tenant_id = tm.tenant_id
           AND amr.membership_id = tm.id AND amr.application_id = s.application_id
         JOIN knowledge_source_roles sr ON sr.tenant_id = amr.tenant_id
           AND sr.application_id = amr.application_id AND sr.role_id = amr.role_id
           AND sr.source_id = s.id
         WHERE tm.tenant_id = s.tenant_id AND tm.id = $4 AND tm.status = 'active'
       )
       AND (
         (s.kind = 'published_config' AND EXISTS (
           SELECT 1 FROM tenant_memberships tm
           JOIN app_membership_roles amr ON amr.tenant_id = tm.tenant_id
             AND amr.membership_id = tm.id AND amr.application_id = s.application_id
           JOIN application_role_permissions p ON p.tenant_id = amr.tenant_id
             AND p.application_id = amr.application_id AND p.role_id = amr.role_id
           WHERE tm.tenant_id = s.tenant_id AND tm.id = $4
             AND tm.status = 'active' AND p.permission = 'app.draft.read'
         ))
         OR (s.kind = 'file' AND EXISTS (
           SELECT 1 FROM stored_files f
           LEFT JOIN business_records r
             ON r.tenant_id = f.tenant_id AND r.id = f.record_id
           WHERE f.tenant_id = s.tenant_id AND f.id = s.stored_file_id
             AND f.scan_status = 'clean'
             AND (
               (f.application_id = s.application_id AND f.record_id IS NULL)
               OR (
                 r.application_id = s.application_id
                 AND r.application_version_id = s.application_version_id
                 AND r.requester_membership_id = $4
               )
             )
         ))
       )`
      : '';
    const params = readableByMembershipId
      ? [tenantId, applicationId, sourceId, readableByMembershipId]
      : [tenantId, applicationId, sourceId];
    const result = await this.pool.query<{
      source_id: string;
      application_version_id: string;
      kind: AiSourceDetail['kind'];
      stored_file_id: string | null;
      version: number;
      status: AiSourceDetail['status'];
      auth_revision: number;
      selected_by_membership_id: string;
      content_hash: string;
      created_at: Date;
      updated_at: Date;
      reader_roles: unknown;
      job_status:
        'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled' | null;
      job_generation: number | null;
      job_attempts: number | null;
      job_error_code: string | null;
      chunk_count: number;
      chunks: unknown;
    }>(
      `SELECT s.id AS source_id, s.application_version_id, s.kind,
              s.stored_file_id, s.version, s.status, s.auth_revision,
              s.selected_by_membership_id, s.content_hash,
              s.created_at, s.updated_at,
              COALESCE(
                jsonb_agg(
                  jsonb_build_object('id', r.id, 'code', r.code, 'name', r.name)
                  ORDER BY r.code
                ) FILTER (WHERE r.id IS NOT NULL),
                '[]'::jsonb
              ) AS reader_roles,
              job.status AS job_status, job.generation AS job_generation,
              job.attempts AS job_attempts, job.error_code AS job_error_code,
              COALESCE(stats.chunk_count, 0)::int AS chunk_count,
              COALESCE(previews.chunks, '[]'::jsonb) AS chunks
       FROM knowledge_sources s
       LEFT JOIN knowledge_source_roles sr
         ON sr.tenant_id = s.tenant_id
        AND sr.application_id = s.application_id
        AND sr.source_id = s.id
       LEFT JOIN application_roles r
         ON r.tenant_id = sr.tenant_id
        AND r.application_id = sr.application_id
        AND r.id = sr.role_id
       LEFT JOIN LATERAL (
         SELECT j.status, j.generation, j.attempts, j.error_code
         FROM index_jobs j
         WHERE j.tenant_id = s.tenant_id
           AND j.application_id = s.application_id
           AND j.source_id = s.id
         ORDER BY j.generation DESC, j.created_at DESC
         LIMIT 1
       ) job ON true
       LEFT JOIN LATERAL (
         SELECT count(*)::int AS chunk_count
         FROM knowledge_chunks c
         WHERE s.status = 'active'
           AND c.tenant_id = s.tenant_id
           AND c.application_id = s.application_id
           AND c.source_id = s.id
           AND c.generation_id = s.current_generation_id
       ) stats ON true
       LEFT JOIN LATERAL (
         SELECT jsonb_agg(
           jsonb_build_object(
             'id', preview.id,
             'ordinal', preview.ordinal,
             'contentHash', preview.content_hash,
             'preview', preview.preview
           ) ORDER BY preview.ordinal
         ) AS chunks
         FROM (
           SELECT c.id, c.ordinal, c.content_hash,
                  substring(c.content FROM 1 FOR 320) AS preview
           FROM knowledge_chunks c
           WHERE s.status = 'active'
             AND c.tenant_id = s.tenant_id
             AND c.application_id = s.application_id
             AND c.source_id = s.id
             AND c.generation_id = s.current_generation_id
           ORDER BY c.ordinal
           LIMIT 100
         ) preview
       ) previews ON true
       WHERE s.tenant_id = $1 AND s.application_id = $2 AND s.id = $3${readableFilter}
       GROUP BY s.id, job.status, job.generation, job.attempts,
                job.error_code, stats.chunk_count, previews.chunks`,
      params,
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      sourceId: row.source_id,
      applicationVersionId: row.application_version_id,
      kind: row.kind,
      version: row.version,
      status: row.status,
      authRevision: row.auth_revision,
      selectedByMembershipId: row.selected_by_membership_id,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      readerRoles: Array.isArray(row.reader_roles) ? row.reader_roles : [],
      latestJob:
        row.job_status &&
        row.job_generation !== null &&
        row.job_attempts !== null
          ? {
              status: row.job_status,
              generation: row.job_generation,
              attempts: row.job_attempts,
              errorCode: row.job_error_code,
            }
          : null,
      storedFileId: row.stored_file_id,
      contentHash: row.content_hash,
      chunkCount: row.chunk_count,
      chunks: Array.isArray(row.chunks) ? row.chunks : [],
    };
  }

  async publishedVersion(
    tenantId: string,
    applicationId: string,
  ): Promise<string | null> {
    const result = await this.pool.query<{ id: string }>(
      `SELECT v.id FROM application_versions v
       JOIN applications a ON a.tenant_id = v.tenant_id AND a.id = v.application_id
       WHERE v.tenant_id = $1 AND v.application_id = $2
         AND v.status = 'published' AND a.status <> 'retired'
       ORDER BY v.version DESC LIMIT 1`,
      [tenantId, applicationId],
    );
    return result.rows[0]?.id ?? null;
  }

  async overdueDeletionCount(): Promise<number> {
    const result = await this.pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM index_jobs WHERE kind = 'delete'
       AND status NOT IN ('succeeded', 'cancelled')
       AND created_at < now() - interval '24 hours'`,
    );
    return Number(result.rows[0].count);
  }

  async transaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const value = await fn(client);
      await client.query('COMMIT');
      return value;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /** Call from the SAME transaction that selected/changed the source. */
  async enqueue(
    client: PoolClient,
    source: IndexSource,
    model: EmbeddingModel,
    pipeline: string,
    kind: 'index' | 'delete' = 'index',
    retryFailed = false,
  ): Promise<string> {
    const result = await client.query<{ id: string }>(
      `INSERT INTO index_jobs (tenant_id, application_id, source_id,
        auth_revision, content_hash, kind, model_id, dimensions, pipeline_revision,
        generation)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,
         CASE WHEN $10::boolean AND EXISTS (
           SELECT 1 FROM index_jobs failed
           WHERE failed.tenant_id = $1 AND failed.application_id = $2
             AND failed.source_id = $3 AND failed.auth_revision = $4
             AND failed.content_hash = $5 AND failed.kind = $6
             AND failed.model_id = $7 AND failed.pipeline_revision = $9
             AND failed.status = 'failed'
             AND failed.generation = (
               SELECT max(latest.generation) FROM index_jobs latest
               WHERE latest.tenant_id = $1 AND latest.application_id = $2
                 AND latest.source_id = $3 AND latest.auth_revision = $4
                 AND latest.content_hash = $5 AND latest.kind = $6
                 AND latest.model_id = $7 AND latest.pipeline_revision = $9
             )
         ) THEN COALESCE((
           SELECT max(previous.generation) + 1 FROM index_jobs previous
           WHERE previous.tenant_id = $1 AND previous.application_id = $2
             AND previous.source_id = $3 AND previous.auth_revision = $4
             AND previous.content_hash = $5 AND previous.kind = $6
             AND previous.model_id = $7 AND previous.pipeline_revision = $9
         ), 1)
         ELSE COALESCE((
           SELECT max(previous.generation) FROM index_jobs previous
           WHERE previous.tenant_id = $1 AND previous.application_id = $2
             AND previous.source_id = $3 AND previous.auth_revision = $4
             AND previous.content_hash = $5 AND previous.kind = $6
             AND previous.model_id = $7 AND previous.pipeline_revision = $9
         ), 1) END)
       ON CONFLICT (tenant_id, application_id, source_id, auth_revision,
         content_hash, kind, model_id, pipeline_revision, generation)
       DO UPDATE SET source_id = EXCLUDED.source_id
       WHERE index_jobs.dimensions = EXCLUDED.dimensions
       RETURNING id`,
      [
        source.tenant_id,
        source.application_id,
        source.id,
        source.auth_revision,
        source.content_hash,
        kind,
        model.id,
        model.dimensions,
        pipeline,
        retryFailed,
      ],
    );
    if (!result.rows[0]) throw new AiUnavailableError('INVALID_MODEL_RESPONSE');
    return result.rows[0].id;
  }

  async claim(config: AiConfig, pipeline: string): Promise<IndexJob | null> {
    // Expired jobs at the attempt limit must not remain 'running' forever.
    await this.pool.query(
      `UPDATE index_jobs SET status = 'failed', error_code = 'RETRY_EXHAUSTED',
         lease_token = NULL, lease_until = NULL, updated_at = now()
       WHERE status = 'running' AND lease_until < now() AND attempts >= $1`,
      [config.maxAttempts],
    );
    const result = await this.pool.query<IndexJob>(
      `WITH candidate AS (
         SELECT id FROM index_jobs
         WHERE ((status = 'queued' AND available_at <= now())
           OR (status = 'running' AND lease_until < now()))
           AND attempts < $1
           AND (kind = 'delete' OR
             ($7::boolean AND model_id = $2 AND dimensions = $3 AND pipeline_revision = $4))
         ORDER BY CASE WHEN kind = 'delete' THEN 0 ELSE 1 END, created_at
         FOR UPDATE SKIP LOCKED LIMIT 1
       )
       UPDATE index_jobs j SET status = 'running', attempts = attempts + 1,
         lease_token = $5, lease_until = now() + $6 * interval '1 second',
         updated_at = now()
       FROM candidate c WHERE j.id = c.id RETURNING j.*`,
      [
        config.maxAttempts,
        config.embeddingModel,
        config.dimensions,
        pipeline,
        randomUUID(),
        config.leaseSeconds,
        config.enabled,
      ],
    );
    return result.rows[0] ?? null;
  }

  async loadSource(job: IndexJob): Promise<IndexSource | null> {
    const result = await this.pool.query<IndexSource>(
      `SELECT s.* FROM knowledge_sources s
       WHERE s.tenant_id = $1 AND s.application_id = $2 AND s.id = $3
         AND s.auth_revision = $4 AND s.content_hash = $5
         AND s.status = 'active' AND ${SELECTOR_ALLOWED} AND ${ORIGIN_ALLOWED}`,
      [
        job.tenant_id,
        job.application_id,
        job.source_id,
        job.auth_revision,
        job.content_hash,
      ],
    );
    return result.rows[0] ?? null;
  }

  async renew(job: IndexJob, leaseSeconds: number): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE index_jobs SET lease_until = now() + $3 * interval '1 second'
       WHERE id = $1 AND lease_token = $2 AND status = 'running'
         AND lease_until > now()`,
      [job.id, job.lease_token, leaseSeconds],
    );
    return result.rowCount === 1;
  }

  async complete(
    job: IndexJob,
    chunks: TextChunk[],
    vectors: number[][],
  ): Promise<boolean> {
    validateVectors(vectors, chunks.length, job.dimensions);
    return this.transaction(async (client) => {
      // Source lock serializes publish-index vs revoke. No source can be
      // resurrected by a late worker, even after its lease was stolen.
      const source = await client.query(
        `SELECT s.id FROM knowledge_sources s
         WHERE s.tenant_id = $1 AND s.application_id = $2 AND s.id = $3
           AND s.auth_revision = $4 AND s.content_hash = $5
           AND s.status = 'active' AND ${SELECTOR_ALLOWED} AND ${ORIGIN_ALLOWED}
           AND NOT EXISTS (
             SELECT 1 FROM index_jobs current_job, index_jobs candidate_job
             WHERE current_job.id = s.current_generation_id AND candidate_job.id = $6
               AND (current_job.created_at, current_job.id)
                 > (candidate_job.created_at, candidate_job.id)
           )
         FOR UPDATE OF s`,
        [
          job.tenant_id,
          job.application_id,
          job.source_id,
          job.auth_revision,
          job.content_hash,
          job.id,
        ],
      );
      if (!source.rowCount) return false;
      const lease = await client.query(
        `SELECT id FROM index_jobs WHERE id = $1 AND lease_token = $2
         AND status = 'running' AND lease_until > now() FOR UPDATE`,
        [job.id, job.lease_token],
      );
      if (!lease.rowCount) return false;
      await client.query(
        'DELETE FROM knowledge_chunks WHERE generation_id = $1',
        [job.id],
      );
      for (const [i, chunk] of chunks.entries()) {
        await client.query(
          `INSERT INTO knowledge_chunks (tenant_id, application_id, source_id,
            generation_id, ordinal, content, content_hash, embedding, dimensions)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8::vector,$9)`,
          [
            job.tenant_id,
            job.application_id,
            job.source_id,
            job.id,
            chunk.ordinal,
            chunk.text,
            chunk.hash,
            JSON.stringify(vectors[i]),
            job.dimensions,
          ],
        );
      }
      await client.query(
        `UPDATE knowledge_sources SET current_generation_id = $4, updated_at = now()
         WHERE tenant_id = $1 AND application_id = $2 AND id = $3`,
        [job.tenant_id, job.application_id, job.source_id, job.id],
      );
      await client.query(
        `DELETE FROM knowledge_chunks WHERE tenant_id = $1 AND application_id = $2
         AND source_id = $3 AND generation_id <> $4`,
        [job.tenant_id, job.application_id, job.source_id, job.id],
      );
      await client.query(
        `UPDATE index_jobs SET status = 'succeeded', lease_token = NULL,
          lease_until = NULL, error_code = NULL, updated_at = now() WHERE id = $1`,
        [job.id],
      );
      return true;
    });
  }

  async finishWithoutIndex(
    job: IndexJob,
    status: 'cancelled' | 'queued' | 'failed',
    errorCode: string,
  ): Promise<void> {
    await this.pool.query(
      `UPDATE index_jobs SET status = $3, error_code = $4,
        attempts = CASE WHEN $4 = 'AI_EGRESS_DENIED' THEN 0 ELSE attempts END,
        available_at = CASE WHEN $4 = 'AI_EGRESS_DENIED'
          THEN now() + interval '1 hour'
          ELSE now() + LEAST(300, power(2, attempts)) * interval '1 second'
        END,
        lease_until = NULL, lease_token = NULL, updated_at = now()
       WHERE id = $1 AND lease_token = $2 AND status = 'running'`,
      [job.id, job.lease_token, status, errorCode],
    );
  }

  async deleteRevoked(job: IndexJob): Promise<void> {
    await this.transaction(async (client) => {
      const source = await client.query(
        `SELECT id FROM knowledge_sources WHERE tenant_id = $1
         AND application_id = $2 AND id = $3 AND status = 'revoked'
         AND auth_revision = $4 FOR UPDATE`,
        [job.tenant_id, job.application_id, job.source_id, job.auth_revision],
      );
      if (!source.rowCount) {
        await client.query(
          `UPDATE index_jobs SET status = 'cancelled', lease_token = NULL, lease_until = NULL
           WHERE id = $1 AND lease_token = $2`,
          [job.id, job.lease_token],
        );
        return;
      }
      const lease = await client.query(
        `SELECT id FROM index_jobs WHERE id = $1 AND lease_token = $2
         AND status = 'running' AND lease_until > now() FOR UPDATE`,
        [job.id, job.lease_token],
      );
      if (!lease.rowCount) return;
      await client.query(
        `DELETE FROM knowledge_chunks WHERE tenant_id = $1 AND application_id = $2
         AND source_id = $3`,
        [job.tenant_id, job.application_id, job.source_id],
      );
      await client.query(
        `UPDATE index_jobs SET status = 'succeeded', lease_token = NULL,
          lease_until = NULL, updated_at = now() WHERE id = $1`,
        [job.id],
      );
    });
  }

  /** Owner-app retrieval only. B13c must implement a separate, live guarded
   * cross-app resolver; never relax this query to allow "same tenant".
   */
  async search(
    scope: AiScope,
    query: string,
    model: EmbeddingModel,
    vector?: readonly number[],
    limit = 5,
  ): Promise<SearchChunk[]> {
    if (
      !query.trim() ||
      query.length > 4000 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 20
    )
      throw new Error('Invalid AI search input');
    if (vector) validateVectors([vector], 1, model.dimensions);
    const result = await this.pool.query<SearchChunk>(
      `WITH permitted AS MATERIALIZED (
          SELECT c.id, s.id AS source_id, s.kind, s.stored_file_id,
            s.version, s.auth_revision,
           c.content, c.search_document, c.embedding
         FROM knowledge_sources s
         JOIN knowledge_chunks c ON c.tenant_id = s.tenant_id
           AND c.application_id = s.application_id AND c.source_id = s.id
           AND c.generation_id = s.current_generation_id
         JOIN index_jobs j ON j.id = c.generation_id AND j.status = 'succeeded'
           AND j.auth_revision = s.auth_revision AND j.content_hash = s.content_hash
         WHERE s.tenant_id = $1 AND s.application_id = $2
           AND (
             s.kind <> 'file'
             OR s.application_version_id = $3
             OR (s.kind = 'file' AND EXISTS (
               SELECT 1 FROM stored_files file_source
               WHERE file_source.tenant_id = s.tenant_id
                 AND file_source.id = s.stored_file_id
                 AND file_source.application_id = s.application_id
                 AND file_source.record_id IS NULL
             ))
           )
           AND s.status = 'active'
           AND j.model_id = $5 AND j.dimensions = $6
           AND ${SELECTOR_ALLOWED} AND ${ORIGIN_ALLOWED}
           AND EXISTS (
             SELECT 1 FROM tenant_memberships tm
             JOIN app_membership_roles amr ON amr.tenant_id = tm.tenant_id
               AND amr.membership_id = tm.id AND amr.application_id = s.application_id
             JOIN knowledge_source_roles sr ON sr.tenant_id = amr.tenant_id
               AND sr.application_id = amr.application_id AND sr.role_id = amr.role_id
               AND sr.source_id = s.id
             WHERE tm.tenant_id = s.tenant_id AND tm.id = $4 AND tm.status = 'active'
           )
       )
        SELECT id, source_id, kind, stored_file_id, version, auth_revision, content,
         CASE WHEN $8::vector IS NULL
           THEN ts_rank_cd(search_document, plainto_tsquery('simple', $7))::float8
           ELSE (1 - (embedding <=> $8::vector))::float8 END AS score
       FROM permitted
       WHERE $8::vector IS NOT NULL OR search_document @@ plainto_tsquery('simple', $7)
       ORDER BY score DESC, id LIMIT $9`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.applicationVersionId,
        scope.membershipId,
        model.id,
        model.dimensions,
        query,
        vector ? JSON.stringify(vector) : null,
        limit,
      ],
    );
    return result.rows;
  }

  /** Search only server-resolved sources. The resolver must recheck the grant
   * before model input and again before returning generated text.
   */
  async searchShared(
    scope: AiScope,
    references: readonly ResolvedSharedSource[],
    query: string,
    model: EmbeddingModel,
    vector?: readonly number[],
  ): Promise<SharedSearchChunk[]> {
    if (references.length === 0) return [];
    if (!query.trim() || query.length > 4000)
      throw new Error('Invalid AI search input');
    if (vector) validateVectors([vector], 1, model.dimensions);
    const result = await this.pool.query<SharedSearchChunk>(
      `WITH permitted AS MATERIALIZED (
         SELECT c.id, s.id AS source_id, s.kind, s.stored_file_id,
           s.version, s.auth_revision, s.application_id AS owner_application_id,
           f.record_id, f.original_name AS title,
           c.content, c.search_document, c.embedding
         FROM knowledge_sources s
         JOIN knowledge_chunks c ON c.tenant_id = s.tenant_id
           AND c.application_id = s.application_id AND c.source_id = s.id
           AND c.generation_id = s.current_generation_id
         JOIN index_jobs j ON j.id = c.generation_id AND j.status = 'succeeded'
           AND j.auth_revision = s.auth_revision AND j.content_hash = s.content_hash
         JOIN stored_files f ON f.tenant_id = s.tenant_id
           AND f.id = s.stored_file_id AND f.scan_status = 'clean'
         JOIN business_records r ON r.tenant_id = f.tenant_id
           AND r.id = f.record_id AND r.application_id = s.application_id
           AND r.application_version_id = s.application_version_id
           AND r.requester_membership_id = s.selected_by_membership_id
         WHERE s.tenant_id = $1 AND s.application_id <> $2
           AND s.id = ANY($3::uuid[]) AND s.status = 'active'
           AND j.model_id = $4 AND j.dimensions = $5
           AND ${SELECTOR_ALLOWED} AND ${ORIGIN_ALLOWED}
       )
       SELECT id, source_id, kind, stored_file_id, version, auth_revision,
         owner_application_id, record_id, title, content,
         CASE WHEN $7::vector IS NULL
           THEN ts_rank_cd(search_document, plainto_tsquery('simple', $6))::float8
           ELSE (1 - (embedding <=> $7::vector))::float8 END AS score
       FROM permitted
       WHERE $7::vector IS NOT NULL OR search_document @@ plainto_tsquery('simple', $6)
       ORDER BY score DESC, id LIMIT 5`,
      [
        scope.tenantId,
        scope.applicationId,
        references.map((reference) => reference.sourceId),
        model.id,
        model.dimensions,
        query,
        vector ? JSON.stringify(vector) : null,
      ],
    );
    return result.rows.filter((row) =>
      references.some(
        (reference) =>
          reference.sourceId === row.source_id &&
          reference.ownerApplicationId === row.owner_application_id &&
          reference.version === row.version &&
          reference.authRevision === row.auth_revision,
      ),
    );
  }

  async isCurrentSharedChunk(
    scope: AiScope,
    chunk: SharedSearchChunk,
  ): Promise<boolean> {
    const result = await this.pool.query(
      `SELECT 1 FROM knowledge_sources s
       JOIN knowledge_chunks c ON c.tenant_id = s.tenant_id
         AND c.application_id = s.application_id AND c.source_id = s.id
         AND c.generation_id = s.current_generation_id
       JOIN index_jobs j ON j.id = c.generation_id AND j.status = 'succeeded'
         AND j.auth_revision = s.auth_revision AND j.content_hash = s.content_hash
       JOIN stored_files f ON f.tenant_id = s.tenant_id
         AND f.id = s.stored_file_id AND f.scan_status = 'clean'
       JOIN business_records r ON r.tenant_id = f.tenant_id
         AND r.id = f.record_id AND r.application_id = s.application_id
         AND r.application_version_id = s.application_version_id
         AND r.requester_membership_id = s.selected_by_membership_id
       WHERE s.tenant_id = $1 AND s.application_id = $2
         AND s.id = $3 AND c.id = $4 AND s.status = 'active'
         AND s.version = $5 AND s.auth_revision = $6
         AND f.record_id = $7 AND f.original_name = $8
         AND ${SELECTOR_ALLOWED} AND ${ORIGIN_ALLOWED} LIMIT 1`,
      [
        scope.tenantId,
        chunk.owner_application_id,
        chunk.source_id,
        chunk.id,
        chunk.version,
        chunk.auth_revision,
        chunk.record_id,
        chunk.title,
      ],
    );
    return result.rowCount === 1;
  }

  /** Re-read the exact owner-app chunk at response time; never trust a model ID. */
  async isCurrentOwnChunk(
    scope: AiScope,
    chunk: SearchChunk,
  ): Promise<boolean> {
    const result = await this.pool.query(
      `SELECT 1 FROM knowledge_sources s
       JOIN knowledge_chunks c ON c.tenant_id = s.tenant_id
         AND c.application_id = s.application_id AND c.source_id = s.id
         AND c.generation_id = s.current_generation_id
       JOIN index_jobs j ON j.id = c.generation_id AND j.status = 'succeeded'
         AND j.auth_revision = s.auth_revision AND j.content_hash = s.content_hash
       WHERE s.tenant_id = $1 AND s.application_id = $2
         AND (
           s.kind <> 'file'
           OR s.application_version_id = $3
           OR (s.kind = 'file' AND EXISTS (
             SELECT 1 FROM stored_files file_source
             WHERE file_source.tenant_id = s.tenant_id
               AND file_source.id = s.stored_file_id
               AND file_source.application_id = s.application_id
               AND file_source.record_id IS NULL
           ))
         )
         AND s.id = $5 AND c.id = $6
         AND s.version = $7 AND s.auth_revision = $8 AND s.status = 'active'
         AND s.kind = $9 AND s.stored_file_id IS NOT DISTINCT FROM $10::uuid
         AND ${SELECTOR_ALLOWED} AND ${ORIGIN_ALLOWED}
         AND EXISTS (
           SELECT 1 FROM tenant_memberships tm
           JOIN app_membership_roles amr ON amr.tenant_id = tm.tenant_id
             AND amr.membership_id = tm.id AND amr.application_id = s.application_id
           JOIN knowledge_source_roles sr ON sr.tenant_id = amr.tenant_id
             AND sr.application_id = amr.application_id AND sr.role_id = amr.role_id
             AND sr.source_id = s.id
           WHERE tm.tenant_id = s.tenant_id AND tm.id = $4 AND tm.status = 'active'
         ) LIMIT 1`,
      [
        scope.tenantId,
        scope.applicationId,
        scope.applicationVersionId,
        scope.membershipId,
        chunk.source_id,
        chunk.id,
        chunk.version,
        chunk.auth_revision,
        chunk.kind,
        chunk.stored_file_id,
      ],
    );
    return result.rowCount === 1;
  }
}
