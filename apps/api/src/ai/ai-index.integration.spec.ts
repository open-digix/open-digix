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
import { Pool } from 'pg';
import { getDatabaseConfig } from '../database/database.config';
import { migrateDatabase } from '../database/migration-runner';
import { AppAuthorizationRepository } from '../identity/app-authorization.repository';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import { StorageObjectService } from '../storage/storage-object.service';
import { AiIndexRepository } from './ai-index.repository';
import { AiIndexWorker, indexPipeline } from './ai-index.worker';
import { KnowledgeIndexService } from './knowledge-index.service';
import { KnowledgeSourceReader } from './knowledge-source.reader';
import { loadAiConfig } from './ai.config';
import { migrateAi } from './migrate-ai';
import { migrations } from '../database/migrations';
import { chunkText, textHash } from './chunk-text';
import type { AiScope } from './ai.types';
import { AiSourceGrantRepository } from './ai-source-grant.repository';
import { SharedSourceResolverService } from './shared-source.resolver';

// Opt-in, disposable pgvector database ONLY. Embeddings here are test doubles,
// not proof of inference quality/license or real-model integration.
const integration = process.env.AI_TEST_DB ? describe : describe.skip;

integration('B13a PostgreSQL/pgvector integration', () => {
  let pool: Pool;
  let repo: AiIndexRepository;
  let auth: AppAuthorizationService;
  let service: KnowledgeIndexService;
  let reader: KnowledgeSourceReader;
  let scope: AiScope;
  let roleId: string;
  const config = loadAiConfig({
    AI_ENABLED: 'true',
    AI_PROVIDER: 'gemini',
    AI_PROVIDER_APPROVED: 'true',
    AI_API_KEY: 'synthetic-key',
    AI_EMBEDDING_MODEL: 'synthetic-test@1',
    AI_INFERENCE_MODEL: 'synthetic-test@1',
    AI_EMBEDDING_DIMENSIONS: '2',
  });
  const model = { id: config.embeddingModel, dimensions: config.dimensions };
  const pipeline = indexPipeline(config);
  const embedding = {
    model,
    embed: jest.fn((texts: readonly string[]) =>
      Promise.resolve(texts.map(() => [1, 0])),
    ),
  };
  const worker = () => new AiIndexWorker(repo, reader, embedding, config);

  async function chunkCount(): Promise<number> {
    return (
      await pool.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM knowledge_chunks',
      )
    ).rows[0].count;
  }

  async function fixture(
    existing?: AiScope,
  ): Promise<{ scope: AiScope; roleId: string }> {
    const tenant = existing?.tenantId ?? randomUUID();
    const user = randomUUID();
    const member = existing?.membershipId ?? randomUUID();
    const app = randomUUID();
    const version = randomUUID();
    const role = randomUUID();
    if (!existing) {
      await pool.query(
        `INSERT INTO tenants (id, slug, name) VALUES ($1,$2,'AI integration')`,
        [tenant, `ai-${tenant}`],
      );
      await pool.query(
        `INSERT INTO identity_users (id, identity_issuer, identity_subject, display_name)
       VALUES ($1,'https://synthetic.invalid',$2,'AI test')`,
        [user, user],
      );
      await pool.query(
        'INSERT INTO tenant_memberships (id, tenant_id, user_id) VALUES ($1,$2,$3)',
        [member, tenant, user],
      );
    }
    await pool.query(
      `INSERT INTO applications (id, tenant_id, app_key, name, status)
       VALUES ($1,$2,$3,'AI test','active')`,
      [app, tenant, `ai_${app}`],
    );
    await pool.query(
      `INSERT INTO application_versions (id, tenant_id, application_id, version,
        schema_version, status, definition, definition_checksum, created_by_membership_id)
       VALUES ($1,$2,$3,1,'2.5','published',$4::jsonb,$5,$6)`,
      [
        version,
        tenant,
        app,
        JSON.stringify({ name: 'Chính sách mua hàng nội bộ', version: 1 }),
        'a'.repeat(64),
        member,
      ],
    );
    await pool.query(
      `INSERT INTO application_roles (id, tenant_id, application_id, code, name)
       VALUES ($1,$2,$3,'ai_owner','AI owner')`,
      [role, tenant, app],
    );
    await pool.query(
      `INSERT INTO app_membership_roles (tenant_id, application_id, membership_id, role_id)
       VALUES ($1,$2,$3,$4)`,
      [tenant, app, member, role],
    );
    await pool.query(
      `INSERT INTO application_role_permissions (tenant_id, application_id, role_id, permission)
       VALUES ($1,$2,$3,'ai.sources.manage')`,
      [tenant, app, role],
    );
    return {
      scope: {
        tenantId: tenant,
        applicationId: app,
        applicationVersionId: version,
        membershipId: member,
      },
      roleId: role,
    };
  }

  async function fileFixture(
    fileScope: AiScope,
    scan: string,
    contentType = 'text/plain',
    recordVersionId = fileScope.applicationVersionId,
  ): Promise<string> {
    const recordId = randomUUID();
    const fileId = randomUUID();
    await pool.query(
      `INSERT INTO business_records (id, tenant_id, application_id,
        application_version_id, requester_membership_id)
       VALUES ($1,$2,$3,$4,$5)`,
      [
        recordId,
        fileScope.tenantId,
        fileScope.applicationId,
        recordVersionId,
        fileScope.membershipId,
      ],
    );
    await pool.query(
      `INSERT INTO stored_files (id, tenant_id, record_id, storage_key,
        original_name, content_type, size_bytes, checksum_sha256,
        scan_status, created_by_membership_id)
       VALUES ($1,$2,$3,$4,'policy.txt',$5,32,$6,$7,$8)`,
      [
        fileId,
        fileScope.tenantId,
        recordId,
        fileId,
        contentType,
        textHash('Chính sách nội bộ'),
        scan,
        fileScope.membershipId,
      ],
    );
    return fileId;
  }

  async function standaloneFileFixture(
    fileScope: AiScope,
    scan: string,
  ): Promise<string> {
    const fileId = randomUUID();
    await pool.query(
      `INSERT INTO stored_files (id, tenant_id, application_id, storage_key,
        original_name, content_type, size_bytes, checksum_sha256,
        scan_status, created_by_membership_id)
       VALUES ($1,$2,$3,$4,'standalone-policy.txt','text/plain',32,$5,$6,$7)`,
      [
        fileId,
        fileScope.tenantId,
        fileScope.applicationId,
        fileId,
        textHash('Chính sách nội bộ'),
        scan,
        fileScope.membershipId,
      ],
    );
    return fileId;
  }

  beforeAll(async () => {
    const database = process.env.AI_TEST_DB!;
    if (!database.endsWith('_test'))
      throw new Error('AI_TEST_DB must be a disposable *_test database');
    pool = new Pool({ ...getDatabaseConfig(), database });
    await migrateDatabase(pool);
    const existing = await fixture();
    await pool.query(
      `UPDATE application_versions SET schema_version = '1.0'
       WHERE id = $1`,
      [existing.scope.applicationVersionId],
    );
    expect(migrations.map((migration) => migration.id)).not.toContain(
      '0200_ai_index',
    );
    await migrateAi(pool);
    await migrateAi(pool);
    const afterAiMigration = await pool.query<{ present: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE id = '0200_ai_index') AS present`,
    );
    expect(afterAiMigration.rows[0].present).toBe(true);
    const preserved = await pool.query<{
      schema_version: string;
      definition: unknown;
    }>(
      'SELECT schema_version, definition FROM application_versions WHERE id = $1',
      [existing.scope.applicationVersionId],
    );
    expect(preserved.rows[0]).toEqual({
      schema_version: '1.0',
      definition: { name: 'Chính sách mua hàng nội bộ', version: 1 },
    });
    repo = new AiIndexRepository(pool);
    auth = new AppAuthorizationService(new AppAuthorizationRepository(pool));
    service = new KnowledgeIndexService(
      repo,
      auth,
      model,
      pipeline,
      config.maxSourceBytes,
    );
    reader = new KnowledgeSourceReader(
      pool,
      auth,
      {} as StorageObjectService,
      config.maxSourceBytes,
    );
  });

  beforeEach(async () => {
    await pool.query(
      'TRUNCATE ai_material_source_links, knowledge_source_grants, knowledge_chunks, knowledge_source_roles, knowledge_sources, index_jobs',
    );
    ({ scope, roleId } = await fixture());
    embedding.embed
      .mockReset()
      .mockImplementation((texts) => Promise.resolve(texts.map(() => [1, 0])));
  });

  afterAll(async () => {
    await pool?.end();
  });

  it('indexes a selected published snapshot and searches scoped Vietnamese FTS/vector', async () => {
    const selected = await service.selectPublishedConfig(scope, [roleId]);
    expect(await worker().runOnce()).toBe(true);
    const fts = await repo.search(scope, 'Chính sách', model);
    expect(fts).toHaveLength(1);
    expect(fts[0]).toMatchObject({
      source_id: selected.sourceId,
      version: 1,
      auth_revision: 1,
    });
    expect(await repo.search(scope, 'Chính sách', model, [1, 0])).toHaveLength(
      1,
    );
    expect(await repo.search(scope, 'unmatched', model)).toEqual([]);
  });

  it('executes shared-source queries without exposing an unlinked source', async () => {
    const sourceId = randomUUID();
    const ownerApplicationId = randomUUID();
    const reference = {
      sourceId,
      ownerApplicationId,
      version: 1,
      authRevision: 1,
      policyStamp: 'test-only',
    };
    await expect(
      repo.searchShared(scope, [reference], 'policy', model, [1, 0]),
    ).resolves.toEqual([]);
    await expect(
      repo.searchShared(scope, [reference], 'policy', model),
    ).resolves.toEqual([]);
    await expect(
      repo.isCurrentSharedChunk(scope, {
        id: randomUUID(),
        source_id: sourceId,
        owner_application_id: ownerApplicationId,
        version: 1,
        auth_revision: 1,
        kind: 'file',
        stored_file_id: randomUUID(),
        record_id: randomUUID(),
        title: 'unlinked file',
        content: 'policy',
        score: 1,
      }),
    ).resolves.toBe(false);
  });

  it('requires an explicit material link and live share/grant/role policy, including revocation', async () => {
    const target = await fixture(scope);
    const fileId = await fileFixture(scope, 'clean');
    const selected = await service.selectCleanTextFile(scope, fileId, [roleId]);
    const materialId = randomUUID();
    const shareId = randomUUID();
    const grantId = randomUUID();
    await pool.query(
      `INSERT INTO materials (id, tenant_id, application_id,
        application_version_id, sku, name, unit, created_by_membership_id)
       VALUES ($1,$2,$3,$4,$5,'Linked material','piece',$6)`,
      [
        materialId,
        scope.tenantId,
        scope.applicationId,
        scope.applicationVersionId,
        materialId,
        scope.membershipId,
      ],
    );
    await pool.query(
      `INSERT INTO application_role_permissions
         (tenant_id, application_id, role_id, permission)
       VALUES ($1,$2,$3,'erp.materials.materials.read'),
              ($1,$4,$5,'ai.ask')`,
      [
        scope.tenantId,
        scope.applicationId,
        roleId,
        target.scope.applicationId,
        target.roleId,
      ],
    );
    await pool.query(
      `INSERT INTO app_shares (id, tenant_id, source_application_id,
         target_application_id, resource_type, allowed_actions,
         record_scope, target_roles, created_by_membership_id,
         approved_by_membership_id)
       VALUES ($1,$2,$3,$4,'materials',ARRAY['read']::text[],
         $5::jsonb,ARRAY['ai_owner']::text[],$6,$6)`,
      [
        shareId,
        scope.tenantId,
        scope.applicationId,
        target.scope.applicationId,
        JSON.stringify({ type: 'ids', ids: [materialId] }),
        scope.membershipId,
      ],
    );
    await pool.query(
      `INSERT INTO app_share_record_ids
         (tenant_id, share_id, source_application_id, record_id)
       VALUES ($1,$2,$3,$4)`,
      [scope.tenantId, shareId, scope.applicationId, materialId],
    );
    await pool.query(
      `INSERT INTO knowledge_source_grants (id, tenant_id,
         source_application_id, source_id, target_application_id,
         target_application_version_id, app_share_id,
         approved_by_membership_id, created_by_membership_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)`,
      [
        grantId,
        scope.tenantId,
        scope.applicationId,
        selected.sourceId,
        target.scope.applicationId,
        target.scope.applicationVersionId,
        shareId,
        scope.membershipId,
      ],
    );
    const grants = new AiSourceGrantRepository(pool);
    const resolver = new SharedSourceResolverService(grants);
    expect(await resolver.discover(target.scope)).toEqual([]);
    const unrelated = await fixture();
    await expect(
      pool.query(
        `INSERT INTO ai_material_source_links
           (tenant_id, application_id, application_version_id,
            material_id, source_id, created_by_membership_id)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          scope.tenantId,
          scope.applicationId,
          target.scope.applicationVersionId,
          materialId,
          selected.sourceId,
          scope.membershipId,
        ],
      ),
    ).rejects.toMatchObject({ code: '23503' });
    const otherVersionId = randomUUID();
    const otherVersionMaterialId = randomUUID();
    await pool.query(
      `INSERT INTO application_versions (id, tenant_id, application_id, version,
         schema_version, status, definition, definition_checksum, created_by_membership_id)
       VALUES ($1,$2,$3,2,'2.5','published',$4::jsonb,$5,$6)`,
      [
        otherVersionId,
        scope.tenantId,
        scope.applicationId,
        JSON.stringify({ name: 'AI other version', version: 2 }),
        'b'.repeat(64),
        scope.membershipId,
      ],
    );
    await pool.query(
      `INSERT INTO materials (id, tenant_id, application_id,
         application_version_id, sku, name, unit, created_by_membership_id)
       VALUES ($1,$2,$3,$4,$5,'Other version material','piece',$6)`,
      [
        otherVersionMaterialId,
        scope.tenantId,
        scope.applicationId,
        otherVersionId,
        otherVersionMaterialId,
        scope.membershipId,
      ],
    );
    await expect(
      pool.query(
        `INSERT INTO ai_material_source_links
           (tenant_id, application_id, application_version_id,
            material_id, source_id, created_by_membership_id)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          scope.tenantId,
          scope.applicationId,
          otherVersionId,
          otherVersionMaterialId,
          selected.sourceId,
          scope.membershipId,
        ],
      ),
    ).rejects.toMatchObject({
      code: '23503',
      constraint: 'ai_material_source_links_source_fk',
    });
    expect(
      await grants.transaction((client) =>
        grants.linkMaterial(client, {
          tenantId: scope.tenantId,
          applicationId: scope.applicationId,
          sourceId: selected.sourceId,
          materialId,
          membershipId: unrelated.scope.membershipId,
        }),
      ),
    ).toBeNull();
    expect(
      await grants.transaction((client) =>
        grants.linkMaterial(client, {
          tenantId: scope.tenantId,
          applicationId: scope.applicationId,
          sourceId: selected.sourceId,
          materialId,
          membershipId: scope.membershipId,
        }),
      ),
    ).not.toBeNull();
    const [reference] = await resolver.discover(target.scope);
    expect(reference?.sourceId).toBe(selected.sourceId);
    expect(
      await resolver.resolve(target.scope, [selected.sourceId]),
    ).toHaveLength(1);
    expect(await resolver.discover(unrelated.scope)).toEqual([]);
    await pool.query(
      `DELETE FROM application_role_permissions WHERE tenant_id = $1
         AND application_id = $2 AND role_id = $3 AND permission = 'ai.ask'`,
      [scope.tenantId, target.scope.applicationId, target.roleId],
    );
    expect(await resolver.recheck(target.scope, [reference])).toEqual([]);
    await pool.query(
      `INSERT INTO application_role_permissions
         (tenant_id, application_id, role_id, permission)
       VALUES ($1,$2,$3,'ai.ask')`,
      [scope.tenantId, target.scope.applicationId, target.roleId],
    );
    await grants.transaction((client) =>
      grants.unlinkMaterial(
        client,
        scope.tenantId,
        scope.applicationId,
        selected.sourceId,
        materialId,
        scope.membershipId,
      ),
    );
    expect(await resolver.recheck(target.scope, [reference])).toEqual([]);
    await grants.transaction((client) =>
      grants.linkMaterial(client, {
        tenantId: scope.tenantId,
        applicationId: scope.applicationId,
        sourceId: selected.sourceId,
        materialId,
        membershipId: scope.membershipId,
      }),
    );
    expect(await resolver.recheck(target.scope, [reference])).toEqual([]);
    const [newReference] = await resolver.discover(target.scope);
    await pool.query(
      `UPDATE app_shares SET status = 'revoked', revision = revision + 1,
        revoked_at = now() WHERE id = $1`,
      [shareId],
    );
    expect(await resolver.recheck(target.scope, [newReference])).toEqual([]);
  });

  it('keeps every owner-app/tenant/version/membership boundary before returning content', async () => {
    const own = await service.selectPublishedConfig(scope, [roleId]);
    await worker().runOnce();
    const sibling = await fixture(scope);
    await service.selectPublishedConfig(sibling.scope, [sibling.roleId]);
    await worker().runOnce();
    const ownResults = await repo.search(scope, 'Chính sách', model);
    expect(ownResults.map((row) => row.source_id)).toEqual([own.sourceId]);
    expect(await repo.isCurrentOwnChunk(scope, ownResults[0])).toBe(true);
    expect(await repo.search(sibling.scope, 'Chính sách', model)).toHaveLength(
      1,
    );
    const other = await fixture();
    for (const wrong of [
      other.scope,
      { ...scope, tenantId: other.scope.tenantId },
      { ...scope, applicationId: other.scope.applicationId },
      { ...scope, applicationVersionId: other.scope.applicationVersionId },
      { ...scope, membershipId: other.scope.membershipId },
    ]) {
      expect(await repo.search(wrong, 'Chính sách', model, [1, 0])).toEqual([]);
      expect(await repo.isCurrentOwnChunk(wrong, ownResults[0])).toBe(false);
    }
  });

  it('checks explicit source roles, not just app membership, on each query', async () => {
    await service.selectPublishedConfig(scope, [roleId]);
    await worker().runOnce();
    const [chunk] = await repo.search(scope, 'Chính sách', model);
    await pool.query('DELETE FROM knowledge_source_roles');
    expect(await repo.search(scope, 'Chính sách', model)).toEqual([]);
    expect(await repo.isCurrentOwnChunk(scope, chunk)).toBe(false);
  });

  it('rechecks active app membership even if the caller reuses its context', async () => {
    await service.selectPublishedConfig(scope, [roleId]);
    await worker().runOnce();
    await pool.query(
      'DELETE FROM app_membership_roles WHERE membership_id = $1',
      [scope.membershipId],
    );
    expect(await repo.search(scope, 'Chính sách', model)).toEqual([]);
    await expect(
      service.selectPublishedConfig(scope, [roleId]),
    ).rejects.toThrow();
  });

  it('replays the same generation without duplicate jobs/chunks', async () => {
    const selected = await service.selectPublishedConfig(scope, [roleId]);
    expect(await service.rebuild(scope, selected.sourceId)).toBe(
      selected.jobId,
    );
    await worker().runOnce();
    expect(await service.rebuild(scope, selected.sourceId)).toBe(
      selected.jobId,
    );
    expect(await worker().runOnce()).toBe(false);
    expect(await chunkCount()).toBe(1);
  });

  it('rebuild creates a new generation after a failed job, then retries idempotently', async () => {
    const selected = await service.selectPublishedConfig(scope, [roleId]);
    await pool.query(
      `UPDATE index_jobs SET status = 'failed', error_code = 'INDEX_FAILED'
       WHERE id = $1`,
      [selected.jobId],
    );
    const retryId = await service.rebuild(scope, selected.sourceId);
    expect(retryId).not.toBe(selected.jobId);
    expect(await service.rebuild(scope, selected.sourceId)).toBe(retryId);
    const retry = await pool.query<{ generation: number; status: string }>(
      'SELECT generation, status FROM index_jobs WHERE id = $1',
      [retryId],
    );
    expect(retry.rows[0]).toEqual({ generation: 2, status: 'queued' });
    expect(await worker().runOnce()).toBe(true);
    expect(await service.rebuild(scope, selected.sourceId)).toBe(retryId);
  });

  it('claims one job under concurrent workers', async () => {
    await service.selectPublishedConfig(scope, [roleId]);
    const claimed = await Promise.all([
      repo.claim(config, pipeline),
      repo.claim(config, pipeline),
    ]);
    expect(claimed.filter(Boolean)).toHaveLength(1);
  });

  it('rejects an expired worker lease and recovers after a worker restart', async () => {
    await service.selectPublishedConfig(scope, [roleId]);
    const old = (await repo.claim(config, pipeline))!;
    const source = (await repo.loadSource(old))!;
    const chunks = chunkText(
      await reader.read(source),
      config.chunkCharacters,
      config.overlapCharacters,
    );
    await pool.query(
      `UPDATE index_jobs SET lease_until = now() - interval '1 second' WHERE id = $1`,
      [old.id],
    );
    const next = (await repo.claim(config, pipeline))!;
    expect(next.lease_token).not.toBe(old.lease_token);
    expect(await repo.complete(old, chunks, [[1, 0]])).toBe(false);
    expect(await repo.complete(next, chunks, [[1, 0]])).toBe(true);
    expect(await repo.search(scope, 'Chính sách', model)).toHaveLength(1);
  });

  it('blocks retrieval after revoke while chunks remain, then deletes with AI off', async () => {
    const selected = await service.selectPublishedConfig(scope, [roleId]);
    await worker().runOnce();
    await service.revoke(scope, selected.sourceId);
    expect(await chunkCount()).toBe(1);
    expect(await repo.search(scope, 'Chính sách', model, [1, 0])).toEqual([]);
    const cleanup = new AiIndexWorker(repo, reader, embedding, {
      ...config,
      enabled: false,
    });
    expect(await cleanup.runOnce()).toBe(true);
    expect(await chunkCount()).toBe(0);
  });

  it('does not resurrect a source revoked during embedding', async () => {
    const selected = await service.selectPublishedConfig(scope, [roleId]);
    embedding.embed.mockImplementationOnce(async (texts) => {
      await service.revoke(scope, selected.sourceId);
      return texts.map(() => [1, 0]);
    });
    await worker().runOnce();
    expect(await repo.search(scope, 'Chính sách', model)).toEqual([]);
    expect(
      (
        await pool.query<{ status: string }>(
          'SELECT status FROM index_jobs WHERE id = $1',
          [selected.jobId],
        )
      ).rows[0].status,
    ).toBe('cancelled');
    expect(await chunkCount()).toBe(0);
  });

  it('does not consume indexing retries while AI is disabled', async () => {
    const selected = await service.selectPublishedConfig(scope, [roleId]);
    const off = new AiIndexWorker(repo, reader, embedding, {
      ...config,
      enabled: false,
    });
    expect(await off.runOnce()).toBe(false);
    expect(
      (
        await pool.query<{ attempts: number }>(
          'SELECT attempts FROM index_jobs WHERE id = $1',
          [selected.jobId],
        )
      ).rows[0].attempts,
    ).toBe(0);
  });

  it('switches model generations atomically without mixing model vectors', async () => {
    const selected = await service.selectPublishedConfig(scope, [roleId]);
    await worker().runOnce();
    const changed = { ...config, embeddingModel: 'synthetic-test@2' };
    const model2 = { ...model, id: changed.embeddingModel };
    const nextService = new KnowledgeIndexService(
      repo,
      auth,
      model2,
      indexPipeline(changed),
      config.maxSourceBytes,
    );
    await nextService.rebuild(scope, selected.sourceId);
    expect(await repo.search(scope, 'Chính sách', model2, [1, 0])).toEqual([]);
    const next = new AiIndexWorker(
      repo,
      reader,
      {
        model: model2,
        embed: (texts) => Promise.resolve(texts.map(() => [0, 1])),
      },
      changed,
    );
    await next.runOnce();
    expect(await repo.search(scope, 'Chính sách', model, [1, 0])).toEqual([]);
    expect(await repo.search(scope, 'Chính sách', model2, [0, 1])).toHaveLength(
      1,
    );
    expect(await chunkCount()).toBe(1);
  });

  it('enforces source immutability, revision changes and cross-app role FKs', async () => {
    const selected = await service.selectPublishedConfig(scope, [roleId]);
    await expect(
      pool.query(
        `UPDATE knowledge_sources SET content_hash = $2 WHERE id = $1`,
        [selected.sourceId, 'b'.repeat(64)],
      ),
    ).rejects.toThrow('immutable');
    await expect(
      pool.query(
        `UPDATE knowledge_sources SET status = 'revoked' WHERE id = $1`,
        [selected.sourceId],
      ),
    ).rejects.toThrow('revision');
    const other = await fixture();
    await expect(
      service.selectPublishedConfig(scope, [other.roleId]),
    ).rejects.toThrow();
    await service.revoke(scope, selected.sourceId);
    await expect(
      pool.query(
        `UPDATE knowledge_sources SET status = 'active', auth_revision = auth_revision + 1 WHERE id = $1`,
        [selected.sourceId],
      ),
    ).rejects.toThrow('revision');
  });

  it('selects only clean supported files and rejects pending/rejected/cross-tenant files', async () => {
    for (const state of ['pending', 'rejected', 'failed']) {
      const fileId = await fileFixture(scope, state);
      await expect(
        service.selectCleanTextFile(scope, fileId, [roleId]),
      ).rejects.toMatchObject({ code: 'SOURCE_UNAVAILABLE' });
    }
    const clean = await fileFixture(scope, 'clean');
    expect(
      await service.selectCleanTextFile(scope, clean, [roleId]),
    ).toHaveProperty('jobId');
    const pdf = await fileFixture(scope, 'clean', 'application/pdf');
    await expect(
      service.selectCleanTextFile(scope, pdf, [roleId]),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_SOURCE' });
    const other = await fixture();
    const cross = await fileFixture(other.scope, 'clean');
    await expect(
      service.selectCleanTextFile(scope, cross, [roleId]),
    ).rejects.toMatchObject({ code: 'SOURCE_UNAVAILABLE' });
    const sibling = await fixture(scope);
    const siblingFile = await fileFixture(sibling.scope, 'clean');
    await expect(
      service.selectCleanTextFile(scope, siblingFile, [roleId]),
    ).rejects.toMatchObject({ code: 'SOURCE_UNAVAILABLE' });
  });

  it('pins record files to their version but keeps standalone app files readable after publish', async () => {
    const version2 = randomUUID();
    await pool.query(
      `INSERT INTO application_versions (id, tenant_id, application_id, version,
        schema_version, status, definition, definition_checksum, created_by_membership_id)
       VALUES ($1,$2,$3,2,'2.5','published',$4::jsonb,$5,$6)`,
      [
        version2,
        scope.tenantId,
        scope.applicationId,
        JSON.stringify({ name: 'Version 2 config' }),
        'c'.repeat(64),
        scope.membershipId,
      ],
    );
    const version2Scope = { ...scope, applicationVersionId: version2 };
    const fileId = await fileFixture(version2Scope, 'clean');
    await expect(
      service.selectCleanTextFile(scope, fileId, [roleId]),
    ).rejects.toMatchObject({ code: 'SOURCE_UNAVAILABLE' });

    const source: import('./knowledge-source.reader').IndexSource = {
      id: randomUUID(),
      tenant_id: scope.tenantId,
      application_id: scope.applicationId,
      application_version_id: scope.applicationVersionId,
      selected_by_membership_id: scope.membershipId,
      kind: 'file',
      stored_file_id: fileId,
      version: 1,
      content_hash: textHash('Chính sách nội bộ'),
      auth_revision: 1,
    };
    await pool.query(
      `INSERT INTO knowledge_sources (id, tenant_id, application_id,
        application_version_id, selected_by_membership_id, kind, stored_file_id,
        version, content_hash, status)
       VALUES ($1,$2,$3,$4,$5,'file',$6,1,$7,'active')`,
      [
        source.id,
        source.tenant_id,
        source.application_id,
        source.application_version_id,
        source.selected_by_membership_id,
        source.stored_file_id,
        source.content_hash,
      ],
    );
    await pool.query(
      `INSERT INTO knowledge_source_roles (tenant_id, application_id, source_id, role_id)
       VALUES ($1,$2,$3,$4)`,
      [scope.tenantId, scope.applicationId, source.id, roleId],
    );
    const jobId = await repo.transaction((client) =>
      repo.enqueue(client, source, model, pipeline),
    );
    const job = (await repo.claim(config, pipeline))!;
    expect(job.id).toBe(jobId);
    expect(await repo.loadSource(job)).toBeNull();
    await expect(reader.read(source)).rejects.toMatchObject({
      code: 'SOURCE_UNAVAILABLE',
    });

    const standalone = await standaloneFileFixture(scope, 'clean');
    const selected = await service.selectCleanTextFile(scope, standalone, [
      roleId,
    ]);
    expect(await worker().runOnce()).toBe(true);

    const newerScope = { ...scope, applicationVersionId: version2 };
    const results = await repo.search(newerScope, 'Chính sách', model, [1, 0]);
    expect(results.map((result) => result.source_id)).toContain(
      selected.sourceId,
    );
    expect(
      await repo.isCurrentOwnChunk(
        newerScope,
        results.find((result) => result.source_id === selected.sourceId)!,
      ),
    ).toBe(true);

    const configSource = await service.selectPublishedConfig(scope, [roleId]);
    expect(await worker().runOnce()).toBe(true);
    const newerResults = await repo.search(
      newerScope,
      'Chính sách',
      model,
      [1, 0],
    );
    expect(newerResults.map((result) => result.source_id)).toContain(
      configSource.sourceId,
    );
  });

  it('rejects dimension changes under the same model revision', async () => {
    const selected = await service.selectPublishedConfig(scope, [roleId]);
    const wrong = new KnowledgeIndexService(
      repo,
      auth,
      { ...model, dimensions: 3 },
      pipeline,
      config.maxSourceBytes,
    );
    await expect(wrong.rebuild(scope, selected.sourceId)).rejects.toMatchObject(
      { code: 'INVALID_MODEL_RESPONSE' },
    );
  });

  it('does not let a slow older generation overwrite a newer rebuild', async () => {
    const selected = await service.selectPublishedConfig(scope, [roleId]);
    const old = (await repo.claim(config, pipeline))!;
    const source = (await repo.loadSource(old))!;
    const chunks = chunkText(
      await reader.read(source),
      config.chunkCharacters,
      config.overlapCharacters,
    );
    const newerConfig = { ...config, embeddingModel: 'synthetic-test@new' };
    const newerModel = { ...model, id: newerConfig.embeddingModel };
    const newerService = new KnowledgeIndexService(
      repo,
      auth,
      newerModel,
      pipeline,
      config.maxSourceBytes,
    );
    await newerService.rebuild(scope, selected.sourceId);
    const newer = (await repo.claim(newerConfig, pipeline))!;
    expect(await repo.complete(newer, chunks, [[0, 1]])).toBe(true);
    expect(await repo.complete(old, chunks, [[1, 0]])).toBe(false);
    expect(
      await repo.search(scope, 'Chính sách', newerModel, [0, 1]),
    ).toHaveLength(1);
  });

  it('marks exhausted expired leases as failed and reports cleanup overdue', async () => {
    const selected = await service.selectPublishedConfig(scope, [roleId]);
    await pool.query(
      `UPDATE index_jobs SET status = 'running', attempts = $2,
       lease_until = now() - interval '1 minute' WHERE id = $1`,
      [selected.jobId, config.maxAttempts],
    );
    expect(await repo.claim(config, pipeline)).toBeNull();
    const failed = await pool.query<{ status: string; error_code: string }>(
      'SELECT status, error_code FROM index_jobs WHERE id = $1',
      [selected.jobId],
    );
    expect(failed.rows[0]).toEqual({
      status: 'failed',
      error_code: 'RETRY_EXHAUSTED',
    });
    await service.revoke(scope, selected.sourceId);
    await pool.query(
      `UPDATE index_jobs SET created_at = now() - interval '25 hours' WHERE kind = 'delete'`,
    );
    expect(await repo.overdueDeletionCount()).toBe(1);
  });
});
