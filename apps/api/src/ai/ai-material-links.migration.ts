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

/** Explicit, owner-approved link between a B12 material and an AI file source.
 * No existing material/business-record UUID is inferred to refer to the other.
 */
export const aiMaterialLinksMigration: Migration = {
  id: '0202_ai_material_links',
  sql: String.raw`
    -- Source version must be enforced by PostgreSQL, not only the link API.
    -- Source IDs are already globally unique; this composite key permits a
    -- version-scoped FK without changing the published 0200 migration.
    ALTER TABLE knowledge_sources
      ADD CONSTRAINT knowledge_sources_tenant_app_version_id_unique
      UNIQUE (tenant_id, application_id, application_version_id, id);

    CREATE TABLE ai_material_source_links (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      application_version_id uuid NOT NULL,
      material_id uuid NOT NULL,
      source_id uuid NOT NULL,
      created_by_membership_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT ai_material_source_links_unique
        UNIQUE (tenant_id, application_id, source_id, material_id),
      CONSTRAINT ai_material_source_links_material_fk
        FOREIGN KEY (tenant_id, application_id, application_version_id, material_id)
        REFERENCES materials (tenant_id, application_id, application_version_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT ai_material_source_links_source_fk
        FOREIGN KEY (tenant_id, application_id, application_version_id, source_id)
        REFERENCES knowledge_sources (tenant_id, application_id, application_version_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT ai_material_source_links_creator_fk
        FOREIGN KEY (tenant_id, created_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT
    );
    CREATE INDEX ai_material_source_links_material_idx
      ON ai_material_source_links (tenant_id, application_id, material_id);
  `,
};
