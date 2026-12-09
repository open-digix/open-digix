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

export const attendanceCorrectionMigration: Migration = {
  id: '0029_attendance_correction_ledger',
  sql: String.raw`
    CREATE TABLE attendance_adjustments (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      application_version_id uuid NOT NULL,
      request_id uuid NOT NULL,
      request_version integer NOT NULL CHECK (request_version > 0),
      assignment_id uuid NOT NULL,
      source_application_id uuid NOT NULL,
      employee_id uuid NOT NULL,
      kind varchar(3) NOT NULL CHECK (kind IN ('in', 'out')),
      event_at timestamptz NOT NULL,
      evidence varchar(1000) NOT NULL CHECK (length(btrim(evidence)) >= 10),
      reason varchar(1000) NOT NULL CHECK (length(btrim(reason)) >= 10),
      approved_by_membership_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (tenant_id, application_id, request_id, kind),
      UNIQUE (tenant_id, application_id, id),
      FOREIGN KEY (tenant_id, application_id, application_version_id)
        REFERENCES application_versions (tenant_id, application_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, application_id, request_id)
        REFERENCES attendance_requests (tenant_id, application_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, application_id, assignment_id)
        REFERENCES attendance_assignments (tenant_id, application_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, approved_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT
    );
    CREATE INDEX attendance_adjustments_period_idx
      ON attendance_adjustments (tenant_id, application_id, event_at, id);
    CREATE TRIGGER attendance_adjustments_append_only
      BEFORE UPDATE OR DELETE ON attendance_adjustments
      FOR EACH ROW EXECUTE FUNCTION attendance_append_only();

    ALTER TABLE attendance_snapshots
      DROP CONSTRAINT attendance_snapshots_schema_version_check;
    ALTER TABLE attendance_snapshots
      ADD CONSTRAINT attendance_snapshots_schema_version_check
      CHECK (schema_version IN (1, 2));
  `,
};
