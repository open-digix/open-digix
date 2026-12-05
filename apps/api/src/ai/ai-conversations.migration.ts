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
