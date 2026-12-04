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
