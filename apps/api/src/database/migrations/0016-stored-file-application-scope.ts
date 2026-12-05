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
