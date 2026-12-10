/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { Migration } from '../database/migrations';

/** Persistent, tenant/app/member-scoped assistant conversations. */
export const aiConversationsMigration: Migration = {
  id: '0203_ai_conversations',
  sql: String.raw`
    CREATE TABLE ai_conversations (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      membership_id uuid NOT NULL,
      title varchar(200) NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT ai_conversations_tenant_id_id_unique
        UNIQUE (tenant_id, id),
      CONSTRAINT ai_conversations_scope_unique
        UNIQUE (tenant_id, application_id, id),
      CONSTRAINT ai_conversations_app_fk
        FOREIGN KEY (tenant_id, application_id)
        REFERENCES applications (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT ai_conversations_membership_fk
        FOREIGN KEY (tenant_id, membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT
    );

    CREATE TABLE ai_conversation_messages (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      conversation_id uuid NOT NULL,
      membership_id uuid NOT NULL,
      role varchar(20) NOT NULL,
      status varchar(40),
      content text NOT NULL,
      response jsonb,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT ai_conversation_messages_role_valid
        CHECK (role IN ('user', 'assistant')),
      CONSTRAINT ai_conversation_messages_status_valid
        CHECK (status IS NULL OR status IN ('answered', 'no_evidence', 'unavailable', 'error')),
      CONSTRAINT ai_conversation_messages_conversation_fk
        FOREIGN KEY (tenant_id, application_id, conversation_id)
        REFERENCES ai_conversations (tenant_id, application_id, id)
        ON DELETE CASCADE,
      CONSTRAINT ai_conversation_messages_membership_fk
        FOREIGN KEY (tenant_id, membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT
    );

    CREATE INDEX ai_conversations_member_idx
      ON ai_conversations (tenant_id, application_id, membership_id, updated_at DESC);
    CREATE INDEX ai_conversation_messages_order_idx
      ON ai_conversation_messages (tenant_id, application_id, conversation_id, created_at, id);
  `,
};
