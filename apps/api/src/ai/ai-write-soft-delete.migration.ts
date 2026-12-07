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

import type { Migration } from '../database/migrations';

/**
 * Soft-delete columns for the two Phase 2 delete domains (plan 6.2).
 * A soft-deleted record stays in the table and can be restored within
 * 30 days (Decision 6); there is no hard-delete anywhere. List/get
 * queries in MaterialsRepository / CrmRepository exclude deleted rows.
 */
export const aiWriteSoftDeleteMigration: Migration = {
  id: '0208_ai_write_soft_delete',
  sql: String.raw`
    ALTER TABLE materials
      ADD COLUMN deleted_at timestamptz,
      ADD COLUMN deleted_by_membership_id uuid;
    ALTER TABLE customers
      ADD COLUMN deleted_at timestamptz,
      ADD COLUMN deleted_by_membership_id uuid;
    CREATE INDEX materials_deleted_idx
      ON materials (tenant_id, application_id, deleted_at);
    CREATE INDEX customers_deleted_idx
      ON customers (tenant_id, application_id, deleted_at);
  `,
};
