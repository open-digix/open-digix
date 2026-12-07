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
import { ApplicationAclBootstrapService } from '../identity/application-acl-bootstrap.service';
import { builderJsonChecksum } from './builder-checksum';

export class BuilderBaseVersionNotPublishedError extends Error {
  constructor() {
    super('The base application version is not published');
    this.name = 'BuilderBaseVersionNotPublishedError';
  }
}

export class BuilderApplicationNotFoundError extends Error {
  constructor() {
    super('The application was not found in the active tenant');
    this.name = 'BuilderApplicationNotFoundError';
  }
}

export class BuilderBaseVersionNotFoundError extends Error {
  constructor() {
    super('The base application version was not found');
    this.name = 'BuilderBaseVersionNotFoundError';
  }
}

export class BuilderDraftVersionExistsError extends Error {
  constructor() {
    super('The next application version already exists');
    this.name = 'BuilderDraftVersionExistsError';
  }
}

export interface CreateBuilderApplicationInput {
  readonly tenantId: string;
  readonly createdByMembershipId: string;
  readonly appKey: string;
  readonly name: string;
  readonly goal?: string;
  readonly departmentRefs: readonly string[];
  readonly templateKey?: string;
  readonly schemaVersion: string;
  readonly initialDefinition: Readonly<Record<string, unknown>>;
  readonly definitionChecksum: string;
  readonly pinnedCatalogVersion?: string;
  readonly presetVersion?: number;
}

export interface CreatedBuilderApplication {
  readonly appId: string;
  readonly appKey: string;
  readonly name: string;
  readonly status: 'draft';
  readonly versionId: string;
  readonly version: number;
  readonly versionStatus: 'draft';
  readonly lockVersion: number;
}

export interface CreateBuilderDraftVersionInput {
  readonly tenantId: string;
  readonly applicationId: string;
  readonly baseVersion: number;
  readonly createdByMembershipId: string;
}

export interface CreatedBuilderDraftVersion {
  readonly appId: string;
  readonly versionId: string;
  readonly version: number;
  readonly status: 'draft';
  readonly schemaVersion: string;
  readonly lockVersion: number;
  readonly snapshotChecksum: string;
  readonly pinnedCatalogVersion: string | null;
  readonly baseVersion: number;
}

export interface AccessibleBuilderApplication {
  readonly appId: string;
  readonly appKey: string;
  readonly name: string;
  readonly appStatus: string;
  readonly updatedAt: string;
  readonly schemaVersion: string;
  readonly version: number;
  readonly versionStatus: string;
  readonly lockVersion: number;
  readonly snapshotChecksum: string;
  readonly pinnedCatalogVersion: string | null;
}

interface ApplicationRow extends QueryResultRow {
  id: string;
  app_key: string;
  name: string;
  status: 'draft';
}

interface ApplicationVersionRow extends QueryResultRow {
  id: string;
  version: number;
  status: 'draft';
  lock_version: number;
}

interface PublishedVersionRow extends QueryResultRow {
  application_id: string;
  version_id: string;
  version: number;
  version_status: string;
  schema_version: string;
  definition: Record<string, unknown>;
  definition_checksum: string;
  pinned_catalog_version: string | null;
}

interface CreatedDraftVersionRow extends QueryResultRow {
  id: string;
  version: number;
  status: 'draft';
  schema_version: string;
  lock_version: number;
  definition_checksum: string;
  pinned_catalog_version: string | null;
}

interface AccessibleApplicationRow extends QueryResultRow {
  app_id: string;
  app_key: string;
  name: string;
  app_status: string;
  updated_at: Date | string;
  schema_version: string;
  version: number;
  version_status: string;
  lock_version: number;
  definition_checksum: string;
  pinned_catalog_version: string | null;
}

