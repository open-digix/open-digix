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
import {
  assertNoOverlappingAssignment,
  assertTimeZone,
  confirmSnapshot,
  instant,
  reconcile,
} from './attendance.logic';
import type {
  Assignment,
  AttendanceEvent,
  AttendanceRequest,
  EmployeeRef,
} from './attendance.types';

const employee: EmployeeRef = {
  tenantId: 'tenant-a',
  sourceAppId: 'employee-app',
  employeeId: 'person-a',
};
const assignment: Assignment = {
  id: 'shift-1',
  shiftId: 'night',
  employee,
  startsAt: '2026-12-05T22:00:00+07:00',
  endsAt: '2026-12-06T06:00:00+07:00',
};
const events: AttendanceEvent[] = [
  {
    id: 'in-1',
    employee,
    kind: 'in',
    eventAt: '2026-12-05T22:00:00+07:00',
    receivedAt: '2026-12-05T15:00:01Z',
    source: 'web',
    sourceKey: 'in-1-key',
  },
  {
    id: 'out-1',
    employee,
    kind: 'out',
    eventAt: '2026-12-06T06:00:00+07:00',
    receivedAt: '2026-12-05T23:00:01Z',
    source: 'web',
    sourceKey: 'out-1-key',
  },
];
const request: AttendanceRequest = {
  id: 'request-1',
  employee,
  createdByMembershipId: 'user-a',
  approverMembershipId: 'manager',
  type: 'correction',
  status: 'approved',
  startsAt: assignment.startsAt,
  endsAt: assignment.endsAt,
  approvedByMembershipId: 'manager',
  lockVersion: 3,
};

