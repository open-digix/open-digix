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

export const payrollRuleSetRejectMigration: Migration = {
  id: '0022_payroll_rule_set_reject',
  sql: `
    ALTER TABLE payroll_rule_sets
      ADD COLUMN IF NOT EXISTS rejected_by_membership_id uuid,
      ADD COLUMN IF NOT EXISTS rejected_at timestamptz,
      ADD COLUMN IF NOT EXISTS rejection_reason text;

    ALTER TABLE payroll_rule_sets
      DROP CONSTRAINT IF EXISTS payroll_rule_sets_rejector_fk,
      ADD CONSTRAINT payroll_rule_sets_rejector_fk
        FOREIGN KEY (tenant_id, rejected_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT;

    ALTER TABLE payroll_rule_sets
      DROP CONSTRAINT IF EXISTS payroll_rule_sets_status_valid,
      ADD CONSTRAINT payroll_rule_sets_status_valid
        CHECK (status IN ('draft', 'approved', 'rejected'));

    ALTER TABLE payroll_rule_sets
      DROP CONSTRAINT IF EXISTS payroll_rule_sets_approval_consistent,
      ADD CONSTRAINT payroll_rule_sets_approval_consistent CHECK (
        (status = 'draft'
          AND approved_by_membership_id IS NULL AND approved_at IS NULL
          AND rejected_by_membership_id IS NULL AND rejected_at IS NULL)
        OR (status = 'approved'
          AND approved_by_membership_id IS NOT NULL AND approved_at IS NOT NULL
          AND rejected_by_membership_id IS NULL AND rejected_at IS NULL)
        OR (status = 'rejected'
          AND approved_by_membership_id IS NULL AND approved_at IS NULL
          AND rejected_by_membership_id IS NOT NULL AND rejected_at IS NOT NULL)
      );

    ALTER TABLE payroll_rule_sets
      DROP CONSTRAINT IF EXISTS payroll_rule_sets_no_self_rejection,
      ADD CONSTRAINT payroll_rule_sets_no_self_rejection
        CHECK (rejected_by_membership_id IS NULL OR rejected_by_membership_id <> created_by_membership_id);
  `,
};
