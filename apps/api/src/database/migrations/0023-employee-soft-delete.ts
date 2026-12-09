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
 * Soft-delete for employee records.
 *
 * There is no hard delete: a deleted row stays in `employee_records` with
 * `deleted_at` set, and read/update queries exclude it. The delete actor is
 * kept for audit alongside the existing audit trail.
 */
export const employeeSoftDeleteMigration: Migration = {
  id: '0023_employee_soft_delete',
  sql: String.raw`
    ALTER TABLE employee_records
      ADD COLUMN deleted_at timestamptz,
      ADD COLUMN deleted_by_membership_id uuid,
      ADD CONSTRAINT employee_records_deleted_by_fk
        FOREIGN KEY (tenant_id, deleted_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT;

    CREATE INDEX employee_records_app_deleted_idx
      ON employee_records (tenant_id, application_id, deleted_at)
      WHERE deleted_at IS NOT NULL;
  `,
};
