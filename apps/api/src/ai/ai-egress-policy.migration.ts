/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { Migration } from '../database/migrations';

/** Explicit tenant-level allowlist for data sent to the approved AI provider. */
export const aiEgressPolicyMigration: Migration = {
  id: '0204_ai_egress_policies',
  sql: String.raw`
    CREATE TABLE ai_tenant_policies (
      tenant_id uuid PRIMARY KEY,
      enabled boolean NOT NULL DEFAULT false,
      provider varchar(32) NOT NULL DEFAULT 'cloudflare',
      allow_runtime_data boolean NOT NULL DEFAULT false,
      allow_files boolean NOT NULL DEFAULT false,
      allow_published_config boolean NOT NULL DEFAULT false,
      updated_by_membership_id uuid,
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT ai_tenant_policies_tenant_fk
        FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT,
      CONSTRAINT ai_tenant_policies_provider_valid
        CHECK (provider IN ('cloudflare', 'gemini')),
      CONSTRAINT ai_tenant_policies_updated_by_fk
        FOREIGN KEY (tenant_id, updated_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT
    );
  `,
};
