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
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  AuditResult,
} from '../audit/constants/audit-policy.constants';
import { DATABASE_POOL } from '../database/database.module';
import type {
  BuilderApplicationDefinitionV1,
  BuilderDesignMetadata,
  BuilderOpenIssue,
  BuilderSourceMapping,
  BuilderSourceSegment,
} from './builder.types';
import type { BuilderSourceRevisionRecord } from './builder-source.repository';

export class BuilderVersionConflictError extends Error {
  constructor() {
    super('Draft lock version conflict');
    this.name = 'BuilderVersionConflictError';
  }
}

export class BuilderPublishConflictError extends Error {
  constructor() {
    super('Published application version precondition failed');
    this.name = 'BuilderPublishConflictError';
  }
}

export class BuilderPublishedVersionError extends Error {
  constructor() {
    super('Application version is already published');
    this.name = 'BuilderPublishedVersionError';
  }
}

export class BuilderReconciliationConflictError extends Error {
  constructor() {
    super('Application version reconciliation precondition failed');
    this.name = 'BuilderReconciliationConflictError';
  }
}

export interface ApplicationVersionRecord {
  readonly applicationId: string;
  readonly appKey: string;
  readonly appName: string;
  readonly appStatus: string;
  readonly versionId: string;
  readonly version: number;
  readonly versionStatus: string;
  readonly lockVersion: number;
  readonly currentRevisionId: string | null;
  readonly schemaVersion: string;
  readonly pinnedCatalogVersion: string | null;
  readonly workflowDeploymentId: string | null;
  readonly workflowDefinitionId: string | null;
}

export interface DraftDetailsRecord {
  readonly applicationId: string;
  readonly appKey: string;
  readonly appName: string;
  readonly appStatus: string;
  readonly versionId: string;
  readonly version: number;
  readonly versionStatus: string;
  readonly lockVersion: number;
  readonly revisionId: string | null;
  readonly revisionNo: number | null;
  readonly snapshotChecksum: string;
  readonly definition: BuilderApplicationDefinitionV1 | Record<string, unknown>;
  readonly sourceMappings: readonly BuilderSourceMapping[];
  readonly openIssues: readonly BuilderOpenIssue[];
  readonly createdAt: Date | null;
  readonly schemaVersion: string;
  readonly pinnedCatalogVersion: string | null;
}

export interface SaveNormalizedDraftInput {
  readonly tenantId: string;
  readonly applicationId: string;
  readonly applicationVersionId: string;
  readonly version: number;
  readonly sourceRevisionId: string;
  readonly definition: BuilderApplicationDefinitionV1;
  readonly sourceMappings: readonly BuilderSourceMapping[];
  readonly openIssues: readonly BuilderOpenIssue[];
  readonly snapshotChecksum: string;
  readonly createdByMembershipId: string;
}

export interface SavedNormalizedDraftResult {
  readonly revisionId: string;
  readonly revisionNo: number;
  readonly lockVersion: number;
  readonly snapshotChecksum: string;
  readonly createdAt: Date;
}

export interface UpdateDraftRevisionInput {
  readonly tenantId: string;
  readonly applicationId: string;
  readonly applicationVersionId: string;
  readonly version: number;
  readonly lockVersion: number;
  readonly definition: BuilderApplicationDefinitionV1 | Record<string, unknown>;
  readonly sourceMappings: readonly BuilderSourceMapping[];
  readonly openIssues: readonly BuilderOpenIssue[];
  readonly snapshotChecksum: string;
  readonly createdByMembershipId: string;
}

export interface PublishDraftInput {
  readonly tenantId: string;
  readonly applicationId: string;
  readonly applicationVersionId: string;
  readonly version: number;
  readonly lockVersion: number;
  readonly expectedChecksum: string;
  readonly publishedByMembershipId: string;
  readonly workflowDeploymentId?: string | null;
  readonly workflowDefinitionId?: string | null;
  /** Set only when the service already owns the publish advisory lock. */
  readonly publishLockHeld?: boolean;
}

export interface PublishedDraftResult {
  readonly version: number;
  readonly lockVersion: number;
  readonly snapshotChecksum: string;
  readonly publishedAt: Date;
}

export interface MarkPublishReconciliationRequiredInput {
  readonly tenantId: string;
  readonly applicationId: string;
  readonly applicationVersionId: string;
  readonly lockVersion: number;
  readonly expectedChecksum: string;
  readonly workflowDeploymentId: string;
  readonly workflowDefinitionId: string | null;
  readonly publishedByMembershipId: string;
}

