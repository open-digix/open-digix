/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { mapEmployeeSourceRecord } from './employee-contract.mapper';

describe('Employee data contract mapper', () => {
  it('maps only the minimal cross-app fields and keeps provenance', () => {
    const contract = mapEmployeeSourceRecord(
      {
        sourceAppId: 'employee-app',
        sourceRecordId: 'employee-record-1',
        sourceVersion: 3,
        sourceRevision: 7,
        schemaVersion: '2.5',
        recordedAt: '2026-12-06T08:00:00.000Z',
        data: {
          employee_code: 'E-001',
          account_ref: {
            user_id: 'user-1',
            membership_id: 'membership-1',
          },
          approver_ref: {
            employee_record_id: 'employee-record-manager',
            membership_id: 'membership-manager',
          },
          employment_status: 'active',
          effective_from: '2026-01-01T00:00:00.000Z',
          effective_to: null,
          department_ref: 'department-1',
          position_ref: 'position-1',
          salary: 50000000,
          passport_number: 'must-not-cross-app',
        },
      },
      {
        effectiveAt: '2026-12-06T08:00:00.000Z',
        approvalState: 'approved',
        grantId: 'grant-1',
        requestId: 'request-1',
      },
    );

    expect(contract).toEqual({
      contractSchemaVersion: '1.0',
      employeeRef: {
        sourceAppId: 'employee-app',
        sourceRecordId: 'employee-record-1',
      },
      employeeCode: 'E-001',
      accountRef: {
        userId: 'user-1',
        membershipId: 'membership-1',
      },
      approverRef: {
        employeeRecordId: 'employee-record-manager',
        membershipId: 'membership-manager',
      },
      employmentStatus: 'active',
      effectiveFrom: '2026-01-01T00:00:00.000Z',
      effectiveTo: null,
      departmentRef: 'department-1',
      positionRef: 'position-1',
      provenance: {
        sourceAppId: 'employee-app',
        sourceRecordId: 'employee-record-1',
        sourceVersion: 3,
        sourceRevision: 7,
        schemaVersion: '2.5',
        effectiveAt: '2026-12-06T08:00:00.000Z',
        recordedAt: '2026-12-06T08:00:00.000Z',
        approvalState: 'approved',
        grantId: 'grant-1',
        requestId: 'request-1',
      },
    });
    expect(JSON.stringify(contract)).not.toContain('salary');
    expect(JSON.stringify(contract)).not.toContain('passport');
  });

  it('rejects incomplete source records', () => {
    expect(() =>
      mapEmployeeSourceRecord(
        {
          sourceAppId: 'employee-app',
          sourceRecordId: 'employee-record-1',
          sourceVersion: 3,
          sourceRevision: 1,
          schemaVersion: '2.5',
          recordedAt: '2026-12-06T08:00:00.000Z',
          data: { employee_code: 'E-001' },
        },
        {
          effectiveAt: '2026-12-06T08:00:00.000Z',
          approvalState: 'approved',
          grantId: null,
          requestId: 'request-1',
        },
      ),
    ).toThrow('employment_status');
  });
});
