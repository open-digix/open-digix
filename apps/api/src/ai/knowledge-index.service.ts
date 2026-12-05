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
import type { PoolClient } from 'pg';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import { canonicalizeBuilderJson } from '../builder/builder-checksum';
import { AiIndexRepository } from './ai-index.repository';
import { textHash } from './chunk-text';
import {
  AiUnavailableError,
  type AiScope,
  type EmbeddingModel,
} from './ai.types';
import type { IndexSource } from './knowledge-source.reader';
import type { AiEgressPolicyService } from './ai-egress-policy.service';

/** Internal control-plane primitives for B13c. No HTTP routes or automatic
 * source discovery. Every call requires current ai.sources.manage in this app.
 */
export class KnowledgeIndexService {
  constructor(
    private readonly repository: AiIndexRepository,
    private readonly authorization: AppAuthorizationService,
    private readonly model: EmbeddingModel,
    private readonly pipeline: string,
    private readonly maxBytes: number,
    private readonly egressPolicy?: AiEgressPolicyService,
  ) {}

  private authorize(scope: AiScope) {
    return this.authorization.requirePermission(scope, 'ai.sources.manage');
  }

  async selectPublishedConfig(
    scope: AiScope,
    readerRoleIds: readonly string[],
  ): Promise<{ sourceId: string; jobId: string }> {
    await this.authorize(scope);
    if (!readerRoleIds.length || readerRoleIds.length > 64)
      throw new Error('Explicit source reader roles are required');
    return this.repository.transaction(async (client) => {
      const config = await client.query<{
        definition: unknown;
        version: number;
      }>(
        `SELECT definition, version FROM application_versions
         WHERE tenant_id = $1 AND application_id = $2 AND id = $3
           AND status = 'published' FOR SHARE`,
        [scope.tenantId, scope.applicationId, scope.applicationVersionId],
      );
      if (!config.rows[0]) throw new AiUnavailableError('SOURCE_UNAVAILABLE');
      const text = canonicalizeBuilderJson(config.rows[0].definition);
      if (Buffer.byteLength(text) > this.maxBytes)
        throw new AiUnavailableError('UNSUPPORTED_SOURCE');
      const source: IndexSource = {
        id: randomUUID(),
        tenant_id: scope.tenantId,
        application_id: scope.applicationId,
        application_version_id: scope.applicationVersionId,
        selected_by_membership_id: scope.membershipId,
        kind: 'published_config',
        stored_file_id: null,
        version: config.rows[0].version,
        content_hash: textHash(text),
        auth_revision: 1,
      };
      return this.register(client, scope, source, readerRoleIds);
    });
  }

  /** Only UTF-8 text/plain in this first parser; pending/rejected files and
   * other apps' records are never selectable. Upload whitelist is NOT expanded.
   */
  async selectCleanTextFile(
    scope: AiScope,
    fileId: string,
    readerRoleIds: readonly string[],
  ): Promise<{ sourceId: string; jobId: string }> {
    await this.authorize(scope);
    return this.repository.transaction(async (client) => {
      const files = await client.query<{
        checksum_sha256: string;
        content_type: string;
        size_bytes: string;
      }>(
        `SELECT f.checksum_sha256, f.content_type, f.size_bytes::text
         FROM stored_files f
         LEFT JOIN business_records r
           ON r.tenant_id = f.tenant_id AND r.id = f.record_id
         JOIN application_versions v
           ON v.tenant_id = $1 AND v.application_id = $2 AND v.id = $4
         WHERE f.tenant_id = $1 AND f.id = $5
           AND f.scan_status = 'clean' AND v.status = 'published'
           AND (
             (f.application_id = $2 AND f.record_id IS NULL)
             OR (
               r.application_id = $2
               AND r.application_version_id = $4
               AND r.requester_membership_id = $3
             )
           )
         FOR SHARE OF f, v`,
        [
          scope.tenantId,
          scope.applicationId,
          scope.membershipId,
          scope.applicationVersionId,
          fileId,
        ],
      );
      const file = files.rows[0];
      if (!file) throw new AiUnavailableError('SOURCE_UNAVAILABLE');
      if (
        file.content_type !== 'text/plain' ||
        Number(file.size_bytes) > this.maxBytes
      )
        throw new AiUnavailableError('UNSUPPORTED_SOURCE');
      return this.register(
        client,
        scope,
        {
          id: randomUUID(),
          tenant_id: scope.tenantId,
          application_id: scope.applicationId,
          application_version_id: scope.applicationVersionId,
          selected_by_membership_id: scope.membershipId,
          kind: 'file',
          stored_file_id: fileId,
          version: 1,
          content_hash: file.checksum_sha256.trim(),
          auth_revision: 1,
        },
        readerRoleIds,
      );
    });
  }

