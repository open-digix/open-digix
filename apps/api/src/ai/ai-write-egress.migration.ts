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

/**
 * AI write egress flags on the tenant policy (Phase 1). All default to
 * off / empty: fail-closed — a tenant must explicitly enable AI write
 * and list the allowed domains and operations.
 */
export const aiWriteEgressMigration: Migration = {
  id: '0206_ai_write_egress',
  sql: String.raw`
    ALTER TABLE ai_tenant_policies
      ADD COLUMN allow_ai_write boolean NOT NULL DEFAULT false,
      ADD COLUMN allow_ai_write_domains text[] NOT NULL DEFAULT '{}',
      ADD COLUMN allow_ai_write_operations text[] NOT NULL DEFAULT '{}';
  `,
};
