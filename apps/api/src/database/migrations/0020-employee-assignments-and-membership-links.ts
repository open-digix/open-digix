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
 * Stores Employee assignment and account-link history independently from the
 * current employee row. Employee ownership remains tenant + application.
 */
export const employeeAssignmentsAndMembershipLinksMigration: Migration = {
  id: '0020_employee_assignments_and_membership_links',
  sql: String.raw`
    CREATE TABLE employee_assignments (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
      application_id uuid NOT NULL,
      employee_id uuid NOT NULL,
      department_ref varchar(120),
      position_ref varchar(120),
      effective_from timestamptz NOT NULL,
      effective_to timestamptz,
      created_by_membership_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT employee_assignments_employee_fk
        FOREIGN KEY (tenant_id, application_id, employee_id)
        REFERENCES employee_records (tenant_id, application_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT employee_assignments_created_by_fk
        FOREIGN KEY (tenant_id, created_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT employee_assignments_effective_range_valid
        CHECK (effective_to IS NULL OR effective_to >= effective_from),
      CONSTRAINT employee_assignments_tenant_app_id_unique
        UNIQUE (tenant_id, application_id, id)
    );

    CREATE INDEX employee_assignments_employee_effective_idx
      ON employee_assignments (
        tenant_id,
        application_id,
        employee_id,
        effective_from DESC
      );

    CREATE TABLE employee_membership_links (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
      application_id uuid NOT NULL,
      employee_id uuid NOT NULL,
      membership_id uuid NOT NULL,
      status varchar(20) NOT NULL DEFAULT 'linked',
      failure_code varchar(120),
      linked_at timestamptz,
      revoked_at timestamptz,
      created_by_membership_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT employee_membership_links_employee_fk
        FOREIGN KEY (tenant_id, application_id, employee_id)
        REFERENCES employee_records (tenant_id, application_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT employee_membership_links_membership_fk
        FOREIGN KEY (tenant_id, membership_id)
        REFERENCES tenant_memberships (tenant_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT employee_membership_links_created_by_fk
        FOREIGN KEY (tenant_id, created_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT employee_membership_links_status_valid
        CHECK (status IN ('pending', 'linked', 'failed', 'revoked')),
      CONSTRAINT employee_membership_links_tenant_app_id_unique
        UNIQUE (tenant_id, application_id, id)
    );

    CREATE UNIQUE INDEX employee_membership_links_active_employee_unique
      ON employee_membership_links (tenant_id, application_id, employee_id)
      WHERE status IN ('pending', 'linked');

    CREATE UNIQUE INDEX employee_membership_links_active_membership_unique
      ON employee_membership_links (tenant_id, application_id, membership_id)
      WHERE status IN ('pending', 'linked');

    CREATE INDEX employee_membership_links_membership_idx
      ON employee_membership_links (tenant_id, membership_id, application_id);

    INSERT INTO employee_assignments (
      tenant_id,
      application_id,
      employee_id,
      department_ref,
      position_ref,
      effective_from,
      effective_to,
      created_by_membership_id
    )
    SELECT
      e.tenant_id,
      e.application_id,
      e.id,
      e.department_ref,
      e.position_ref,
      e.effective_from,
      e.effective_to,
      e.created_by_membership_id
    FROM employee_records e
    WHERE NOT EXISTS (
      SELECT 1
      FROM employee_assignments a
      WHERE a.tenant_id = e.tenant_id
        AND a.application_id = e.application_id
        AND a.employee_id = e.id
    );

    INSERT INTO employee_membership_links (
      tenant_id,
      application_id,
      employee_id,
      membership_id,
      status,
      linked_at,
      created_by_membership_id
    )
    SELECT
      e.tenant_id,
      e.application_id,
      e.id,
      e.account_membership_id,
      'linked',
      e.updated_at,
      e.created_by_membership_id
    FROM employee_records e
    WHERE e.account_membership_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM employee_membership_links l
        WHERE l.tenant_id = e.tenant_id
          AND l.application_id = e.application_id
          AND l.employee_id = e.id
      );
  `,
};
