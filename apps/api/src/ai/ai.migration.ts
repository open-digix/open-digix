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

/** Optional AI migration, applied by ai:migrate AFTER core migrations.
 * Kept out of the default migration list: AI-off installations need not install
 * pgvector. 02xx is the proposed An-owned range; review before shared rollout.
 */
export const aiIndexMigration: Migration = {
  id: '0200_ai_index',
  sql: String.raw`
    CREATE EXTENSION IF NOT EXISTS vector;

    CREATE TABLE knowledge_sources (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      application_version_id uuid NOT NULL,
      selected_by_membership_id uuid NOT NULL,
      kind text NOT NULL CHECK (kind IN ('published_config', 'file')),
      stored_file_id uuid,
      version integer NOT NULL CHECK (version > 0),
      content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
      status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'active', 'revoked')),
      auth_revision integer NOT NULL DEFAULT 1 CHECK (auth_revision > 0),
      current_generation_id uuid,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (tenant_id, application_id, id),
      FOREIGN KEY (tenant_id, application_id, application_version_id)
        REFERENCES application_versions (tenant_id, application_id, id),
      FOREIGN KEY (tenant_id, selected_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id),
      FOREIGN KEY (tenant_id, stored_file_id)
        REFERENCES stored_files (tenant_id, id),
      CHECK ((kind = 'file') = (stored_file_id IS NOT NULL))
    );

    -- Explicit source readers. App membership alone never grants source access.
    -- Cross-app grants belong to B13c, not this owner-app ACL table.
    CREATE TABLE knowledge_source_roles (
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      source_id uuid NOT NULL,
      role_id uuid NOT NULL,
      PRIMARY KEY (tenant_id, application_id, source_id, role_id),
      FOREIGN KEY (tenant_id, application_id, source_id)
        REFERENCES knowledge_sources (tenant_id, application_id, id),
      FOREIGN KEY (tenant_id, application_id, role_id)
        REFERENCES application_roles (tenant_id, application_id, id)
    );

    CREATE TABLE index_jobs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      source_id uuid NOT NULL,
      auth_revision integer NOT NULL,
      content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
      kind text NOT NULL CHECK (kind IN ('index', 'delete')),
      model_id text NOT NULL,
      dimensions integer NOT NULL CHECK (dimensions BETWEEN 1 AND 4096),
      pipeline_revision text NOT NULL,
      generation integer NOT NULL DEFAULT 1 CHECK (generation > 0),
      status text NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
      attempts integer NOT NULL DEFAULT 0,
      available_at timestamptz NOT NULL DEFAULT now(),
      lease_until timestamptz,
      lease_token uuid,
      error_code text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (tenant_id, application_id, source_id, id),
      FOREIGN KEY (tenant_id, application_id, source_id)
        REFERENCES knowledge_sources (tenant_id, application_id, id),
      UNIQUE (tenant_id, application_id, source_id, auth_revision,
        content_hash, kind, model_id, pipeline_revision, generation)
    );
    CREATE INDEX index_jobs_queue_idx ON index_jobs (available_at, created_at)
      WHERE status IN ('queued', 'running');

    CREATE TABLE knowledge_chunks (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      source_id uuid NOT NULL,
      generation_id uuid NOT NULL,
      ordinal integer NOT NULL CHECK (ordinal >= 0),
      content text NOT NULL,
      content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
      search_document tsvector GENERATED ALWAYS AS
        (to_tsvector('simple'::regconfig, content)) STORED,
      embedding vector NOT NULL,
      dimensions integer NOT NULL CHECK (dimensions BETWEEN 1 AND 4096),
      CHECK (vector_dims(embedding) = dimensions),
      FOREIGN KEY (tenant_id, application_id, source_id, generation_id)
        REFERENCES index_jobs (tenant_id, application_id, source_id, id),
      UNIQUE (tenant_id, application_id, source_id, generation_id, ordinal)
    );
    CREATE INDEX knowledge_chunks_scope_idx
      ON knowledge_chunks (tenant_id, application_id, source_id, generation_id);
    CREATE INDEX knowledge_chunks_fts_idx
      ON knowledge_chunks USING gin (search_document);

    ALTER TABLE knowledge_sources ADD CONSTRAINT knowledge_sources_generation_fk
      FOREIGN KEY (tenant_id, application_id, id, current_generation_id)
      REFERENCES index_jobs (tenant_id, application_id, source_id, id);

    -- Defense against stale jobs and unversioned source mutations. Lifecycle
    -- operations must increment auth_revision, including an explicit rebuild
    -- of a failed job. B13c writes audit/outbox in that same transaction.
    CREATE FUNCTION enforce_knowledge_source_revision() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
          OR NEW.application_id IS DISTINCT FROM OLD.application_id
          OR NEW.application_version_id IS DISTINCT FROM OLD.application_version_id
          OR NEW.kind IS DISTINCT FROM OLD.kind
          OR NEW.stored_file_id IS DISTINCT FROM OLD.stored_file_id
          OR NEW.version IS DISTINCT FROM OLD.version
          OR NEW.content_hash IS DISTINCT FROM OLD.content_hash
          OR NEW.selected_by_membership_id IS DISTINCT FROM OLD.selected_by_membership_id
        THEN
          RAISE EXCEPTION 'Source content is immutable; register a new source version';
        END IF;
        IF NEW.auth_revision < OLD.auth_revision
          OR (NEW.status IS DISTINCT FROM OLD.status
            AND NEW.auth_revision <= OLD.auth_revision)
          OR (OLD.status = 'revoked' AND NEW.status <> 'revoked')
        THEN
          RAISE EXCEPTION 'Invalid knowledge source lifecycle revision';
        END IF;
        RETURN NEW;
      END
    $$;
    CREATE TRIGGER knowledge_source_revision
      BEFORE UPDATE ON knowledge_sources
      FOR EACH ROW EXECUTE FUNCTION enforce_knowledge_source_revision();
  `,
};