  private async register(
    client: PoolClient,
    scope: AiScope,
    source: IndexSource,
    roleIds: readonly string[],
  ): Promise<{ sourceId: string; jobId: string }> {
    if (!roleIds.length || roleIds.length > 64)
      throw new Error('Explicit source reader roles are required');
    await client.query(
      `INSERT INTO knowledge_sources (id, tenant_id, application_id,
        application_version_id, selected_by_membership_id, kind, version,
        content_hash, stored_file_id, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'active')`,
      [
        source.id,
        source.tenant_id,
        source.application_id,
        source.application_version_id,
        source.selected_by_membership_id,
        source.kind,
        source.version,
        source.content_hash,
        source.stored_file_id,
      ],
    );
    for (const roleId of new Set(roleIds)) {
      await client.query(
        `INSERT INTO knowledge_source_roles (tenant_id, application_id, source_id, role_id)
         VALUES ($1,$2,$3,$4)`,
        [scope.tenantId, scope.applicationId, source.id, roleId],
      );
    }
    const jobId = await this.repository.enqueue(
      client,
      source,
      this.model,
      this.pipeline,
    );
    await client.query(
      `INSERT INTO audit_logs (tenant_id, actor_membership_id, action,
        resource_type, resource_id, result, metadata)
       VALUES ($1,$2,'ai.source.selected','knowledge_source',$3,'success',$4::jsonb)`,
      [
        scope.tenantId,
        scope.membershipId,
        source.id,
        JSON.stringify({ version: source.version, jobId }),
      ],
    );
    return { sourceId: source.id, jobId };
  }

  /** Same identity replays its job while queued/running/succeeded. A failed
   * latest generation is retried as a new generation with the same model.
   */
  async rebuild(scope: AiScope, sourceId: string): Promise<string> {
    await this.authorize(scope);
    return this.repository.transaction(async (client) => {
      const source = await client.query<IndexSource>(
        `SELECT * FROM knowledge_sources WHERE tenant_id = $1 AND application_id = $2
         AND application_version_id = $3 AND id = $4 AND status = 'active' FOR UPDATE`,
        [
          scope.tenantId,
          scope.applicationId,
          scope.applicationVersionId,
          sourceId,
        ],
      );
      if (!source.rows[0]) throw new AiUnavailableError('SOURCE_UNAVAILABLE');
      const jobId = await this.repository.enqueue(
        client,
        source.rows[0],
        this.model,
        this.pipeline,
        'index',
        true,
      );
      await client.query(
        `INSERT INTO audit_logs (tenant_id, actor_membership_id, action,
          resource_type, resource_id, result, metadata)
         VALUES ($1,$2,'ai.source.rebuild','knowledge_source',$3,'success',$4::jsonb)`,
        [
          scope.tenantId,
          scope.membershipId,
          sourceId,
          JSON.stringify({ jobId }),
        ],
      );
      return jobId;
    });
  }

  async revoke(scope: AiScope, sourceId: string): Promise<void> {
    await this.authorize(scope);
    await this.repository.transaction(async (client) => {
      const found = await client.query<IndexSource & { status: string }>(
        `SELECT * FROM knowledge_sources WHERE tenant_id = $1 AND application_id = $2
         AND application_version_id = $3 AND id = $4 FOR UPDATE`,
        [
          scope.tenantId,
          scope.applicationId,
          scope.applicationVersionId,
          sourceId,
        ],
      );
      const source = found.rows[0];
      if (!source) throw new AiUnavailableError('SOURCE_UNAVAILABLE');
      if (source.status === 'revoked') return;
      source.auth_revision++;
      await client.query(
        `UPDATE knowledge_sources SET status = 'revoked', auth_revision = $4,
           current_generation_id = NULL, updated_at = now()
         WHERE tenant_id = $1 AND application_id = $2 AND id = $3`,
        [scope.tenantId, scope.applicationId, sourceId, source.auth_revision],
      );
      await this.repository.enqueue(
        client,
        source,
        this.model,
        this.pipeline,
        'delete',
      );
      await client.query(
        `INSERT INTO audit_logs (tenant_id, actor_membership_id, action,
          resource_type, resource_id, result, metadata)
         VALUES ($1,$2,'ai.source.revoked','knowledge_source',$3,'success',$4::jsonb)`,
        [
          scope.tenantId,
          scope.membershipId,
          sourceId,
          JSON.stringify({ authRevision: source.auth_revision }),
        ],
      );
    });
  }

  /** Revoke a source by its owner app, regardless of the app's current
   * published version. The source itself remains pinned to its original
   * version; revocation is an application-level authorization change.
   */
  async revokeSource(scope: AiScope, sourceId: string): Promise<void> {
    await this.authorize(scope);
    await this.repository.transaction(async (client) => {
      const found = await client.query<IndexSource & { status: string }>(
        `SELECT * FROM knowledge_sources
         WHERE tenant_id = $1 AND application_id = $2 AND id = $3
         FOR UPDATE`,
        [scope.tenantId, scope.applicationId, sourceId],
      );
      const source = found.rows[0];
      if (!source) throw new AiUnavailableError('SOURCE_UNAVAILABLE');
      if (source.status === 'revoked') return;

      source.auth_revision++;
      await client.query(
        `UPDATE knowledge_sources
         SET status = 'revoked', auth_revision = $4,
             current_generation_id = NULL, updated_at = now()
         WHERE tenant_id = $1 AND application_id = $2 AND id = $3`,
        [scope.tenantId, scope.applicationId, sourceId, source.auth_revision],
      );
      await this.repository.enqueue(
        client,
        source,
        this.model,
        this.pipeline,
        'delete',
      );
      await client.query(
        `INSERT INTO audit_logs (tenant_id, actor_membership_id, action,
          resource_type, resource_id, result, metadata)
         VALUES ($1,$2,'ai.source.revoked','knowledge_source',$3,'success',$4::jsonb)`,
        [
          scope.tenantId,
          scope.membershipId,
          sourceId,
          JSON.stringify({ authRevision: source.auth_revision }),
        ],
      );
    });
  }
}
