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

import type { Migration } from '../migrations';

/**
 * Payroll (hr.payroll v1): versioned rule sets, periods, immutable input
 * batches, draft runs and their lines.
 *
 * - Rule sets are immutable; a change is a new revision. Approval must come
 *   from a different member than the author.
 * - Input batches pin their source (manual, Employee share or Attendance
 *   snapshot) with revision and checksum, and never change afterwards.
 * - A recalculation is a new run; older open runs become `superseded`.
 *   At most one approved run per period, and approval closes the period.
 * - Blocked lines keep NULL amounts: a missing source is never 0.
 */
export const payrollFoundationMigration: Migration = {
  id: '0021_payroll_foundation',
  sql: String.raw`
    CREATE TABLE IF NOT EXISTS payroll_rule_sets (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
      application_id uuid NOT NULL,
      application_version_id uuid NOT NULL,
      code varchar(64) NOT NULL,
      revision integer NOT NULL,
      name varchar(160) NOT NULL,
      inputs text[] NOT NULL,
      components jsonb NOT NULL,
      status varchar(20) NOT NULL DEFAULT 'draft',
      created_by_membership_id uuid NOT NULL,
      approved_by_membership_id uuid,
      approved_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT payroll_rule_sets_application_version_fk
        FOREIGN KEY (tenant_id, application_id, application_version_id)
        REFERENCES application_versions (tenant_id, application_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT payroll_rule_sets_creator_fk
        FOREIGN KEY (tenant_id, created_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT payroll_rule_sets_approver_fk
        FOREIGN KEY (tenant_id, approved_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT payroll_rule_sets_status_valid
        CHECK (status IN ('draft', 'approved')),
      CONSTRAINT payroll_rule_sets_approval_consistent CHECK (
        (status = 'draft' AND approved_by_membership_id IS NULL AND approved_at IS NULL)
        OR (status = 'approved' AND approved_by_membership_id IS NOT NULL AND approved_at IS NOT NULL)
      ),
      CONSTRAINT payroll_rule_sets_no_self_approval
        CHECK (approved_by_membership_id IS NULL OR approved_by_membership_id <> created_by_membership_id),
      CONSTRAINT payroll_rule_sets_components_array
        CHECK (jsonb_typeof(components) = 'array' AND jsonb_array_length(components) > 0),
      CONSTRAINT payroll_rule_sets_revision_positive CHECK (revision > 0),
      CONSTRAINT payroll_rule_sets_code_revision_unique
        UNIQUE (tenant_id, application_id, code, revision),
      CONSTRAINT payroll_rule_sets_tenant_app_id_unique
        UNIQUE (tenant_id, application_id, id)
    );

    CREATE TABLE IF NOT EXISTS payroll_periods (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
      application_id uuid NOT NULL,
      application_version_id uuid NOT NULL,
      code varchar(32) NOT NULL,
      name varchar(160) NOT NULL,
      start_date date NOT NULL,
      end_date date NOT NULL,
      status varchar(20) NOT NULL DEFAULT 'open',
      closed_run_id uuid,
      created_by_membership_id uuid NOT NULL,
      lock_version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT payroll_periods_application_version_fk
        FOREIGN KEY (tenant_id, application_id, application_version_id)
        REFERENCES application_versions (tenant_id, application_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT payroll_periods_creator_fk
        FOREIGN KEY (tenant_id, created_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT payroll_periods_range_valid CHECK (end_date >= start_date),
      CONSTRAINT payroll_periods_status_valid CHECK (status IN ('open', 'closed')),
      CONSTRAINT payroll_periods_closed_consistent CHECK (
        (status = 'open' AND closed_run_id IS NULL)
        OR (status = 'closed' AND closed_run_id IS NOT NULL)
      ),
      CONSTRAINT payroll_periods_code_unique
        UNIQUE (tenant_id, application_id, code),
      CONSTRAINT payroll_periods_tenant_app_id_unique
        UNIQUE (tenant_id, application_id, id)
    );

    CREATE TABLE IF NOT EXISTS payroll_input_batches (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
      application_id uuid NOT NULL,
      period_id uuid NOT NULL,
      source_type varchar(32) NOT NULL,
      source_ref varchar(200),
      source_revision varchar(64),
      checksum char(64) NOT NULL,
      line_count integer NOT NULL,
      created_by_membership_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT payroll_input_batches_period_fk
        FOREIGN KEY (tenant_id, application_id, period_id)
        REFERENCES payroll_periods (tenant_id, application_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT payroll_input_batches_creator_fk
        FOREIGN KEY (tenant_id, created_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT payroll_input_batches_source_valid
        CHECK (source_type IN ('manual', 'employee_share', 'attendance_snapshot')),
      CONSTRAINT payroll_input_batches_line_count_positive CHECK (line_count > 0),
      CONSTRAINT payroll_input_batches_tenant_app_id_unique
        UNIQUE (tenant_id, application_id, id),
      CONSTRAINT payroll_input_batches_period_id_unique
        UNIQUE (tenant_id, application_id, period_id, id)
    );

    CREATE TABLE IF NOT EXISTS payroll_input_lines (
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      batch_id uuid NOT NULL,
      employee_record_id uuid NOT NULL,
      employee_code varchar(64) NOT NULL,
      full_name varchar(160) NOT NULL,
      membership_id uuid,
      input_values jsonb NOT NULL,
      CONSTRAINT payroll_input_lines_pk
        PRIMARY KEY (tenant_id, application_id, batch_id, employee_record_id),
      CONSTRAINT payroll_input_lines_batch_fk
        FOREIGN KEY (tenant_id, application_id, batch_id)
        REFERENCES payroll_input_batches (tenant_id, application_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT payroll_input_lines_membership_fk
        FOREIGN KEY (tenant_id, membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT payroll_input_lines_values_object
        CHECK (jsonb_typeof(input_values) = 'object')
    );

    CREATE TABLE IF NOT EXISTS payroll_runs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
      application_id uuid NOT NULL,
      application_version_id uuid NOT NULL,
      period_id uuid NOT NULL,
      run_no integer NOT NULL,
      rule_set_id uuid NOT NULL,
      input_batch_id uuid NOT NULL,
      input_hash char(64) NOT NULL,
      status varchar(20) NOT NULL DEFAULT 'draft',
      line_count integer NOT NULL,
      blocked_count integer NOT NULL,
      total_gross numeric(24, 4) NOT NULL,
      total_deductions numeric(24, 4) NOT NULL,
      total_net numeric(24, 4) NOT NULL,
      created_by_membership_id uuid NOT NULL,
      submitted_by_membership_id uuid,
      submitted_at timestamptz,
      decided_by_membership_id uuid,
      decided_at timestamptz,
      decision_reason varchar(500),
      lock_version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT payroll_runs_application_version_fk
        FOREIGN KEY (tenant_id, application_id, application_version_id)
        REFERENCES application_versions (tenant_id, application_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT payroll_runs_period_fk
        FOREIGN KEY (tenant_id, application_id, period_id)
        REFERENCES payroll_periods (tenant_id, application_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT payroll_runs_rule_set_fk
        FOREIGN KEY (tenant_id, application_id, rule_set_id)
        REFERENCES payroll_rule_sets (tenant_id, application_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT payroll_runs_batch_fk
        FOREIGN KEY (tenant_id, application_id, period_id, input_batch_id)
        REFERENCES payroll_input_batches (tenant_id, application_id, period_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT payroll_runs_creator_fk
        FOREIGN KEY (tenant_id, created_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT payroll_runs_submitter_fk
        FOREIGN KEY (tenant_id, submitted_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT payroll_runs_decider_fk
        FOREIGN KEY (tenant_id, decided_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT payroll_runs_status_valid CHECK (
        status IN ('draft', 'submitted', 'approved', 'rejected', 'superseded')
      ),
      CONSTRAINT payroll_runs_no_self_decision CHECK (
        decided_by_membership_id IS NULL
        OR (
          decided_by_membership_id <> created_by_membership_id
          AND decided_by_membership_id IS DISTINCT FROM submitted_by_membership_id
        )
      ),
      CONSTRAINT payroll_runs_approved_clean
        CHECK (status <> 'approved' OR (blocked_count = 0 AND decided_by_membership_id IS NOT NULL)),
      CONSTRAINT payroll_runs_rejected_reason
        CHECK (status <> 'rejected' OR length(btrim(coalesce(decision_reason, ''))) > 0),
      CONSTRAINT payroll_runs_counts_valid
        CHECK (line_count > 0 AND blocked_count >= 0 AND blocked_count <= line_count),
      CONSTRAINT payroll_runs_run_no_unique
        UNIQUE (tenant_id, application_id, period_id, run_no),
      CONSTRAINT payroll_runs_tenant_app_id_unique
        UNIQUE (tenant_id, application_id, id)
    );

    CREATE UNIQUE INDEX IF NOT EXISTS payroll_runs_one_approved_per_period
      ON payroll_runs (tenant_id, application_id, period_id)
      WHERE status = 'approved';

    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'payroll_periods_closed_run_fk'
      ) THEN
        ALTER TABLE payroll_periods
          ADD CONSTRAINT payroll_periods_closed_run_fk
            FOREIGN KEY (tenant_id, application_id, closed_run_id)
            REFERENCES payroll_runs (tenant_id, application_id, id)
            ON DELETE RESTRICT;
      END IF;
    END $$;

    CREATE TABLE IF NOT EXISTS payroll_lines (
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      run_id uuid NOT NULL,
      employee_record_id uuid NOT NULL,
      employee_code varchar(64) NOT NULL,
      full_name varchar(160) NOT NULL,
      membership_id uuid,
      status varchar(20) NOT NULL,
      error_code varchar(64),
      components jsonb NOT NULL,
      gross numeric(24, 4),
      deductions numeric(24, 4),
      net numeric(24, 4),
      CONSTRAINT payroll_lines_pk
        PRIMARY KEY (tenant_id, application_id, run_id, employee_record_id),
      CONSTRAINT payroll_lines_run_fk
        FOREIGN KEY (tenant_id, application_id, run_id)
        REFERENCES payroll_runs (tenant_id, application_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT payroll_lines_status_valid CHECK (
        (status = 'ok' AND error_code IS NULL AND gross IS NOT NULL
          AND deductions IS NOT NULL AND net IS NOT NULL)
        OR (status = 'blocked' AND error_code IS NOT NULL AND gross IS NULL
          AND deductions IS NULL AND net IS NULL)
      )
    );

    CREATE INDEX IF NOT EXISTS payroll_lines_membership_idx
      ON payroll_lines (tenant_id, application_id, membership_id)
      WHERE membership_id IS NOT NULL;
  `,
};
