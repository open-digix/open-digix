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
 * Action proposals for AI write (plan section 6.1). One row is one
 * user-confirmed write intent: tool, validated payload, before snapshot,
 * checksum, idempotency key and TTL. Business tables are untouched by
 * this migration.
 *
 * `batch_items` holds the extra plans of a Phase 3 batch proposal
 * (max 5, same domain + operation); single proposals leave it NULL.
 */
export const aiActionProposalsMigration: Migration = {
  id: '0207_ai_action_proposals',
  sql: String.raw`
    CREATE TABLE ai_action_proposals (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      membership_id uuid NOT NULL,
      conversation_id uuid,
      tool text NOT NULL,
      domain text NOT NULL,
      operation text NOT NULL,
      target_id uuid,
      payload jsonb NOT NULL,
      batch_items jsonb,
      before_snapshot jsonb,
      expected_version integer CHECK (expected_version IS NULL OR expected_version > 0),
      proposal_checksum text NOT NULL CHECK (proposal_checksum ~ '^[0-9a-f]{64}$'),
      idempotency_key text NOT NULL CHECK (char_length(idempotency_key) BETWEEN 1 AND 255),
      status text NOT NULL DEFAULT 'proposed'
        CHECK (status IN ('proposed', 'confirmed', 'pending_approval',
                          'executed', 'rejected', 'cancelled', 'expired',
                          'failed', 'revoked', 'restored')),
      approver_membership_id uuid,
      approved_at timestamptz,
      rejection_reason text,
      result_record_id uuid,
      result_version integer,
      error_code text,
      error_message text,
      expires_at timestamptz NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      executed_at timestamptz,
      UNIQUE (tenant_id, application_id, tool, idempotency_key),
      CONSTRAINT ai_action_proposals_tenant_fk
        FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT,
      CONSTRAINT ai_action_proposals_member_fk
        FOREIGN KEY (tenant_id, membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT
    );

    CREATE INDEX ai_action_proposals_scope_idx
      ON ai_action_proposals (tenant_id, application_id, membership_id, status, expires_at);
  `,
};
