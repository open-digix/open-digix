/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
