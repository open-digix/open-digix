/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