export interface ReconcilePublishInput {
  readonly tenantId: string;
  readonly applicationId: string;
  readonly applicationVersionId: string;
  readonly version: number;
  readonly publishedByMembershipId: string;
  readonly workflowDeploymentId: string;
  readonly workflowDefinitionId: string;
}

interface ApplicationVersionRow extends QueryResultRow {
  application_id: string;
  app_key: string;
  app_name: string;
  app_status: string;
  version_id: string;
  version: number;
  version_status: string;
  lock_version: number;
  current_revision_id: string | null;
  schema_version: string;
  pinned_catalog_version: string | null;
  workflow_deployment_id: string | null;
  workflow_definition_id: string | null;
}

interface DraftDetailsRow extends QueryResultRow {
  application_id: string;
  app_key: string;
  app_name: string;
  app_status: string;
  version_id: string;
  version: number;
  version_status: string;
  lock_version: number;
  version_definition: BuilderApplicationDefinitionV1 | Record<string, unknown>;
  version_definition_checksum: string;
  revision_id: string | null;
  revision_no: number | null;
  revision_definition: BuilderApplicationDefinitionV1 | null;
  design_metadata: BuilderDesignMetadata | null;
  snapshot_checksum: string | null;
  revision_created_at: Date | null;
  schema_version: string;
  pinned_catalog_version: string | null;
}

interface SourceRevisionRow extends QueryResultRow {
  id: string;
  tenant_id: string;
  application_id: string;
  revision_no: number;
  sections: Record<string, string>;
  segments: BuilderSourceSegment[];
  created_by_membership_id: string;
  created_at: Date;
}

const FIND_APPLICATION_VERSION_QUERY = `
  SELECT
    a.id AS application_id,
    a.app_key,
    a.name AS app_name,
    a.status AS app_status,
    v.id AS version_id,
    v.version,
    v.status AS version_status,
    v.lock_version,
    v.current_revision_id,
    v.schema_version,
    v.pinned_catalog_version,
    v.workflow_deployment_id,
    v.workflow_definition_id
  FROM applications a
  JOIN application_versions v
    ON v.tenant_id = a.tenant_id AND v.application_id = a.id
  WHERE a.tenant_id = $1 AND a.id = $2 AND v.version = $3
`;

const FIND_DRAFT_DETAILS_QUERY = `
  SELECT
    a.id AS application_id,
    a.app_key,
    a.name AS app_name,
    a.status AS app_status,
    v.id AS version_id,
    v.version,
    v.status AS version_status,
    v.lock_version,
    v.schema_version,
    v.pinned_catalog_version,
    v.definition AS version_definition,
    v.definition_checksum AS version_definition_checksum,
    r.id AS revision_id,
    r.revision_no,
    r.definition AS revision_definition,
    r.design_metadata,
    r.snapshot_checksum,
    r.created_at AS revision_created_at
  FROM applications a
  JOIN application_versions v
    ON v.tenant_id = a.tenant_id AND v.application_id = a.id
  LEFT JOIN builder_draft_revisions r
    ON r.tenant_id = v.tenant_id
   AND r.application_id = v.application_id
   AND r.application_version_id = v.id
   AND r.id = v.current_revision_id
  WHERE a.tenant_id = $1 AND a.id = $2 AND v.version = $3
`;

const FIND_LATEST_SOURCE_REVISION_QUERY = `
  SELECT
    id,
    tenant_id,
    application_id,
    revision_no,
    sections,
    segments,
    created_by_membership_id,
    created_at
  FROM builder_source_revisions
  WHERE tenant_id = $1 AND application_id = $2
  ORDER BY revision_no DESC
  LIMIT 1
`;

const FIND_SOURCE_REVISION_BY_ID_QUERY = `
  SELECT
    id,
    tenant_id,
    application_id,
    revision_no,
    sections,
    segments,
    created_by_membership_id,
    created_at
  FROM builder_source_revisions
  WHERE tenant_id = $1 AND application_id = $2 AND id = $3
`;

const LOCK_VERSION_QUERY = `
  WITH advisory AS (
    SELECT pg_advisory_xact_lock(
      hashtextextended($1::text || ':' || $2::text, 0)
    )
  )
  SELECT av.lock_version
  FROM application_versions av
  CROSS JOIN advisory
  WHERE av.tenant_id = $1::uuid
    AND av.application_id = $2::uuid
    AND av.id = $3::uuid
  FOR UPDATE
`;

