/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { Migration } from '../database/migrations';

/** App-scoped optional documents for Builder AI. They are deliberately not
 * tied to application_version_id: a new draft must keep reading the same
 * approved design documentation until an editor revokes it.
 */
export const builderAiSourcesMigration: Migration = {
  id: '0205_builder_ai_sources',
  sql: String.raw`
    CREATE TABLE builder_ai_sources (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      file_id uuid NOT NULL,
      selected_by_membership_id uuid NOT NULL,
      status varchar(20) NOT NULL DEFAULT 'active',
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT builder_ai_sources_status_valid
        CHECK (status IN ('active', 'revoked')),
      CONSTRAINT builder_ai_sources_identity_unique
        UNIQUE (tenant_id, application_id, file_id),
      CONSTRAINT builder_ai_sources_app_fk
        FOREIGN KEY (tenant_id, application_id)
        REFERENCES applications (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT builder_ai_sources_file_fk
        FOREIGN KEY (tenant_id, file_id)
        REFERENCES stored_files (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT builder_ai_sources_selected_by_fk
        FOREIGN KEY (tenant_id, selected_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT
    );

    CREATE INDEX builder_ai_sources_app_idx
      ON builder_ai_sources (tenant_id, application_id, status, created_at DESC);
  `,
};
