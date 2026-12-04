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
 * Persistence foundation for B12 cross-application sharing.
 *
 * A share always belongs to one tenant and links two different applications
 * in that tenant. Material ids are normalized in app_share_record_ids so the
 * source application is enforced by a composite foreign key instead of being
 * trusted from request data. Future resource types should add their own
 * resource-specific link table.
 */
export const appSharesMigration: Migration = {
  id: '0014_app_shares',
  sql: String.raw`
    INSERT INTO application_role_permissions (
      tenant_id,
      application_id,
      role_id,
      permission
    )
    SELECT
      application_roles.tenant_id,
      application_roles.application_id,
      application_roles.id,
      'share.manage'
    FROM application_roles
    WHERE application_roles.code = 'publisher'
    ON CONFLICT (tenant_id, application_id, role_id, permission) DO NOTHING;

    CREATE TABLE app_shares (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
      source_application_id uuid NOT NULL,
      target_application_id uuid NOT NULL,
      resource_type varchar(80) NOT NULL,
      allowed_actions text[] NOT NULL,
      write_actions text[] NOT NULL DEFAULT ARRAY[]::text[],
      record_scope jsonb NOT NULL,
      target_roles text[] NOT NULL,
      status varchar(20) NOT NULL DEFAULT 'active',
      revision integer NOT NULL DEFAULT 1,
      created_by_membership_id uuid NOT NULL,
      approved_by_membership_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      revoked_at timestamptz,
      CONSTRAINT app_shares_tenant_id_id_unique
        UNIQUE (tenant_id, id),
      CONSTRAINT app_shares_tenant_id_id_source_app_unique
        UNIQUE (tenant_id, id, source_application_id),
      CONSTRAINT app_shares_tenant_source_fk
        FOREIGN KEY (tenant_id, source_application_id)
        REFERENCES applications (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT app_shares_tenant_target_fk
        FOREIGN KEY (tenant_id, target_application_id)
        REFERENCES applications (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT app_shares_creator_fk
        FOREIGN KEY (tenant_id, created_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT app_shares_approver_fk
        FOREIGN KEY (tenant_id, approved_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT app_shares_different_apps
        CHECK (source_application_id <> target_application_id),
      CONSTRAINT app_shares_resource_type_format
        CHECK (resource_type ~ '^[a-z][a-z0-9_.-]{0,79}$'),
      CONSTRAINT app_shares_allowed_actions_valid
        CHECK (
          cardinality(allowed_actions) > 0
          AND allowed_actions <@ ARRAY['read', 'write']::text[]
        ),
      CONSTRAINT app_shares_write_actions_valid
        CHECK (
          cardinality(write_actions) <= 1
          AND (
            cardinality(write_actions) = 0
            OR 'write' = ANY(allowed_actions)
          )
        ),
      CONSTRAINT app_shares_record_scope_valid
        CHECK (
          jsonb_typeof(record_scope) = 'object'
          AND record_scope->>'type' = 'ids'
          AND jsonb_typeof(record_scope->'ids') = 'array'
          AND CASE
            WHEN jsonb_typeof(record_scope->'ids') = 'array'
              THEN jsonb_array_length(record_scope->'ids') > 0
            ELSE false
          END
        ),
      CONSTRAINT app_shares_target_roles_valid
        CHECK (
          cardinality(target_roles) > 0
          AND array_to_string(target_roles, ',') ~
            '^[a-z][a-z0-9_-]{1,63}(,[a-z][a-z0-9_-]{1,63})*$'
        ),
      CONSTRAINT app_shares_revision_positive
        CHECK (revision > 0),
      CONSTRAINT app_shares_status_valid
        CHECK (status IN ('active', 'revoked')),
      CONSTRAINT app_shares_revocation_consistent
        CHECK (
          (status = 'active' AND revoked_at IS NULL)
          OR (status = 'revoked' AND revoked_at IS NOT NULL)
        )
    );

    CREATE INDEX app_shares_source_lookup_idx
      ON app_shares (
        tenant_id,
        source_application_id,
        status,
        updated_at DESC,
        id DESC
      );

    CREATE INDEX app_shares_target_lookup_idx
      ON app_shares (
        tenant_id,
        target_application_id,
        status,
        updated_at DESC,
        id DESC
      );

    CREATE TABLE app_share_record_ids (
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
      share_id uuid NOT NULL,
      source_application_id uuid NOT NULL,
      record_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT app_share_record_ids_pk
        PRIMARY KEY (tenant_id, share_id, source_application_id, record_id),
      CONSTRAINT app_share_record_ids_share_fk
        FOREIGN KEY (tenant_id, share_id, source_application_id)
        REFERENCES app_shares (tenant_id, id, source_application_id)
        ON DELETE CASCADE,
      CONSTRAINT app_share_record_ids_record_fk
        FOREIGN KEY (tenant_id, source_application_id, record_id)
        REFERENCES materials (tenant_id, application_id, id)
        ON DELETE RESTRICT
    );

    CREATE INDEX app_share_record_ids_record_lookup_idx
      ON app_share_record_ids (
        tenant_id,
        source_application_id,
        record_id
      );
  `,
};
