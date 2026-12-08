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
 * Standalone HR share foundation. Deliberately not registered in the runtime
 * migration list. Coordinate its provisional ID with the C2 owner first.
 */
export const attendanceEmployeeShareMigration: Migration = {
  id: '0021_attendance_employee_read_grants',
  sql: String.raw`
    CREATE TABLE hr_employee_read_grants (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      source_application_id uuid NOT NULL,
      target_application_id uuid NOT NULL,
      resource_type varchar(16) NOT NULL DEFAULT 'employees'
        CHECK (resource_type = 'employees'),
      status varchar(8) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'revoked')),
      allowed_actions text[] NOT NULL DEFAULT ARRAY['read']::text[]
        CHECK (allowed_actions = ARRAY['read']::text[]),
      record_ids uuid[] NOT NULL CHECK (cardinality(record_ids) > 0),
      fields text[] NOT NULL CHECK (
        cardinality(fields) > 0 AND
        fields <@ ARRAY[
          'accountMembershipId', 'approverMembershipId',
          'employmentStatus', 'effectiveFrom', 'effectiveTo',
          'lockVersion', 'departmentRef', 'positionRef'
        ]::text[]
      ),
      target_roles text[] NOT NULL CHECK (cardinality(target_roles) > 0),
      effective_from timestamptz NOT NULL DEFAULT now(),
      expires_at timestamptz NOT NULL,
      revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
      created_by_membership_id uuid NOT NULL,
      revoked_by_membership_id uuid,
      revoked_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      CHECK (source_application_id <> target_application_id),
      CHECK (expires_at > effective_from),
      CHECK ((status = 'active' AND revoked_at IS NULL
        AND revoked_by_membership_id IS NULL)
        OR (status = 'revoked' AND revoked_at IS NOT NULL
          AND revoked_by_membership_id IS NOT NULL)),
      FOREIGN KEY (tenant_id, source_application_id)
        REFERENCES applications (tenant_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, target_application_id)
        REFERENCES applications (tenant_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, created_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, revoked_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT
    );
    CREATE INDEX hr_employee_read_grants_lookup_idx
      ON hr_employee_read_grants
        (tenant_id, source_application_id, target_application_id, status);

    CREATE TABLE hr_employee_read_grant_history (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      grant_id uuid NOT NULL REFERENCES hr_employee_read_grants(id)
        ON DELETE RESTRICT,
      action varchar(8) NOT NULL CHECK (action IN ('granted', 'revoked')),
      actor_membership_id uuid NOT NULL,
      revision integer NOT NULL CHECK (revision > 0),
      changed_at timestamptz NOT NULL DEFAULT now(),
      FOREIGN KEY (tenant_id, actor_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT,
      UNIQUE (grant_id, revision)
    );
    CREATE FUNCTION hr_employee_read_grant_audit() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        IF TG_OP = 'INSERT' THEN
          INSERT INTO hr_employee_read_grant_history
            (tenant_id, grant_id, action, actor_membership_id, revision)
          VALUES
            (NEW.tenant_id, NEW.id, 'granted',
             NEW.created_by_membership_id, NEW.revision);
        ELSIF OLD.status = 'active' AND NEW.status = 'revoked'
          AND NEW.revision = OLD.revision + 1
          AND to_jsonb(NEW) - ARRAY[
            'status', 'revision', 'revoked_by_membership_id', 'revoked_at'
          ] = to_jsonb(OLD) - ARRAY[
            'status', 'revision', 'revoked_by_membership_id', 'revoked_at'
          ] THEN
          INSERT INTO hr_employee_read_grant_history
            (tenant_id, grant_id, action, actor_membership_id, revision)
          VALUES
            (NEW.tenant_id, NEW.id, 'revoked',
             NEW.revoked_by_membership_id, NEW.revision);
        ELSE
          RAISE EXCEPTION 'only grant revocation is permitted';
        END IF;
        RETURN NEW;
      END;
      $$;
    CREATE TRIGGER hr_employee_read_grant_insert_audit
      AFTER INSERT ON hr_employee_read_grants
      FOR EACH ROW EXECUTE FUNCTION hr_employee_read_grant_audit();
    CREATE TRIGGER hr_employee_read_grant_update_audit
      BEFORE UPDATE ON hr_employee_read_grants
      FOR EACH ROW EXECUTE FUNCTION hr_employee_read_grant_audit();
    CREATE FUNCTION hr_employee_read_history_immutable() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'grant history is append-only';
      END;
      $$;
    CREATE TRIGGER hr_employee_read_grant_history_immutable
      BEFORE UPDATE OR DELETE ON hr_employee_read_grant_history
      FOR EACH ROW EXECUTE FUNCTION hr_employee_read_history_immutable();
  `,
};
