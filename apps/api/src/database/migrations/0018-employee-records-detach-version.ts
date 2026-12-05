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

/**
 * Keep application_version_id as optional provenance only. Employee data is
 * owned by tenant + application and must survive publishing a new version.
 * Existing provenance values are intentionally preserved.
 */
export const employeeRecordsDetachVersionMigration: Migration = {
  id: '0018_employee_records_detach_version',
  sql: String.raw`
    ALTER TABLE employee_records
      ALTER COLUMN application_version_id DROP NOT NULL;

    ALTER TABLE employee_records
      DROP CONSTRAINT IF EXISTS employee_records_application_version_fk;
  `,
};
