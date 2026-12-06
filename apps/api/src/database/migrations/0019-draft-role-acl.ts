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
 * Draft roles used to reach application_roles only on publish, so a role added
 * in a draft was missing from the member role assignment screen until the app
 * was published. Backfill the role rows for existing drafts; permissions are
 * still synchronized only when the draft is published.
 */
export const draftRoleAclBackfillMigration: Migration = {
  id: '0019_draft_role_acl_backfill',
  sql: String.raw`
    INSERT INTO application_roles (
      tenant_id,
      application_id,
      code,
      name,
      is_system
    )
    SELECT
      v.tenant_id,
      v.application_id,
      role->>'id',
      COALESCE(NULLIF(role->>'name', ''), role->>'id'),
      false
    FROM application_versions v
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE
        WHEN jsonb_typeof(v.definition->'roles') = 'array'
          THEN v.definition->'roles'
        ELSE '[]'::jsonb
      END
    ) AS role
    WHERE v.status = 'draft'
      AND role ? 'id'
      AND role ? 'permissions'
      AND role->>'id' ~ '^[a-z][a-z0-9_-]{1,63}$'
      AND char_length(COALESCE(NULLIF(role->>'name', ''), role->>'id')) <= 120
    ON CONFLICT (tenant_id, application_id, code) DO NOTHING;
  `,
};