const GET_NEXT_REVISION_NO_QUERY = `
  SELECT COALESCE(MAX(revision_no), 0) + 1 AS next_rev
  FROM builder_draft_revisions
  WHERE tenant_id = $1 AND application_id = $2 AND application_version_id = $3
`;

const INSERT_DRAFT_REVISION_QUERY = `
  INSERT INTO builder_draft_revisions (
    tenant_id,
    application_id,
    application_version_id,
    revision_no,
    definition,
    design_metadata,
    snapshot_checksum,
    created_by_membership_id
  )
  VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8)
  RETURNING id, revision_no, created_at
`;

const INSERT_REVISION_SOURCE_QUERY = `
  INSERT INTO builder_revision_sources (
    tenant_id,
    application_id,
    application_version_id,
    revision_id,
    source_revision_id
  )
  VALUES ($1, $2, $3, $4, $5)
`;

const UPDATE_APPLICATION_VERSION_QUERY = `
  UPDATE application_versions
  SET
    current_revision_id = $4,
    definition = $5::jsonb,
    definition_checksum = $6,
    lock_version = lock_version + 1
  WHERE tenant_id = $1 AND application_id = $2 AND id = $3
  RETURNING lock_version
`;

const UPDATE_APPLICATION_QUERY = `
  UPDATE applications
  SET updated_at = now()
  WHERE tenant_id = $1 AND id = $2
`;

const PUBLISH_VERSION_STATE_QUERY = `
  WITH advisory AS (
    SELECT pg_advisory_xact_lock(
      hashtextextended($1 || ':' || $2, 0)
    )
  )
  SELECT av.status, av.lock_version, av.definition_checksum, av.definition
  FROM application_versions av
  CROSS JOIN advisory
  WHERE av.tenant_id = $1 AND av.application_id = $2 AND av.id = $3
  FOR UPDATE
`;

const PUBLISH_VERSION_STATE_QUERY_WITH_LOCK = `
  SELECT status, lock_version, definition_checksum, definition
  FROM application_versions
  WHERE tenant_id = $1 AND application_id = $2 AND id = $3
  FOR UPDATE
`;

const PUBLISH_VERSION_QUERY = `
  UPDATE application_versions
  SET
    status = 'published',
    published_by_membership_id = $4,
    published_at = now(),
    workflow_deployment_id = $7,
    workflow_definition_id = $8,
    lock_version = lock_version + 1
  WHERE tenant_id = $1
    AND application_id = $2
    AND id = $3
    AND status = 'draft'
    AND lock_version = $5
    AND definition_checksum = $6
  RETURNING lock_version, definition_checksum, published_at
`;

const MARK_PUBLISH_RECONCILIATION_QUERY = `
  UPDATE application_versions
  SET
    status = 'reconciliation_required',
    workflow_deployment_id = $4,
    workflow_definition_id = $5,
    published_by_membership_id = $8,
    lock_version = lock_version + 1
  WHERE tenant_id = $1
    AND application_id = $2
    AND id = $3
    AND status = 'draft'
    AND lock_version = $6
    AND definition_checksum = $7
`;

const RECONCILE_PUBLISH_QUERY = `
  UPDATE application_versions
  SET
    status = 'published',
    published_at = now(),
    lock_version = lock_version + 1
  WHERE tenant_id = $1
    AND application_id = $2
    AND id = $3
    AND status = 'reconciliation_required'
    AND workflow_deployment_id = $4
    AND workflow_definition_id = $5
  RETURNING lock_version, definition_checksum, published_at, definition
`;

