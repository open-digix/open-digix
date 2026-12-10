/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { Migration } from '../migrations';

/**
 * Give existing application publishers the permission required by B10.
 * Keep this append-only so previously applied migrations and checksums stay
 * unchanged.
 */
export const builderPublishPermissionMigration: Migration = {
  id: '0013_builder_publish_permission',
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
      'app.publish'
    FROM application_roles
    WHERE application_roles.code = 'publisher'
    ON CONFLICT (tenant_id, application_id, role_id, permission) DO NOTHING;
  `,
};
