/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { Migration } from '../migrations';

/** Allows standalone tenant/application-scoped documents without a business record. */
export const storedFileApplicationScopeMigration: Migration = {
  id: '0016_stored_file_application_scope',
  sql: String.raw`
    ALTER TABLE stored_files
      ADD COLUMN IF NOT EXISTS application_id uuid;

    UPDATE stored_files AS f
    SET application_id = r.application_id
    FROM business_records AS r
    WHERE f.tenant_id = r.tenant_id
      AND f.record_id = r.id
      AND f.application_id IS NULL;

    DO $$ 
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'stored_files_application_fk'
      ) THEN
        ALTER TABLE stored_files
          ADD CONSTRAINT stored_files_application_fk
          FOREIGN KEY (tenant_id, application_id)
          REFERENCES applications (tenant_id, id) ON DELETE RESTRICT;
      END IF;
    END $$;

    CREATE INDEX IF NOT EXISTS stored_files_application_idx
      ON stored_files (tenant_id, application_id, created_at DESC);
  `,
};
