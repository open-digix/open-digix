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
 * Reserved for the Attendance slice. The integration PR registers this after
 * its migration ID has been coordinated with Employee and Payroll owners.
 */
export const attendanceMigration: Migration = {
  id: '0020_attendance_foundation',
  sql: String.raw`
    CREATE TABLE attendance_shifts (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      application_version_id uuid NOT NULL,
      name varchar(160) NOT NULL CHECK (length(btrim(name)) > 0),
      time_zone varchar(80) NOT NULL,
      starts_at timestamptz NOT NULL,
      ends_at timestamptz NOT NULL,
      created_by_membership_id uuid NOT NULL,
      lock_version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      CHECK (ends_at > starts_at),
      CHECK (lock_version > 0),
      UNIQUE (tenant_id, application_id, id),
      FOREIGN KEY (tenant_id, application_id, application_version_id)
        REFERENCES application_versions (tenant_id, application_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, created_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT
    );

    CREATE TABLE attendance_assignments (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      application_version_id uuid NOT NULL,
      shift_id uuid NOT NULL,
      source_application_id uuid NOT NULL,
      employee_id uuid NOT NULL,
      source_version integer NOT NULL CHECK (source_version > 0),
      source_grant_id uuid NOT NULL,
      starts_at timestamptz NOT NULL,
      ends_at timestamptz NOT NULL,
      created_by_membership_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      CHECK (ends_at > starts_at),
      UNIQUE (tenant_id, application_id, id),
      FOREIGN KEY (tenant_id, application_id, application_version_id)
        REFERENCES application_versions (tenant_id, application_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, application_id, shift_id)
        REFERENCES attendance_shifts (tenant_id, application_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, source_application_id)
        REFERENCES applications (tenant_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, created_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT
    );
    CREATE INDEX attendance_assignments_employee_idx
      ON attendance_assignments (tenant_id, application_id, source_application_id, employee_id, starts_at);

    CREATE TABLE attendance_events (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      application_version_id uuid NOT NULL,
      source_application_id uuid NOT NULL,
      employee_id uuid NOT NULL,
      kind varchar(3) NOT NULL CHECK (kind IN ('in', 'out')),
      source varchar(10) NOT NULL CHECK (source IN ('web', 'device', 'manual')),
      source_key varchar(200) NOT NULL CHECK (length(btrim(source_key)) > 0),
      event_at timestamptz NOT NULL,
      received_at timestamptz NOT NULL DEFAULT now(),
      created_by_membership_id uuid NOT NULL,
      UNIQUE (tenant_id, application_id, source, source_key),
      UNIQUE (tenant_id, application_id, id),
      FOREIGN KEY (tenant_id, application_id, application_version_id)
        REFERENCES application_versions (tenant_id, application_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, source_application_id)
        REFERENCES applications (tenant_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, created_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT
    );
    CREATE INDEX attendance_events_employee_idx
      ON attendance_events (tenant_id, application_id, source_application_id, employee_id, event_at);
    CREATE FUNCTION attendance_append_only() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'attendance evidence is append-only';
      END;
      $$;
    CREATE TRIGGER attendance_events_append_only
      BEFORE UPDATE OR DELETE ON attendance_events
      FOR EACH ROW EXECUTE FUNCTION attendance_append_only();

    CREATE TABLE attendance_requests (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      application_version_id uuid NOT NULL,
      source_application_id uuid NOT NULL,
      employee_id uuid NOT NULL,
      type varchar(15) NOT NULL CHECK (type IN ('correction', 'leave', 'overtime')),
      status varchar(12) NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'submitted', 'approved', 'rejected')),
      starts_at timestamptz NOT NULL,
      ends_at timestamptz NOT NULL,
      reason varchar(1000) NOT NULL,
      created_by_membership_id uuid NOT NULL,
      approver_membership_id uuid NOT NULL,
      decided_by_membership_id uuid,
      decided_at timestamptz,
      decision_reason varchar(1000),
      lock_version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      CHECK (ends_at > starts_at),
      CHECK (length(btrim(reason)) > 0),
      CHECK (lock_version > 0),
      CHECK ((decided_by_membership_id IS NULL AND decided_at IS NULL)
        OR (decided_by_membership_id IS NOT NULL AND decided_at IS NOT NULL)),
      CHECK (status <> 'rejected' OR
        (decision_reason IS NOT NULL AND length(btrim(decision_reason)) >= 3)),
      UNIQUE (tenant_id, application_id, id),
      FOREIGN KEY (tenant_id, application_id, application_version_id)
        REFERENCES application_versions (tenant_id, application_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, source_application_id)
        REFERENCES applications (tenant_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, created_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, approver_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, decided_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT
    );

    CREATE TABLE attendance_request_history (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      request_id uuid NOT NULL,
      from_status varchar(12) NOT NULL,
      to_status varchar(12) NOT NULL,
      actor_membership_id uuid NOT NULL,
      reason varchar(1000),
      lock_version integer NOT NULL,
      changed_at timestamptz NOT NULL DEFAULT now(),
      FOREIGN KEY (tenant_id, application_id, request_id)
        REFERENCES attendance_requests (tenant_id, application_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, actor_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT
    );
    CREATE FUNCTION attendance_record_request_transition() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.status <> OLD.status THEN
          INSERT INTO attendance_request_history
            (tenant_id, application_id, request_id, from_status, to_status,
             actor_membership_id, reason, lock_version)
          VALUES
            (NEW.tenant_id, NEW.application_id, NEW.id, OLD.status, NEW.status,
             CASE WHEN NEW.status = 'submitted'
               THEN NEW.created_by_membership_id ELSE NEW.decided_by_membership_id END,
             NEW.decision_reason, NEW.lock_version);
        END IF;
        RETURN NEW;
      END;
      $$;
    CREATE TRIGGER attendance_request_transition_audit
      AFTER UPDATE OF status ON attendance_requests
      FOR EACH ROW EXECUTE FUNCTION attendance_record_request_transition();
    CREATE TRIGGER attendance_request_history_append_only
      BEFORE UPDATE OR DELETE ON attendance_request_history
      FOR EACH ROW EXECUTE FUNCTION attendance_append_only();

    CREATE TABLE attendance_periods (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      application_version_id uuid NOT NULL,
      starts_at timestamptz NOT NULL,
      ends_at timestamptz NOT NULL,
      time_zone varchar(80) NOT NULL,
      rule_version varchar(80) NOT NULL,
      created_by_membership_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      CHECK (ends_at > starts_at),
      UNIQUE (tenant_id, application_id, starts_at, ends_at),
      UNIQUE (tenant_id, application_id, id),
      FOREIGN KEY (tenant_id, application_id, application_version_id)
        REFERENCES application_versions (tenant_id, application_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, created_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT
    );

    CREATE TABLE attendance_snapshots (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      application_version_id uuid NOT NULL,
      period_id uuid NOT NULL,
      revision integer NOT NULL CHECK (revision > 0),
      schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version = 1),
      status varchar(10) NOT NULL DEFAULT 'confirmed' CHECK (status = 'confirmed'),
      snapshot jsonb NOT NULL,
      checksum char(64) NOT NULL CHECK (checksum ~ '^[a-f0-9]{64}$'),
      previous_snapshot_id uuid,
      reconciliation_reason varchar(1000),
      confirmed_by_membership_id uuid NOT NULL,
      confirmed_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (tenant_id, application_id, period_id, revision),
      UNIQUE (tenant_id, application_id, id),
      UNIQUE (tenant_id, application_id, period_id, id),
      FOREIGN KEY (tenant_id, application_id, application_version_id)
        REFERENCES application_versions (tenant_id, application_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, application_id, period_id)
        REFERENCES attendance_periods (tenant_id, application_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, application_id, period_id, previous_snapshot_id)
        REFERENCES attendance_snapshots
          (tenant_id, application_id, period_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, confirmed_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT,
      CHECK ((revision = 1 AND previous_snapshot_id IS NULL AND reconciliation_reason IS NULL)
        OR (revision > 1 AND previous_snapshot_id IS NOT NULL
          AND reconciliation_reason IS NOT NULL
          AND length(btrim(reconciliation_reason)) >= 10))
    );
    CREATE FUNCTION attendance_snapshot_immutable() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'confirmed attendance snapshots are immutable';
      END;
      $$;
    CREATE TRIGGER attendance_snapshots_immutable
      BEFORE UPDATE OR DELETE ON attendance_snapshots
      FOR EACH ROW EXECUTE FUNCTION attendance_snapshot_immutable();
  `,
};