const LIST_ACCESSIBLE_APPLICATIONS_QUERY = `
  SELECT
    a.id AS app_id,
    a.app_key,
    a.name,
    a.status AS app_status,
    a.updated_at,
    v.schema_version,
    v.version,
    v.status AS version_status,
    v.lock_version,
    v.definition_checksum,
    v.pinned_catalog_version
  FROM applications a
  JOIN application_versions v
    ON v.tenant_id = a.tenant_id
   AND v.application_id = a.id
  WHERE a.tenant_id = $1
    AND a.status <> 'retired'
    AND EXISTS (
      SELECT 1
      FROM app_membership_roles amr
      JOIN application_role_permissions arp
        ON arp.tenant_id = amr.tenant_id
       AND arp.application_id = amr.application_id
       AND arp.role_id = amr.role_id
      WHERE amr.tenant_id = a.tenant_id
        AND amr.application_id = a.id
        AND amr.membership_id = $2
        AND arp.permission = 'app.draft.read'
    )
  ORDER BY a.updated_at DESC, a.id, v.version DESC
`;

const RETIRE_APPLICATION_QUERY = `
  UPDATE applications
  SET status = 'retired',
      updated_at = now()
  WHERE tenant_id = $1
    AND id = $2
    AND status <> 'retired'
  RETURNING id
`;

const CREATE_APPLICATION_QUERY = `
  INSERT INTO applications (
    tenant_id,
    app_key,
    name,
    status,
    goal,
    department_refs,
    template_key
  )
  VALUES ($1, $2, $3, 'draft', $4, $5::jsonb, $6)
  RETURNING id, app_key, name, status
`;

const CREATE_APPLICATION_VERSION_QUERY = `
  INSERT INTO application_versions (
    tenant_id,
    application_id,
    version,
    schema_version,
    status,
    definition,
    definition_checksum,
    pinned_catalog_version,
    created_by_membership_id
  )
  VALUES ($1, $2, 1, $3, 'draft', $4, $5, $6, $7)
  RETURNING id, version, status, lock_version
`;

const LOCK_PUBLISHED_VERSION_QUERY = `
  SELECT
    v.application_id,
    v.id AS version_id,
    v.version,
    v.status AS version_status,
    v.schema_version,
    v.definition,
    v.definition_checksum,
    v.pinned_catalog_version
  FROM application_versions v
  WHERE v.tenant_id = $1::uuid
    AND v.application_id = $2::uuid
    AND v.version = $3
  FOR UPDATE
`;

const APPLICATION_EXISTS_QUERY = `
  SELECT 1
  FROM applications
  WHERE tenant_id = $1::uuid
    AND id = $2::uuid
`;

const CREATE_DRAFT_VERSION_QUERY = `
  INSERT INTO application_versions (
    tenant_id,
    application_id,
    version,
    schema_version,
    status,
    definition,
    definition_checksum,
    pinned_catalog_version,
    created_by_membership_id
  )
  VALUES ($1::uuid, $2::uuid, $3, $4, 'draft', $5::jsonb, $6, $7, $8::uuid)
  RETURNING id, version, status, schema_version, lock_version,
    definition_checksum, pinned_catalog_version
`;

