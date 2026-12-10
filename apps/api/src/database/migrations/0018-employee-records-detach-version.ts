/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
