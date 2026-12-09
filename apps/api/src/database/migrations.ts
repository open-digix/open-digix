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

import { initialSchemaMigration } from './migrations/0001-initial-schema';
import { builderDraftsMigration } from './migrations/0002-builder-drafts';
import { appAclMigration } from './migrations/0003-app-acl';
import { appAclBackfillMigration } from './migrations/0004-app-acl-backfill';
import { sharedFoundationMigration } from './migrations/0005-shared-foundation';
import { erpMaterialsMigration } from './migrations/0006-erp-materials';
import { erpPurchaseRequestsMigration } from './migrations/0007-erp-purchase-requests';
import { erpInventoryReceiptsMigration } from './migrations/0008-erp-inventory-receipts';
import { erpPurchaseRequestConstraintsMigration } from './migrations/0009-erp-purchase-request-constraints';
import { crmFoundationMigration } from './migrations/0010-crm-foundation';
import { builderV25FoundationMigration } from './migrations/0011-builder-drafts-v25';
import { erpPurchaseRequestWorkflowMigration } from './migrations/0012-erp-purchase-request-workflow';
import { builderPublishPermissionMigration } from './migrations/0013-builder-publish-permission';
import { appSharesMigration } from './migrations/0014-app-shares';
import { applicationDataScopeMigration } from './migrations/0015-application-data-scope';
import { storedFileApplicationScopeMigration } from './migrations/0016-stored-file-application-scope';
import { employeeRecordsMigration } from './migrations/0017-employee-records';
import { employeeRecordsDetachVersionMigration } from './migrations/0018-employee-records-detach-version';
import { draftRoleAclBackfillMigration } from './migrations/0019-draft-role-acl';
import { attendanceRuntimeEnabled } from '../attendance/attendance.integration-gate';
import { attendanceMigration } from '../attendance/attendance.migration';
import { attendanceSchedulingMigration } from '../attendance/attendance-scheduling.migration';
import { attendanceDailyMigration } from '../attendance/attendance-daily.migration';
import { attendanceCalendarMigration } from '../attendance/attendance-calendar.migration';
import { attendanceGraceMigration } from '../attendance/attendance-grace.migration';
import { attendanceCorrectionMigration } from '../attendance/attendance-correction.migration';
import { attendanceSelfReadMigration } from '../attendance/attendance-self-read.migration';
import { attendanceExclusionMigration } from '../attendance/attendance-exclusion.migration';
import { attendanceEmployeeShareMigration } from '../app-shares/hr-employee-read.migration';
import { hrEmployeePayrollFieldsMigration } from '../app-shares/hr-employee-payroll-fields.migration';
import { employeeAssignmentsAndMembershipLinksMigration } from './migrations/0020-employee-assignments-and-membership-links';
import { payrollFoundationMigration } from './migrations/0021-payroll-foundation';
import { payrollRuleSetRejectMigration } from './migrations/0022-payroll-rule-set-reject';
import { employeeImportsMigration } from './migrations/0022-employee-imports';
import { employeeSoftDeleteMigration } from './migrations/0023-employee-soft-delete';

export interface Migration {
  id: string;
  sql: string;
}

// Migrations are append-only. Once applied, an id and its SQL must not change.
export const migrations: readonly Migration[] = [
  initialSchemaMigration,
  builderDraftsMigration,
  appAclMigration,
  appAclBackfillMigration,
  sharedFoundationMigration,
  erpMaterialsMigration,
  erpPurchaseRequestsMigration,
  erpInventoryReceiptsMigration,
  erpPurchaseRequestConstraintsMigration,
  crmFoundationMigration,
  builderV25FoundationMigration,
  erpPurchaseRequestWorkflowMigration,
  builderPublishPermissionMigration,
  appSharesMigration,
  applicationDataScopeMigration,
  storedFileApplicationScopeMigration,
  employeeRecordsMigration,
  employeeRecordsDetachVersionMigration,
  draftRoleAclBackfillMigration,
  ...(attendanceRuntimeEnabled()
    ? [attendanceMigration, attendanceEmployeeShareMigration]
    : []),
  employeeAssignmentsAndMembershipLinksMigration,
  payrollFoundationMigration,
  payrollRuleSetRejectMigration,
  employeeImportsMigration,
  employeeSoftDeleteMigration,
  ...(attendanceRuntimeEnabled() ? [attendanceSchedulingMigration] : []),
  ...(attendanceRuntimeEnabled() ? [attendanceDailyMigration] : []),
  ...(attendanceRuntimeEnabled() ? [attendanceCalendarMigration] : []),
  ...(attendanceRuntimeEnabled() ? [attendanceGraceMigration] : []),
  ...(attendanceRuntimeEnabled() ? [attendanceCorrectionMigration] : []),
  ...(attendanceRuntimeEnabled() ? [attendanceSelfReadMigration] : []),
  ...(attendanceRuntimeEnabled() ? [attendanceExclusionMigration] : []),
  ...(attendanceRuntimeEnabled() ? [hrEmployeePayrollFieldsMigration] : []),
];