describe('attendance contract', () => {
  it('requires explicit offsets and an IANA time zone', () => {
    expect(() => instant('2026-12-05T22:00:00')).toThrow(
      UnprocessableEntityException,
    );
    expect(() => assertTimeZone('Asia/Ho_Chi_Minh')).not.toThrow();
    expect(() => assertTimeZone('bad-zone')).toThrow(
      UnprocessableEntityException,
    );
  });

  it('rejects overlapping assignments for the same employee, not another', () => {
    expect(() =>
      assertNoOverlappingAssignment({ ...assignment, id: 'shift-2' }, [
        assignment,
      ]),
    ).toThrow(UnprocessableEntityException);
    expect(() =>
      assertNoOverlappingAssignment(
        {
          ...assignment,
          id: 'shift-2',
          employee: { ...employee, employeeId: 'person-b' },
        },
        [assignment],
      ),
    ).not.toThrow();
  });

  it('does not infer absence or pay when source events are missing', () => {
    const result = reconcile([assignment], events.slice(0, 1), []);
    expect(result.exceptions.map((issue) => issue.code)).toContain(
      'MISSING_OUT',
    );
    expect(() =>
      confirmSnapshot('period', 1, 'v1', [assignment], events.slice(0, 1), []),
    ).toThrow(UnprocessableEntityException);
  });

  it('only includes approved requests, blocks pending ones', () => {
    expect(
      reconcile([assignment], events, [{ ...request, status: 'submitted' }])
        .exceptions,
    ).toContainEqual(expect.objectContaining({ code: 'PENDING_REQUEST' }));
    const { snapshot, checksum } = confirmSnapshot(
      'period',
      1,
      'v1',
      [assignment],
      [...events].reverse(),
      [{ ...request, type: 'leave' }],
    );
    expect(snapshot.lines[0]).toMatchObject({
      observedMinutes: 480,
      eventIds: ['in-1', 'out-1'],
      approvedRequestIds: ['request-1'],
    });
    expect(checksum).toMatch(/^[a-f0-9]{64}$/);
  });

  it('never silently treats an approved correction as a clock event', () => {
    expect(
      reconcile([assignment], events, [request]).exceptions,
    ).toContainEqual(
      expect.objectContaining({ code: 'UNRESOLVED_CORRECTION' }),
    );
    expect(() =>
      confirmSnapshot('period', 1, 'v1', [assignment], events, [request]),
    ).toThrow(UnprocessableEntityException);
  });

  it('keeps raw observed minutes separate from approved correction evidence', () => {
    const adjustment = {
      id: 'adjustment-out',
      employee,
      assignmentId: assignment.id,
      requestId: request.id,
      requestVersion: request.lockVersion,
      kind: 'out' as const,
      eventAt: assignment.endsAt,
      evidence: 'Manager verified the exit log',
      reason: 'Missing out punch',
      approvedByMembershipId: 'manager',
      createdAt: assignment.endsAt,
    };
    const result = reconcile(
      [assignment],
      events.slice(0, 1),
      [request],
      undefined,
      [adjustment],
    );
    expect(result.exceptions).toEqual([]);
    expect(result.lines[0]).toMatchObject({
      eventIds: ['in-1'],
      adjustmentIds: ['adjustment-out'],
      observedMinutes: 0,
      adjustedMinutes: 480,
    });
    const { snapshot } = confirmSnapshot(
      'period',
      1,
      'v1',
      [assignment],
      events.slice(0, 1),
      [request],
      undefined,
      [adjustment],
    );
    expect(snapshot.schemaVersion).toBe(2);
    expect(snapshot.sourceEventIds).toEqual(['in-1']);
    expect(snapshot.sourceAdjustmentIds).toEqual(['adjustment-out']);
    expect(() =>
      confirmSnapshot(
        'period',
        1,
        'v1',
        [assignment],
        events.slice(0, 1),
        [request],
        undefined,
        [{ ...adjustment, requestVersion: 2 }],
      ),
    ).toThrow(UnprocessableEntityException);
  });

  it('tracks approved full-shift leave without fabricating paid time', () => {
    const { snapshot } = confirmSnapshot(
      'period',
      1,
      'v1',
      [assignment],
      [],
      [{ ...request, type: 'leave' }],
    );
    expect(snapshot.lines[0]).toMatchObject({
      observedMinutes: 0,
      eventIds: [],
      approvedRequestIds: ['request-1'],
    });
  });

  it('marks a late unscheduled event without rewriting confirmed result', () => {
    const result = confirmSnapshot('period', 1, 'v1', [assignment], events, []);
    const late = {
      ...events[0],
      id: 'late',
      eventAt: '2026-12-06T07:00:00+07:00',
    };
    expect(
      reconcile([assignment], [...events, late], []).exceptions,
    ).toContainEqual(expect.objectContaining({ code: 'UNSCHEDULED' }));
    expect(result.snapshot.sourceEventIds).toEqual(['in-1', 'out-1']);
  });

  it('counts elapsed minutes across daylight saving time, not wall clock hours', () => {
    const dstAssignment = {
      ...assignment,
      startsAt: '2026-11-01T01:30:00-04:00',
      endsAt: '2026-11-01T02:30:00-05:00',
    };
    const dstEvents = [
      { ...events[0], eventAt: dstAssignment.startsAt },
      { ...events[1], eventAt: dstAssignment.endsAt },
    ];
    const result = reconcile([dstAssignment], dstEvents, []);
    expect(result.exceptions).toEqual([]);
    expect(result.lines[0].observedMinutes).toBe(120);
  });

  it('reports grace boundaries without crediting missing time or blocking confirmation', () => {
    const shifted = [
      { ...events[0], eventAt: '2026-12-05T22:05:00+07:00' },
      { ...events[1], eventAt: '2026-12-06T05:55:00+07:00' },
    ];
    const reviewed = reconcile([assignment], shifted, [], 5);
    expect(reviewed.lines[0]).toMatchObject({
      observedMinutes: 470,
      punctuality: {
        lateMinutes: 5,
        earlyMinutes: 5,
        graceMinutes: 5,
        lateWithinGrace: true,
        earlyWithinGrace: true,
      },
    });
    expect(reviewed.exceptions).toEqual([]);
    expect(
      confirmSnapshot('p', 1, 'tenant-v1', [assignment], shifted, [], 0)
        .snapshot.lines[0].punctuality,
    ).toMatchObject({
      lateMinutes: 5,
      earlyMinutes: 5,
      lateWithinGrace: false,
      earlyWithinGrace: false,
    });
    expect(
      confirmSnapshot('p', 1, 'tenant-v2', [assignment], shifted, [], 5)
        .snapshot.lines[0].punctuality,
    ).toEqual(reviewed.lines[0].punctuality);
  });

  it('does not infer punctuality for missing punch or approved leave', () => {
    expect(
      reconcile([assignment], events.slice(0, 1), [], 5).lines[0],
    ).toMatchObject({ punctuality: null });
    expect(
      reconcile([assignment], [], [{ ...request, type: 'leave' }], 5).lines[0]
        .punctuality,
    ).toBeNull();
    expect(() => reconcile([assignment], events, [], -1)).toThrow(
      UnprocessableEntityException,
    );
  });

  it('does not count a fixed break as early departure', () => {
    const day = {
      ...assignment,
      startsAt: '2026-12-05T08:00:00+07:00',
      endsAt: '2026-12-05T17:00:00+07:00',
    };
    const punched = [
      { ...events[0], eventAt: day.startsAt },
      { ...events[1], eventAt: day.endsAt },
    ];
    expect(reconcile([day], punched, [], 0).lines[0].punctuality).toMatchObject(
      {
        lateMinutes: 0,
        earlyMinutes: 0,
      },
    );
  });
});
