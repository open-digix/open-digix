/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { Migration } from '../database/migrations';

/** Add the minimal identity fields needed by Payroll without rewriting prior grants. */
export const hrEmployeePayrollFieldsMigration: Migration = {
  id: '0030_hr_employee_payroll_fields',
  sql: String.raw`
    ALTER TABLE hr_employee_read_grants
      DROP CONSTRAINT hr_employee_read_grants_fields_check;
    ALTER TABLE hr_employee_read_grants
      ADD CONSTRAINT hr_employee_read_grants_fields_check CHECK (
        cardinality(fields) > 0 AND
        fields <@ ARRAY[
          'accountMembershipId', 'approverMembershipId',
          'employmentStatus', 'effectiveFrom', 'effectiveTo',
          'lockVersion', 'departmentRef', 'positionRef',
          'employeeCode', 'fullName'
        ]::text[]
      );
  `,
};
