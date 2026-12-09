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