@Injectable()
export class BuilderApplicationRepository {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: Pool,
    private readonly aclBootstrap: ApplicationAclBootstrapService,
  ) {}

  async listAccessibleApplications(
    tenantId: string,
    membershipId: string,
  ): Promise<readonly AccessibleBuilderApplication[]> {
    const result = await this.pool.query<AccessibleApplicationRow>(
      LIST_ACCESSIBLE_APPLICATIONS_QUERY,
      [tenantId, membershipId],
    );

    return result.rows.map((row) => ({
      appId: row.app_id,
      appKey: row.app_key,
      name: row.name,
      appStatus: row.app_status,
      updatedAt:
        row.updated_at instanceof Date
          ? row.updated_at.toISOString()
          : String(row.updated_at),
      schemaVersion: row.schema_version,
      version: row.version,
      versionStatus: row.version_status,
      lockVersion: row.lock_version,
      snapshotChecksum: row.definition_checksum,
      pinnedCatalogVersion: row.pinned_catalog_version,
    }));
  }

  async createDraft(
    input: CreateBuilderApplicationInput,
  ): Promise<CreatedBuilderApplication> {
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      const application = await insertApplication(client, input);
      await this.aclBootstrap.initialize(client, {
        tenantId: input.tenantId,
        applicationId: application.id,
        creatorMembershipId: input.createdByMembershipId,
      });
      const version = await insertApplicationVersion(
        client,
        input,
        application.id,
      );
      await client.query('COMMIT');

      return {
        appId: application.id,
        appKey: application.app_key,
        name: application.name,
        status: application.status,
        versionId: version.id,
        version: version.version,
        versionStatus: version.status,
        lockVersion: version.lock_version,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async createDraftVersion(
    input: CreateBuilderDraftVersionInput,
  ): Promise<CreatedBuilderDraftVersion> {
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      const baseResult = await client.query<PublishedVersionRow>(
        LOCK_PUBLISHED_VERSION_QUERY,
        [input.tenantId, input.applicationId, input.baseVersion],
      );
      const base = baseResult.rows[0];
      if (!base) {
        const applicationResult = await client.query(APPLICATION_EXISTS_QUERY, [
          input.tenantId,
          input.applicationId,
        ]);
        if (applicationResult.rows.length === 0) {
          throw new BuilderApplicationNotFoundError();
        }
        throw new BuilderBaseVersionNotFoundError();
      }
      if (base.version_status !== 'published') {
        throw new BuilderBaseVersionNotPublishedError();
      }
      const version = base.version + 1;
      const definition = {
        ...base.definition,
        version,
      };
      const snapshotChecksum = builderJsonChecksum(definition);

      let result: { rows: CreatedDraftVersionRow[] };
      try {
        result = await client.query<CreatedDraftVersionRow>(
          CREATE_DRAFT_VERSION_QUERY,
          [
            input.tenantId,
            input.applicationId,
            version,
            base.schema_version,
            JSON.stringify(definition),
            snapshotChecksum,
            base.pinned_catalog_version,
            input.createdByMembershipId,
          ],
        );
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new BuilderDraftVersionExistsError();
        }
        throw error;
      }

      const created = result.rows[0];
      if (!created) {
        throw new Error('Database did not return the created draft version');
      }
      await client.query('COMMIT');

      return {
        appId: input.applicationId,
        versionId: created.id,
        version: created.version,
        status: created.status,
        schemaVersion: created.schema_version,
        lockVersion: created.lock_version,
        snapshotChecksum: created.definition_checksum,
        pinnedCatalogVersion: created.pinned_catalog_version,
        baseVersion: base.version,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async retireApplication(
    tenantId: string,
    applicationId: string,
  ): Promise<{ readonly appId: string; readonly status: 'retired' }> {
    const result = await this.pool.query<{ id: string }>(
      RETIRE_APPLICATION_QUERY,
      [tenantId, applicationId],
    );
    if (result.rows.length === 0) {
      throw new BuilderApplicationNotFoundError();
    }
    return {
      appId: result.rows[0].id,
      status: 'retired',
    };
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === '23505'
  );
}

async function insertApplication(
  client: PoolClient,
  input: CreateBuilderApplicationInput,
): Promise<ApplicationRow> {
  const result = await client.query<ApplicationRow>(CREATE_APPLICATION_QUERY, [
    input.tenantId,
    input.appKey,
    input.name,
    input.goal ?? null,
    JSON.stringify(input.departmentRefs),
    input.templateKey ?? null,
  ]);
  const row = result.rows[0];
  if (!row) throw new Error('Database did not return the created application');
  return row;
}

async function insertApplicationVersion(
  client: PoolClient,
  input: CreateBuilderApplicationInput,
  applicationId: string,
): Promise<ApplicationVersionRow> {
  const definition =
    input.schemaVersion === '2.5'
      ? { ...input.initialDefinition, appId: applicationId }
      : input.initialDefinition;
  const definitionChecksum = builderJsonChecksum(definition);
  const result = await client.query<ApplicationVersionRow>(
    CREATE_APPLICATION_VERSION_QUERY,
    [
      input.tenantId,
      applicationId,
      input.schemaVersion,
      JSON.stringify(definition),
      definitionChecksum,
      input.pinnedCatalogVersion ?? null,
      input.createdByMembershipId,
    ],
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error('Database did not return the created application version');
  }
  return row;
}
