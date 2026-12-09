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
import type { Pool } from 'pg';
import { DATABASE_POOL } from '../database/database.module';

export interface PublishedRuntimeRecord {
  readonly applicationId: string;
  readonly appKey?: string;
  readonly version: number;
  readonly schemaVersion: string;
  readonly pinnedCatalogVersion: string | null;
  readonly snapshotChecksum: string;
  readonly definition: unknown;
}

export type AccessiblePublishedRuntimeRecord = PublishedRuntimeRecord;

interface PublishedRuntimeRow {
  application_id: string;
  app_key?: string;
  version: number;
  schema_version: string;
  pinned_catalog_version: string | null;
  definition_checksum: string;
  definition: unknown;
}

const LIST_ACCESSIBLE_PUBLISHED_QUERY = `
  SELECT
    latest.application_id,
    latest.app_key,
    latest.version,
    latest.schema_version,
    latest.pinned_catalog_version,
    latest.definition_checksum,
    latest.definition
  FROM (
    SELECT DISTINCT ON (v.application_id)
      v.application_id,
      a.app_key,
      v.version,
      v.schema_version,
      v.pinned_catalog_version,
      v.definition_checksum,
      v.definition,
      a.updated_at
    FROM application_versions v
    INNER JOIN applications a
      ON a.tenant_id = v.tenant_id
     AND a.id = v.application_id
    WHERE v.tenant_id = $1::uuid
      AND v.status = 'published'
      AND a.status <> 'retired'
      AND EXISTS (
        SELECT 1
        FROM tenant_memberships tm
        INNER JOIN app_membership_roles amr
          ON amr.tenant_id = tm.tenant_id
         AND amr.membership_id = tm.id
         AND amr.application_id = v.application_id
        WHERE tm.tenant_id = v.tenant_id
          AND tm.id = $2::uuid
          AND tm.status = 'active'
      )
    ORDER BY v.application_id, v.version DESC
  ) latest
  ORDER BY latest.updated_at DESC
`;

@Injectable()
export class RuntimeRepository {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  async listAccessiblePublished(
    tenantId: string,
    membershipId: string,
  ): Promise<readonly AccessiblePublishedRuntimeRecord[]> {
    const result = await this.pool.query<PublishedRuntimeRow>(
      LIST_ACCESSIBLE_PUBLISHED_QUERY,
      [tenantId, membershipId],
    );

    return result.rows.map((row) => ({
      applicationId: row.application_id,
      appKey: row.app_key,
      version: row.version,
      schemaVersion: row.schema_version,
      pinnedCatalogVersion: row.pinned_catalog_version,
      snapshotChecksum: row.definition_checksum,
      definition: row.definition,
    }));
  }

  async findPublished(
    tenantId: string,
    applicationId: string,
    version?: number,
  ): Promise<PublishedRuntimeRecord | undefined> {
    const parameters: Array<string | number> = [tenantId, applicationId];
    const versionClause =
      version === undefined
        ? ''
        : `  AND v.version = $${parameters.push(version)}`;
    const result = await this.pool.query<PublishedRuntimeRow>(
      [
        'SELECT v.application_id, v.version, v.schema_version,',
        '       v.pinned_catalog_version, v.definition_checksum, v.definition',
        'FROM applications a',
        'INNER JOIN application_versions v',
        '  ON v.tenant_id = a.tenant_id',
        ' AND v.application_id = a.id',
        "WHERE a.tenant_id = $1 AND a.id = $2 AND a.status <> 'retired'",
        "  AND v.status = 'published'",
        versionClause,
        'ORDER BY v.version DESC',
        'LIMIT 1',
      ].join(String.fromCharCode(10)),
      parameters,
    );

    const row = result.rows[0];
    if (!row) {
      return undefined;
    }

    return {
      applicationId: row.application_id,
      version: row.version,
      schemaVersion: row.schema_version,
      pinnedCatalogVersion: row.pinned_catalog_version,
      snapshotChecksum: row.definition_checksum,
      definition: row.definition,
    };
  }
}
