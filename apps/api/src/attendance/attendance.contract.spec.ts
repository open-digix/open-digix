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

import { UnprocessableEntityException } from '@nestjs/common';
import { attendanceChecksum } from './attendance.checksum';
import { projectConfirmedAttendance } from './attendance.contract';
import { confirmSnapshot } from './attendance.logic';

const employee = {
  tenantId: 'tenant-a',
  sourceAppId: 'employee-app',
  employeeId: 'employee-a',
};
const assignment = {
  id: 'assignment-a',
  shiftId: 'shift-a',
  employee,
  startsAt: '2026-12-06T09:00:00Z',
  endsAt: '2026-12-06T17:00:00Z',
};
const events = [
  {
    id: 'clock-in',
    employee,
    kind: 'in' as const,
    source: 'web' as const,
    sourceKey: 'event-in-key',
    eventAt: assignment.startsAt,
    receivedAt: assignment.startsAt,
  },
  {
    id: 'clock-out',
    employee,
    kind: 'out' as const,
    source: 'web' as const,
    sourceKey: 'event-out-key',
    eventAt: assignment.endsAt,
    receivedAt: assignment.endsAt,
  },
];

describe('Attendance → synthetic Payroll consumer contract', () => {
  const confirmed = confirmSnapshot(
    'period-a',
    1,
    'approved-rule-v1',
    [assignment],
    events,
    [],
  );
  const envelope = {
    tenantId: employee.tenantId,
    sourceAppId: 'attendance-app',
    sourceAppVersionId: 'version-a',
    snapshotId: 'snapshot-a',
    confirmedAt: '2026-12-07T00:00:00Z',
    confirmedByMembershipId: 'manager-a',
    snapshotHash: confirmed.checksum,
    snapshot: confirmed.snapshot,
  };

  it('does not expose a correction snapshot through the v1 payroll contract', () => {
    const snapshot = { ...confirmed.snapshot, schemaVersion: 2 as const };
    expect(() =>
      projectConfirmedAttendance({
        ...envelope,
        snapshot,
        snapshotHash: attendanceChecksum(snapshot),
      }),
    ).toThrow(UnprocessableEntityException);
  });

  it('survives a JSONB key-order round-trip and gives the consumer only approved lineage', () => {
    // JSONB does not preserve insertion order of object keys.
    const reordered = {
      ...confirmed.snapshot,
      lines: confirmed.snapshot.lines.map((line) => ({
        observedMinutes: line.observedMinutes,
        approvedRequestIds: line.approvedRequestIds,
        eventIds: line.eventIds,
        assignmentId: line.assignmentId,
        employee: {
          employeeId: line.employee.employeeId,
          sourceAppId: line.employee.sourceAppId,
          tenantId: line.employee.tenantId,
        },
      })),
    };
    expect(attendanceChecksum(reordered)).toBe(confirmed.checksum);
    const payrollConsumer = (
      input: ReturnType<typeof projectConfirmedAttendance>,
    ) => ({
      sourceSnapshot: `${input.snapshotId}:${input.revision}`,
      sourceHash: input.snapshotHash,
      employeeRef: input.lines[0].employeeRef,
      observedMinutes: input.lines[0].observedMinutes,
      eventRefs: input.lines[0].sourceEventRefs,
    });
    expect(
      payrollConsumer(
        projectConfirmedAttendance({ ...envelope, snapshot: reordered }),
      ),
    ).toEqual({
      sourceSnapshot: 'snapshot-a:1',
      sourceHash: confirmed.checksum,
      employeeRef: employee,
      observedMinutes: 480,
      eventRefs: ['clock-in', 'clock-out'],
    });
    const projection = projectConfirmedAttendance(envelope);
    expect(JSON.stringify(projection)).not.toMatch(
      /payableMinutes|salary|reason|receivedAt|kind|sourceKey/,
    );
  });

  it('rejects tampered, unconfirmed and cross-tenant snapshots', () => {
    expect(() =>
      projectConfirmedAttendance({
        ...envelope,
        snapshot: {
          ...confirmed.snapshot,
          lines: [{ ...confirmed.snapshot.lines[0], observedMinutes: 999 }],
        },
      }),
    ).toThrow(UnprocessableEntityException);
    expect(() =>
      projectConfirmedAttendance({
        ...envelope,
        snapshot: { ...confirmed.snapshot, status: 'draft' as 'confirmed' },
      }),
    ).toThrow(UnprocessableEntityException);
    const crossTenant = {
      ...confirmed.snapshot,
      lines: [
        {
          ...confirmed.snapshot.lines[0],
          employee: { ...employee, tenantId: 'tenant-b' },
        },
      ],
    };
    expect(() =>
      projectConfirmedAttendance({
        ...envelope,
        snapshot: crossTenant,
        snapshotHash: attendanceChecksum(crossTenant),
      }),
    ).toThrow(UnprocessableEntityException);
  });
});
