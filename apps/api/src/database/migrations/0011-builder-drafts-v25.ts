/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { Migration } from '../migrations';

/**
 * Builder v2.5 metadata owned by the Builder workstream.
 *
 * This migration is append-only. The catalog pin is nullable for existing v1
 * rows; new v2.5 drafts must receive it from the server-side catalog.
 */
export const builderV25FoundationMigration: Migration = {
  id: '0011_builder_drafts_v25',
  sql: String.raw`
    ALTER TABLE application_versions
      ADD COLUMN pinned_catalog_version varchar(80),
      ADD CONSTRAINT application_versions_pinned_catalog_version_format
        CHECK (
          pinned_catalog_version IS NULL OR
          pinned_catalog_version ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$'
        );
  `,
};
