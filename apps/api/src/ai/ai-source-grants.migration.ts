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

/** B13c AI-only grant layer.
 *
 * Generic app_shares remain the data-sharing policy. This table is the
 * additional, explicit approval required before a shared source can enter an
 * AI prompt. It is applied by the dedicated AI migration runner, never by the
 * core migration runner.
 */
export const aiSourceGrantsMigration: Migration = {
  id: '0201_ai_source_grants',
  sql: String.raw`
    -- The four-column key lets the AI grant pin itself to the exact B12 share
    -- while keeping source and target applications in the same tenant.
    ALTER TABLE app_shares
      ADD CONSTRAINT app_shares_tenant_id_id_source_target_unique
      UNIQUE (
        tenant_id,
        id,
        source_application_id,
        target_application_id
      );

    CREATE TABLE knowledge_source_grants (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      source_application_id uuid NOT NULL,
      source_id uuid NOT NULL,
      target_application_id uuid NOT NULL,
      target_application_version_id uuid NOT NULL,
      app_share_id uuid NOT NULL,
      status varchar(20) NOT NULL DEFAULT 'active',
      revision integer NOT NULL DEFAULT 1,
      approved_by_membership_id uuid NOT NULL,
      created_by_membership_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      revoked_at timestamptz,
      CONSTRAINT knowledge_source_grants_tenant_id_unique
        UNIQUE (tenant_id, id),
      CONSTRAINT knowledge_source_grants_identity_unique
        UNIQUE (
          tenant_id,
          source_application_id,
          source_id,
          target_application_id,
          target_application_version_id,
          app_share_id
        ),
      CONSTRAINT knowledge_source_grants_source_fk
        FOREIGN KEY (tenant_id, source_application_id, source_id)
        REFERENCES knowledge_sources (tenant_id, application_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT knowledge_source_grants_target_app_fk
        FOREIGN KEY (tenant_id, target_application_id)
        REFERENCES applications (tenant_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT knowledge_source_grants_target_version_fk
        FOREIGN KEY (
          tenant_id,
          target_application_id,
          target_application_version_id
        ) REFERENCES application_versions (
          tenant_id,
          application_id,
          id
        ) ON DELETE RESTRICT,
      CONSTRAINT knowledge_source_grants_share_fk
        FOREIGN KEY (
          tenant_id,
          app_share_id,
          source_application_id,
          target_application_id
        ) REFERENCES app_shares (
          tenant_id,
          id,
          source_application_id,
          target_application_id
        ) ON DELETE RESTRICT,
      CONSTRAINT knowledge_source_grants_approved_by_fk
        FOREIGN KEY (tenant_id, approved_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT knowledge_source_grants_created_by_fk
        FOREIGN KEY (tenant_id, created_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT knowledge_source_grants_different_apps
        CHECK (source_application_id <> target_application_id),
      CONSTRAINT knowledge_source_grants_status_valid
        CHECK (status IN ('active', 'revoked')),
      CONSTRAINT knowledge_source_grants_revision_positive
        CHECK (revision > 0),
      CONSTRAINT knowledge_source_grants_revocation_consistent
        CHECK (
          (status = 'active' AND revoked_at IS NULL)
          OR (status = 'revoked' AND revoked_at IS NOT NULL)
        )
    );

    CREATE INDEX knowledge_source_grants_resolver_idx
      ON knowledge_source_grants (
        tenant_id,
        target_application_id,
        target_application_version_id,
        source_id,
        status,
        revision
      );

    CREATE INDEX knowledge_source_grants_source_idx
      ON knowledge_source_grants (
        tenant_id,
        source_application_id,
        source_id,
        status
      );
  `,
};
