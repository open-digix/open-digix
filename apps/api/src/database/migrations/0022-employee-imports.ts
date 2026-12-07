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

export const employeeImportsMigration: Migration = {
  id: '0022_employee_imports',
  sql: String.raw`
    CREATE TABLE employee_imports (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      file_id uuid NOT NULL,
      created_by_membership_id uuid NOT NULL,
      status varchar(20) NOT NULL DEFAULT 'preview',
      file_hash char(64) NOT NULL,
      mapping jsonb NOT NULL,
      rows jsonb NOT NULL,
      result jsonb,
      created_at timestamptz NOT NULL DEFAULT now(),
      confirmed_at timestamptz,
      processing_started_at timestamptz,
      processing_token uuid,
      expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
      CONSTRAINT employee_imports_app_fk FOREIGN KEY (tenant_id, application_id)
        REFERENCES applications (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT employee_imports_file_fk FOREIGN KEY (tenant_id, file_id)
        REFERENCES stored_files (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT employee_imports_creator_fk FOREIGN KEY (tenant_id, created_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT employee_imports_status_valid CHECK (status IN ('preview', 'processing', 'completed')),
      CONSTRAINT employee_imports_rows_array CHECK (jsonb_typeof(rows) = 'array'),
      CONSTRAINT employee_imports_scope_unique UNIQUE (tenant_id, application_id, id)
    );
    CREATE INDEX employee_imports_scope_created_idx
      ON employee_imports (tenant_id, application_id, created_at DESC);
  `,
};
