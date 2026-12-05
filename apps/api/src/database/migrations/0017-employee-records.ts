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
 * Employee MVP records. The source application version is retained for
 * provenance, while reads are scoped by tenant + application so publishing a
 * new version does not hide existing employee records.
 */
export const employeeRecordsMigration: Migration = {
  id: '0017_employee_records',
  sql: String.raw`
    CREATE TABLE employee_records (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
      application_id uuid NOT NULL,
      application_version_id uuid NOT NULL,
      employee_code varchar(64) NOT NULL,
      full_name varchar(160) NOT NULL,
      work_email varchar(320),
      work_phone varchar(32),
      department_ref varchar(120),
      position_ref varchar(120),
      account_membership_id uuid,
      approver_membership_id uuid,
      employment_status varchar(20) NOT NULL DEFAULT 'active',
      effective_from timestamptz NOT NULL,
      effective_to timestamptz,
      created_by_membership_id uuid NOT NULL,
      lock_version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT employee_records_application_fk
        FOREIGN KEY (tenant_id, application_id)
        REFERENCES applications (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT employee_records_application_version_fk
        FOREIGN KEY (tenant_id, application_id, application_version_id)
        REFERENCES application_versions (tenant_id, application_id, id)
        ON DELETE RESTRICT,
      CONSTRAINT employee_records_account_membership_fk
        FOREIGN KEY (tenant_id, account_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT employee_records_approver_membership_fk
        FOREIGN KEY (tenant_id, approver_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT employee_records_created_by_fk
        FOREIGN KEY (tenant_id, created_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT employee_records_employee_code_not_blank
        CHECK (length(btrim(employee_code)) > 0),
      CONSTRAINT employee_records_full_name_not_blank
        CHECK (length(btrim(full_name)) > 0),
      CONSTRAINT employee_records_work_email_length
        CHECK (work_email IS NULL OR length(btrim(work_email)) BETWEEN 3 AND 320),
      CONSTRAINT employee_records_work_phone_length
        CHECK (work_phone IS NULL OR length(btrim(work_phone)) BETWEEN 3 AND 32),
      CONSTRAINT employee_records_status_valid
        CHECK (employment_status IN ('active', 'on_leave', 'suspended', 'terminated')),
      CONSTRAINT employee_records_effective_range_valid
        CHECK (effective_to IS NULL OR effective_to >= effective_from),
      CONSTRAINT employee_records_lock_version_positive
        CHECK (lock_version > 0),
      CONSTRAINT employee_records_tenant_app_code_unique
        UNIQUE (tenant_id, application_id, employee_code),
      CONSTRAINT employee_records_tenant_app_id_unique
        UNIQUE (tenant_id, application_id, id)
    );

    CREATE INDEX employee_records_app_status_idx
      ON employee_records (tenant_id, application_id, employment_status, created_at DESC);

    CREATE INDEX employee_records_app_effective_idx
      ON employee_records (tenant_id, application_id, effective_from, effective_to);

    CREATE INDEX employee_records_account_membership_idx
      ON employee_records (tenant_id, account_membership_id)
      WHERE account_membership_id IS NOT NULL;
  `,
};
