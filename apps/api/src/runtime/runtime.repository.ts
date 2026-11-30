import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';
import { DATABASE_POOL } from '../database/database.module';

export interface PublishedRuntimeRecord {
  readonly applicationId: string;
  readonly version: number;
  readonly schemaVersion: string;
  readonly name: string;
  readonly pinnedCatalogVersion: string | null;
  readonly snapshotChecksum: string;
  readonly definition: unknown;
}

interface PublishedRuntimeRow {
  application_id: string;
  version: number;
  schema_version: string;
  name: string;
  pinned_catalog_version: string | null;
  definition_checksum: string;
  definition: unknown;
}

@Injectable()
export class RuntimeRepository {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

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
        'SELECT v.application_id, v.version, v.schema_version, a.name,',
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
      name: row.name,
      pinnedCatalogVersion: row.pinned_catalog_version,
      snapshotChecksum: row.definition_checksum,
      definition: row.definition,
    };
  }
}
