/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