@Injectable()
export class BuilderDraftRepository {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: Pool,
    private readonly audit: AuditService,
  ) {}

  async withPublishLock<T>(
    tenantId: string,
    applicationId: string,
    operation: () => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    const lockKey = `${tenantId}:${applicationId}`;
    let locked = false;

    try {
      await client.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', [
        lockKey,
      ]);
      locked = true;
      return await operation();
    } finally {
      if (locked) {
        try {
          await client.query(
            'SELECT pg_advisory_unlock(hashtextextended($1, 0))',
            [lockKey],
          );
        } catch {
          // Do not mask the publish result if cleanup is already failing.
        }
      }
      client.release();
    }
  }

  async findApplicationVersion(
    tenantId: string,
    applicationId: string,
    version: number,
  ): Promise<ApplicationVersionRecord | undefined> {
    const result = await this.pool.query<ApplicationVersionRow>(
      FIND_APPLICATION_VERSION_QUERY,
      [tenantId, applicationId, version],
    );
    const row = result.rows[0];
    if (!row) return undefined;

    return {
      applicationId: row.application_id,
      appKey: row.app_key,
      appName: row.app_name,
      appStatus: row.app_status,
      versionId: row.version_id,
      version: row.version,
      versionStatus: row.version_status,
      lockVersion: row.lock_version,
      currentRevisionId: row.current_revision_id,
      schemaVersion: row.schema_version,
      pinnedCatalogVersion: row.pinned_catalog_version,
      workflowDeploymentId: row.workflow_deployment_id ?? null,
      workflowDefinitionId: row.workflow_definition_id ?? null,
    };
  }

  async findDraftDetails(
    tenantId: string,
    applicationId: string,
    version: number,
  ): Promise<DraftDetailsRecord | undefined> {
    const result = await this.pool.query<DraftDetailsRow>(
      FIND_DRAFT_DETAILS_QUERY,
      [tenantId, applicationId, version],
    );
    const row = result.rows[0];
    if (!row) return undefined;

    const definition = row.revision_definition ?? row.version_definition ?? {};
    const snapshotChecksum =
      row.snapshot_checksum ?? row.version_definition_checksum;
    const metadata = row.design_metadata ?? {
      sourceMappings: [],
      openIssues: [],
    };

    return {
      applicationId: row.application_id,
      appKey: row.app_key,
      appName: row.app_name,
      appStatus: row.app_status,
      versionId: row.version_id,
      version: row.version,
      versionStatus: row.version_status,
      lockVersion: row.lock_version,
      revisionId: row.revision_id,
      revisionNo: row.revision_no,
      snapshotChecksum,
      definition,
      sourceMappings: metadata.sourceMappings ?? [],
      openIssues: metadata.openIssues ?? [],
      createdAt: row.revision_created_at,
      schemaVersion: row.schema_version,
      pinnedCatalogVersion: row.pinned_catalog_version,
    };
  }

  async findSourceRevision(
    tenantId: string,
    applicationId: string,
    sourceRevisionId?: string,
  ): Promise<BuilderSourceRevisionRecord | undefined> {
    const query = sourceRevisionId
      ? FIND_SOURCE_REVISION_BY_ID_QUERY
      : FIND_LATEST_SOURCE_REVISION_QUERY;
    const params = sourceRevisionId
      ? [tenantId, applicationId, sourceRevisionId]
      : [tenantId, applicationId];

    const result = await this.pool.query<SourceRevisionRow>(query, params);
    const row = result.rows[0];
    if (!row) return undefined;

    return {
      id: row.id,
      tenantId: row.tenant_id,
      applicationId: row.application_id,
      revisionNo: row.revision_no,
      sections: row.sections,
      segments: row.segments,
      createdByMembershipId: row.created_by_membership_id,
      createdAt: row.created_at,
    };
  }

  async saveNormalizedDraft(
    input: SaveNormalizedDraftInput,
  ): Promise<SavedNormalizedDraftResult> {
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const lockRes = await client.query(LOCK_VERSION_QUERY, [
        input.tenantId,
        input.applicationId,
        input.applicationVersionId,
      ]);
      if (lockRes.rows.length === 0) {
        throw new Error('Application version not found during lock');
      }

      const revRes = await client.query<{ next_rev: number }>(
        GET_NEXT_REVISION_NO_QUERY,
        [input.tenantId, input.applicationId, input.applicationVersionId],
      );
      const revisionNo = revRes.rows[0]?.next_rev ?? 1;

      const designMetadata: BuilderDesignMetadata = {
        sourceMappings: input.sourceMappings,
        openIssues: input.openIssues,
      };

      const insertRes = await client.query<{
        id: string;
        revision_no: number;
        created_at: Date;
      }>(INSERT_DRAFT_REVISION_QUERY, [
        input.tenantId,
        input.applicationId,
        input.applicationVersionId,
        revisionNo,
        JSON.stringify(input.definition),
        JSON.stringify(designMetadata),
        input.snapshotChecksum,
        input.createdByMembershipId,
      ]);
      const createdRevision = insertRes.rows[0];
      if (!createdRevision) {
        throw new Error('Failed to insert builder draft revision');
      }

      await client.query(INSERT_REVISION_SOURCE_QUERY, [
        input.tenantId,
        input.applicationId,
        input.applicationVersionId,
        createdRevision.id,
        input.sourceRevisionId,
      ]);

      const updateVerRes = await client.query<{ lock_version: number }>(
        UPDATE_APPLICATION_VERSION_QUERY,
        [
          input.tenantId,
          input.applicationId,
          input.applicationVersionId,
          createdRevision.id,
          JSON.stringify(input.definition),
          input.snapshotChecksum,
        ],
      );
      const updatedLockVersion = updateVerRes.rows[0]?.lock_version;
      if (updatedLockVersion === undefined) {
        throw new Error(
          'Failed to update application version with new draft revision',
        );
      }

      await client.query(UPDATE_APPLICATION_QUERY, [
        input.tenantId,
        input.applicationId,
      ]);

      await syncDraftRoleRows(client, input, input.definition);

      await this.audit.record(
        {
          tenantId: input.tenantId,
          actorMembershipId: input.createdByMembershipId,
          action: AuditAction.CONFIG_UPDATED,
          resourceType: 'application',
          resourceId: input.applicationId,
          result: AuditResult.SUCCESS,
          metadata: {
            appId: input.applicationId,
            configId: createdRevision.id,
            version: input.version,
          },
        },
        client,
      );

      await client.query('COMMIT');

      return {
        revisionId: createdRevision.id,
        revisionNo: createdRevision.revision_no,
        lockVersion: updatedLockVersion,
        snapshotChecksum: input.snapshotChecksum,
        createdAt: createdRevision.created_at,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async updateDraftRevision(
    input: UpdateDraftRevisionInput,
  ): Promise<SavedNormalizedDraftResult> {
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const lockRes = await client.query<{ lock_version: number }>(
        LOCK_VERSION_QUERY,
        [input.tenantId, input.applicationId, input.applicationVersionId],
      );
      const currentLock = lockRes.rows[0]?.lock_version;
      if (currentLock === undefined) {
        throw new Error('Application version not found during lock');
      }

      if (currentLock !== input.lockVersion) {
        throw new BuilderVersionConflictError();
      }

      const revRes = await client.query<{ next_rev: number }>(
        GET_NEXT_REVISION_NO_QUERY,
        [input.tenantId, input.applicationId, input.applicationVersionId],
      );
      const revisionNo = revRes.rows[0]?.next_rev ?? 1;

      const designMetadata: BuilderDesignMetadata = {
        sourceMappings: input.sourceMappings,
        openIssues: input.openIssues,
      };

      const insertRes = await client.query<{
        id: string;
        revision_no: number;
        created_at: Date;
      }>(INSERT_DRAFT_REVISION_QUERY, [
        input.tenantId,
        input.applicationId,
        input.applicationVersionId,
        revisionNo,
        JSON.stringify(input.definition),
        JSON.stringify(designMetadata),
        input.snapshotChecksum,
        input.createdByMembershipId,
      ]);
      const createdRevision = insertRes.rows[0];
      if (!createdRevision) {
        throw new Error('Failed to insert builder draft revision');
      }

      const updateVerRes = await client.query<{ lock_version: number }>(
        UPDATE_APPLICATION_VERSION_QUERY,
        [
          input.tenantId,
          input.applicationId,
          input.applicationVersionId,
          createdRevision.id,
          JSON.stringify(input.definition),
          input.snapshotChecksum,
        ],
      );
      const updatedLockVersion = updateVerRes.rows[0]?.lock_version;
      if (updatedLockVersion === undefined) {
        throw new Error(
          'Failed to update application version with new draft revision',
        );
      }

      await client.query(UPDATE_APPLICATION_QUERY, [
        input.tenantId,
        input.applicationId,
      ]);

      await syncDraftRoleRows(client, input, input.definition);

      await this.audit.record(
        {
          tenantId: input.tenantId,
          actorMembershipId: input.createdByMembershipId,
          action: AuditAction.CONFIG_UPDATED,
          resourceType: 'application',
          resourceId: input.applicationId,
          result: AuditResult.SUCCESS,
          metadata: {
            appId: input.applicationId,
            configId: createdRevision.id,
            version: input.version,
          },
        },
        client,
      );

      await client.query('COMMIT');

      return {
        revisionId: createdRevision.id,
        revisionNo: createdRevision.revision_no,
        lockVersion: updatedLockVersion,
        snapshotChecksum: input.snapshotChecksum,
        createdAt: createdRevision.created_at,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async publishDraft(input: PublishDraftInput): Promise<PublishedDraftResult> {
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const state = await client.query<{
        status: string;
        lock_version: number;
        definition_checksum: string;
        definition: unknown;
      }>(
        input.publishLockHeld
          ? PUBLISH_VERSION_STATE_QUERY_WITH_LOCK
          : PUBLISH_VERSION_STATE_QUERY,
        [input.tenantId, input.applicationId, input.applicationVersionId],
      );
      const current = state.rows[0];
      if (!current) {
        throw new Error('Application version not found during publish');
      }
      if (current.status === 'published') {
        throw new BuilderPublishedVersionError();
      }
      if (
        current.status !== 'draft' ||
        current.lock_version !== input.lockVersion ||
        current.definition_checksum !== input.expectedChecksum
      ) {
        throw new BuilderPublishConflictError();
      }

      const published = await client.query<{
        lock_version: number;
        definition_checksum: string;
        published_at: Date;
      }>(PUBLISH_VERSION_QUERY, [
        input.tenantId,
        input.applicationId,
        input.applicationVersionId,
        input.publishedByMembershipId,
        input.lockVersion,
        input.expectedChecksum,
        input.workflowDeploymentId ?? null,
        input.workflowDefinitionId ?? null,
      ]);
      const row = published.rows[0];
      if (!row) {
        throw new BuilderPublishConflictError();
      }
      await syncApplicationRoles(client, input, current.definition);

      await this.audit.record(
        {
          tenantId: input.tenantId,
          actorMembershipId: input.publishedByMembershipId,
          action: AuditAction.APP_PUBLISHED,
          resourceType: 'application',
          resourceId: input.applicationId,
          result: AuditResult.SUCCESS,
          metadata: {
            appId: input.applicationId,
            versionId: input.applicationVersionId,
            version: input.version,
            environment: 'local',
          },
        },
        client,
      );

      await client.query('COMMIT');
      return {
        version: input.version,
        lockVersion: row.lock_version,
        snapshotChecksum: row.definition_checksum,
        publishedAt: row.published_at,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async markPublishReconciliationRequired(
    input: MarkPublishReconciliationRequiredInput,
  ): Promise<boolean> {
    const result = await this.pool.query(MARK_PUBLISH_RECONCILIATION_QUERY, [
      input.tenantId,
      input.applicationId,
      input.applicationVersionId,
      input.workflowDeploymentId,
      input.workflowDefinitionId,
      input.lockVersion,
      input.expectedChecksum,
      input.publishedByMembershipId,
    ]);
    return result.rowCount === 1;
  }

  async reconcilePublish(
    input: ReconcilePublishInput,
  ): Promise<PublishedDraftResult> {
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      const published = await client.query<{
        lock_version: number;
        definition_checksum: string;
        published_at: Date;
        definition: unknown;
      }>(RECONCILE_PUBLISH_QUERY, [
        input.tenantId,
        input.applicationId,
        input.applicationVersionId,
        input.workflowDeploymentId,
        input.workflowDefinitionId,
      ]);
      const row = published.rows[0];
      if (!row) {
        throw new BuilderReconciliationConflictError();
      }
      await syncApplicationRoles(client, input, row.definition);

      await this.audit.record(
        {
          tenantId: input.tenantId,
          actorMembershipId: input.publishedByMembershipId,
          action: AuditAction.APP_PUBLISHED,
          resourceType: 'application',
          resourceId: input.applicationId,
          result: AuditResult.SUCCESS,
          metadata: {
            appId: input.applicationId,
            versionId: input.applicationVersionId,
            version: input.version,
            environment: 'local',
            reconciled: true,
          },
        },
        client,
      );

      await client.query('COMMIT');
      return {
        version: input.version,
        lockVersion: row.lock_version,
        snapshotChecksum: row.definition_checksum,
        publishedAt: row.published_at,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

interface DraftDefinitionRole {
  readonly id: string;
  readonly name?: string;
  readonly permissions: readonly string[];
}

function extractDefinitionRoles(
  rawDefinition: unknown,
): DraftDefinitionRole[] | null {
  if (!isRecord(rawDefinition) || !Array.isArray(rawDefinition.roles)) {
    return null;
  }
  const roles = rawDefinition.roles.filter(
    (role): role is { id: string; name?: string; permissions: string[] } =>
      isRecord(role) &&
      typeof role.id === 'string' &&
      Array.isArray(role.permissions) &&
      role.permissions.every((permission) => typeof permission === 'string'),
  );
  // The legacy v1 contract uses string role names and has no permission list.
  if (roles.length !== rawDefinition.roles.length) return null;
  return roles;
}

/**
 * Make roles saved in a draft available to the app role assignment screen.
 * Only the role rows are written here: permissions still come from the
 * published version when the draft is published, so an unpublished role never
 * grants access at runtime.
 */
async function syncDraftRoleRows(
  client: PoolClient,
  input: Pick<PublishDraftInput, 'tenantId' | 'applicationId'>,
  rawDefinition: unknown,
): Promise<void> {
  const roles = extractDefinitionRoles(rawDefinition);
  if (!roles) return;
  await upsertApplicationRoles(client, input, roles, false);
}

async function upsertApplicationRoles(
  client: PoolClient,
  input: Pick<PublishDraftInput, 'tenantId' | 'applicationId'>,
  roles: readonly DraftDefinitionRole[],
  syncPermissions: boolean,
): Promise<void> {
  for (const role of roles) {
    const upsert = await client.query<{ id: string }>(
      `INSERT INTO application_roles
         (tenant_id, application_id, code, name, is_system)
       VALUES ($1, $2, $3, $4, false)
       ON CONFLICT (tenant_id, application_id, code)
       ${
         syncPermissions
           ? `DO UPDATE SET name = EXCLUDED.name, updated_at = now()
              WHERE application_roles.is_system = false`
           : 'DO NOTHING'
       }
       RETURNING id`,
      [input.tenantId, input.applicationId, role.id, role.name ?? role.id],
    );
    const row = upsert.rows[0];
    // Never overwrite or grant definition permissions to a system role.
    if (!row || !syncPermissions) continue;
    await client.query(
      `DELETE FROM application_role_permissions
       WHERE tenant_id = $1 AND application_id = $2 AND role_id = $3`,
      [input.tenantId, input.applicationId, row.id],
    );
    if (role.permissions.length > 0) {
      // A saved older definition may still contain the former broad employee
      // permission; publishing it must not reintroduce cross-employee reads.
      const permissions =
        role.id === 'employee' || role.id === 'attendance_employee'
          ? [
              ...role.permissions.filter(
                (permission) => permission !== 'hr.attendance.events.read',
              ),
              ...(role.permissions.includes('hr.attendance.events.read')
                ? ['hr.attendance.events.read_self']
                : []),
            ]
          : role.permissions;
      await client.query(
        `INSERT INTO application_role_permissions
           (tenant_id, application_id, role_id, permission)
         SELECT $1, $2, $3, permission
         FROM unnest($4::text[]) AS permission
         ON CONFLICT DO NOTHING`,
        [input.tenantId, input.applicationId, row.id, permissions],
      );
    }
  }
}

async function syncApplicationRoles(
  client: PoolClient,
  input: Pick<PublishDraftInput, 'tenantId' | 'applicationId'>,
  rawDefinition: unknown,
): Promise<void> {
  const roles = extractDefinitionRoles(rawDefinition);
  if (!roles) return;
  const roleCodes = roles.map((role) => role.id);

  await client.query(
    `DELETE FROM app_membership_roles amr
     USING application_roles ar
     WHERE amr.tenant_id = ar.tenant_id
       AND amr.application_id = ar.application_id
       AND amr.role_id = ar.id
       AND ar.tenant_id = $1 AND ar.application_id = $2
       AND ar.is_system = false
       AND NOT (ar.code = ANY($3::text[]))`,
    [input.tenantId, input.applicationId, roleCodes],
  );
  await client.query(
    `DELETE FROM application_role_permissions arp
     USING application_roles ar
     WHERE arp.tenant_id = ar.tenant_id
       AND arp.application_id = ar.application_id
       AND arp.role_id = ar.id
       AND ar.tenant_id = $1 AND ar.application_id = $2
       AND ar.is_system = false
       AND NOT (ar.code = ANY($3::text[]))`,
    [input.tenantId, input.applicationId, roleCodes],
  );

  await upsertApplicationRoles(client, input, roles, true);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
