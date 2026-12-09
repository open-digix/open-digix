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

import {
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AttendanceService } from './attendance.service';
import { AttendanceRepository } from './attendance.repository';
import { VIETNAM_ATTENDANCE_POLICY } from './attendance.policy';
import type {
  Assignment,
  AttendanceEvent,
  AttendanceRequest,
  EmployeeProjection,
} from './attendance.types';

const actor = {
  tenantId: 'tenant-a',
  applicationId: 'attendance-app',
  actorMembershipId: 'member-a',
};
const employee = {
  tenantId: 'tenant-a',
  sourceAppId: 'hr-app',
  employeeId: 'person-a',
};
const projection: EmployeeProjection = {
  ref: employee,
  membershipId: 'member-a',
  approverMembershipId: 'manager',
  status: 'active',
  effectiveFrom: '2026-01-01T00:00:00Z',
  effectiveTo: null,
  sourceVersion: 1,
  grantId: 'grant-a',
};
const assignment: Assignment = {
  id: 'assignment-a',
  shiftId: 'shift-a',
  employee,
  startsAt: '2026-12-05T09:00:00Z',
  endsAt: '2026-12-05T17:00:00Z',
};
const events: AttendanceEvent[] = [
  {
    id: 'event-in',
    employee,
    kind: 'in',
    source: 'web',
    eventAt: assignment.startsAt,
    receivedAt: assignment.startsAt,
  },
  {
    id: 'event-out',
    employee,
    kind: 'out',
    source: 'web',
    eventAt: assignment.endsAt,
    receivedAt: assignment.endsAt,
  },
];

function setup() {
  const source = {
    resolve: jest.fn().mockResolvedValue(projection),
  };
  const repo = {
    publishedVersion: jest.fn().mockResolvedValue('version-a'),
    shift: jest.fn().mockResolvedValue({
      id: 'shift-a',
      tenantId: actor.tenantId,
      applicationId: actor.applicationId,
      applicationVersionId: 'version-a',
      startsAt: assignment.startsAt,
      endsAt: assignment.endsAt,
      name: 'Day',
      timeZone: 'UTC',
    }),
    assignments: jest.fn().mockResolvedValue([assignment]),
    periodAssignments: jest.fn().mockResolvedValue([assignment]),
    priorPeriodAssignments: jest.fn().mockResolvedValue([]),
    employeeAssignments: jest.fn().mockResolvedValue([assignment]),
    events: jest.fn().mockResolvedValue(events),
    requests: jest.fn().mockResolvedValue([]),
    period: jest.fn().mockResolvedValue({
      id: 'period-a',
      starts_at: new Date(assignment.startsAt),
      ends_at: new Date(assignment.endsAt),
      application_version_id: 'version-a',
      rule_version: 'approved-v1',
      late_grace_minutes: 0,
    }),
    ruleGrace: jest.fn().mockResolvedValue(null),
    createPeriod: jest.fn().mockResolvedValue({
      id: 'period-a',
      starts_at: new Date(assignment.startsAt),
      ends_at: new Date(assignment.endsAt),
      rule_version: 'tenant-v1',
      late_grace_minutes: 3,
    }),
    latestSnapshot: jest.fn().mockResolvedValue(null),
    saveSnapshot: jest.fn().mockResolvedValue({
      id: 'snapshot-a',
      revision: 1,
      checksum: 'x',
    }),
    lockApp: jest.fn().mockResolvedValue(undefined),
    transaction: jest
      .fn()
      .mockImplementation((fn: (client: object) => Promise<unknown>) => fn({})),
    getRequest: jest.fn(),
    transitionRequest: jest.fn(),
    findEventKey: jest.fn().mockResolvedValue(null),
    createEvent: jest.fn().mockResolvedValue(events[0]),
    createAssignment: jest.fn().mockResolvedValue(assignment),
    createShift: jest.fn().mockResolvedValue({
      id: 'new-shift',
      applicationVersionId: 'version-a',
    }),
    createTemplate: jest.fn(),
    template: jest.fn().mockResolvedValue({
      id: 'template-a',
      name: 'Ca hành chính',
      timeZone: 'Asia/Ho_Chi_Minh',
      startsAt: '08:00',
      endsAt: '17:00',
    }),
    createRequest: jest.fn().mockResolvedValue({ id: 'request-a' }),
  };
  const service = new AttendanceService(
    repo as unknown as AttendanceRepository,
    { source },
  );
  return { service, repo, source };
}

describe('AttendanceService daily scheduling', () => {
  it('rejects a month-long legacy shift before persisting it', async () => {
    const { service, repo } = setup();
    await expect(
      service.createShift(actor, {
        name: 'Ca hành chính',
        timeZone: 'Asia/Ho_Chi_Minh',
        startsAt: '2026-12-01T08:00:00+07:00',
        endsAt: '2026-12-31T17:00:00+07:00',
      }),
    ).rejects.toThrow(UnprocessableEntityException);
    expect(repo.createShift).not.toHaveBeenCalled();
  });

  it('prevents assigning a legacy month-long shift', async () => {
    const { service, repo } = setup();
    repo.shift.mockResolvedValue({
      ...(await repo.shift()),
      startsAt: '2026-12-01T08:00:00+07:00',
      endsAt: '2026-12-31T17:00:00+07:00',
    });
    await expect(service.assign(actor, 'shift-a', employee)).rejects.toThrow(
      UnprocessableEntityException,
    );
    expect(repo.createAssignment).not.toHaveBeenCalled();
  });

  it('does not review a historical month-long assignment as a workday', async () => {
    const { service, repo } = setup();
    repo.periodAssignments.mockResolvedValue([
      {
        ...assignment,
        startsAt: '2026-12-01T08:00:00+07:00',
        endsAt: '2026-12-31T17:00:00+07:00',
      },
    ]);
    repo.period.mockResolvedValue({
      starts_at: new Date('2026-11-30T17:00:00.000Z'),
      ends_at: new Date('2026-12-31T17:00:00.000Z'),
    });
    await expect(service.reviewPeriod(actor, 'period-a')).rejects.toThrow(
      UnprocessableEntityException,
    );
  });

  it('rejects overlapping daily assignments in the transaction', async () => {
    const { service, repo } = setup();
    repo.employeeAssignments.mockResolvedValue([
      {
        ...assignment,
        startsAt: '2026-12-02T01:00:00.000Z',
        endsAt: '2026-12-02T10:00:00.000Z',
      },
    ]);
    await expect(
      service.scheduleTemplate(actor, 'template-a', employee, {
        fromDate: '2026-12-01',
        toDate: '2026-12-02',
        weekdays: [2, 3],
        excludedDates: [],
      }),
    ).rejects.toThrow(UnprocessableEntityException);
    expect(repo.createShift).toHaveBeenCalledTimes(1);
    expect(repo.transaction).toHaveBeenCalledTimes(1);
  });
});

describe('AttendanceService Vietnam period cutoff', () => {
  it('does not confirm a new monthly period before the policy cutoff', async () => {
    const { service, repo } = setup();
    repo.period.mockResolvedValue({
      id: 'period-a',
      starts_at: new Date('2098-11-30T17:00:00.000Z'),
      ends_at: new Date('2098-12-31T17:00:00.000Z'),
      application_version_id: 'version-a',
      rule_version: VIETNAM_ATTENDANCE_POLICY.version,
    });
    await expect(service.confirmPeriod(actor, 'period-a')).rejects.toThrow(
      ConflictException,
    );
    expect(repo.saveSnapshot).not.toHaveBeenCalled();
  });
});

describe('AttendanceService versioned grace', () => {
  const input = {
    startsAt: '2026-12-01T00:00:00Z',
    endsAt: '2027-01-01T00:00:00Z',
    timeZone: 'UTC',
    ruleVersion: 'tenant-v1',
    lateGraceMinutes: 3,
  };

  it('pins a tenant threshold at period creation and rejects reuse of a changed version', async () => {
    const { service, repo } = setup();
    await service.createPeriod(actor, input);
    expect(repo.createPeriod).toHaveBeenCalledWith(
      expect.objectContaining({
        ruleVersion: 'tenant-v1',
        lateGraceMinutes: 3,
      }),
      expect.anything(),
    );
    repo.ruleGrace.mockResolvedValue(3);
    await service.createPeriod(actor, input);
    repo.ruleGrace.mockResolvedValue(5);
    await expect(service.createPeriod(actor, input)).rejects.toThrow(
      ConflictException,
    );
    expect(repo.createPeriod).toHaveBeenCalledTimes(2);
  });

  it('uses the pinned threshold in review and confirmation', async () => {
    const { service, repo } = setup();
    repo.period.mockResolvedValue({
      id: 'period-a',
      starts_at: new Date('2026-12-05T00:00:00Z'),
      ends_at: new Date('2026-12-06T00:00:00Z'),
      rule_version: 'tenant-v2',
      late_grace_minutes: 5,
    });
    repo.events.mockResolvedValue([
      { ...events[0], eventAt: '2026-12-05T09:05:00Z' },
      { ...events[1], eventAt: '2026-12-05T16:55:00Z' },
    ]);
    const reviewed = await service.reviewPeriod(actor, 'period-a');
    expect(reviewed.lines[0].punctuality).toMatchObject({
      lateMinutes: 5,
      earlyMinutes: 5,
      lateWithinGrace: true,
      earlyWithinGrace: true,
    });
    const confirmed = await service.confirmPeriod(actor, 'period-a');
    expect(confirmed.snapshot.ruleVersion).toBe('tenant-v2');
    expect(confirmed.snapshot.lines[0].punctuality).toEqual(
      reviewed.lines[0].punctuality,
    );
  });
});

describe('AttendanceService cross-month period', () => {
  const night = {
    ...assignment,
    startsAt: '2026-12-31T15:00:00.000Z',
    endsAt: '2026-12-31T23:00:00.000Z',
  };
  const periodEnd = '2026-12-31T17:00:00.000Z';

  it('reviews and confirms the full 31/12 night shift in the December period', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2027-01-10T00:00:00Z'));
    try {
      const { service, repo } = setup();
      repo.period.mockResolvedValue({
        id: 'period-a',
        starts_at: new Date('2026-11-30T17:00:00.000Z'),
        ends_at: new Date(periodEnd),
        rule_version: 'approved-v1',
      });
      repo.periodAssignments.mockResolvedValue([night]);
      repo.events.mockResolvedValue([
        { ...events[0], eventAt: night.startsAt, receivedAt: night.startsAt },
        { ...events[1], eventAt: night.endsAt, receivedAt: night.endsAt },
      ]);
      await expect(
        service.reviewPeriod(actor, 'period-a'),
      ).resolves.toMatchObject({
        lines: [{ assignmentId: night.id, observedMinutes: 480 }],
        exceptions: [],
      });
      await expect(
        service.confirmPeriod(actor, 'period-a'),
      ).resolves.toMatchObject({
        snapshot: { lines: [{ assignmentId: night.id, observedMinutes: 480 }] },
      });
      expect(repo.events).toHaveBeenCalledWith(
        actor,
        '2026-11-30T17:00:00.000Z',
        night.endsAt,
        expect.anything(),
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not confirm a night shift until it has ended', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-31T20:00:00Z'));
    try {
      const { service, repo } = setup();
      repo.period.mockResolvedValue({
        id: 'period-a',
        starts_at: new Date('2026-11-30T17:00:00.000Z'),
        ends_at: new Date(periodEnd),
        rule_version: 'approved-v1',
      });
      repo.periodAssignments.mockResolvedValue([night]);
      await expect(
        service.confirmPeriod(actor, 'period-a'),
      ).rejects.toMatchObject({
        response: { error: { code: 'PERIOD_SHIFT_PENDING' } },
      });
      expect(repo.saveSnapshot).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('AttendanceService source and state guards', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(assignment.startsAt));
  });
  afterEach(() => jest.useRealTimers());

  it('fails closed if the HR share resolver is unavailable', async () => {
    const { service, source } = setup();
    source.resolve.mockRejectedValue(new ServiceUnavailableException());
    await expect(service.assign(actor, 'shift-a', employee)).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('rejects cross-tenant refs even with a synthetic source', async () => {
    const { service, source } = setup();
    await expect(
      service.assign(actor, 'shift-a', { ...employee, tenantId: 'tenant-b' }),
    ).rejects.toThrow();
    expect(source.resolve).not.toHaveBeenCalled();
  });

  it('resolves an employee from the same app for attendance', async () => {
    const { service, source } = setup();
    const local = { ...employee, sourceAppId: actor.applicationId };
    source.resolve.mockResolvedValue({
      ...projection,
      ref: local,
      grantId: actor.applicationId,
    });
    await expect(
      service.assign(actor, 'shift-a', local),
    ).resolves.toBeDefined();
    expect(source.resolve).toHaveBeenCalledWith(
      expect.objectContaining({
        targetAppId: actor.applicationId,
        employee: local,
      }),
    );
  });

  it('only records events for the linked membership', async () => {
    const { service, repo } = setup();
    await expect(
      service.recordEvent(
        { ...actor, actorMembershipId: 'other' },
        {
          employee,
          kind: 'in',
          eventAt: assignment.startsAt,
          sourceKey: 'repeat-key',
        },
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(repo.createEvent).not.toHaveBeenCalled();
  });

  it('returns the same event for an identical retry and rejects a changed payload', async () => {
    const { service, repo } = setup();
    repo.findEventKey.mockResolvedValueOnce({
      ...events[0],
      source_application_id: employee.sourceAppId,
      employee_id: employee.employeeId,
      event_at: new Date(assignment.startsAt),
      received_at: new Date(assignment.startsAt),
    });
    const input = {
      employee,
      kind: 'in' as const,
      eventAt: assignment.startsAt,
      sourceKey: 'repeat-key',
    };
    await expect(service.recordEvent(actor, input)).resolves.toMatchObject({
      id: 'event-in',
    });
    expect(repo.createEvent).not.toHaveBeenCalled();
    repo.findEventKey.mockResolvedValueOnce({
      ...events[0],
      source_application_id: employee.sourceAppId,
      employee_id: employee.employeeId,
      event_at: new Date(assignment.startsAt),
      received_at: new Date(assignment.startsAt),
    });
    await expect(
      service.recordEvent(actor, { ...input, kind: 'out' }),
    ).rejects.toThrow(ConflictException);
  });

  it('assigns a distinct approver from the source, not client input', async () => {
    const { service, repo } = setup();
    await service.createRequest(actor, {
      employee,
      type: 'leave',
      startsAt: assignment.startsAt,
      endsAt: assignment.endsAt,
      reason: 'Personal',
    });
    expect(repo.createRequest).toHaveBeenCalledWith(
      expect.objectContaining({ approverMembershipId: 'manager' }),
      expect.anything(),
    );
    repo.getRequest.mockResolvedValue({
      id: 'request-a',
      employee,
      createdByMembershipId: actor.actorMembershipId,
      approverMembershipId: 'manager',
      status: 'submitted',
      startsAt: assignment.startsAt,
    } satisfies Partial<AttendanceRequest>);
    await expect(
      service.transitionRequest(actor, {
        id: 'request-a',
        expectedVersion: 2,
        action: 'approve',
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(repo.transitionRequest).not.toHaveBeenCalled();
  });

  it('rejects a decision from anyone but the assigned approver and requires a reason', async () => {
    const { service, repo } = setup();
    repo.getRequest.mockResolvedValue({
      id: 'request-a',
      employee,
      createdByMembershipId: 'member-a',
      approverMembershipId: 'manager',
      status: 'submitted',
      lockVersion: 2,
      startsAt: assignment.startsAt,
    });
    await expect(
      service.transitionRequest(
        { ...actor, actorMembershipId: 'unassigned' },
        { id: 'request-a', expectedVersion: 2, action: 'approve' },
      ),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.transitionRequest(
        { ...actor, actorMembershipId: 'manager' },
        { id: 'request-a', expectedVersion: 2, action: 'reject' },
      ),
    ).rejects.toThrow(UnprocessableEntityException);
    repo.transitionRequest.mockResolvedValue({
      id: 'request-a',
      status: 'rejected',
    });
    await expect(
      service.transitionRequest(
        { ...actor, actorMembershipId: 'manager' },
        {
          id: 'request-a',
          expectedVersion: 2,
          action: 'reject',
          reason: 'Thiếu chứng từ',
        },
      ),
    ).resolves.toMatchObject({ status: 'rejected' });
    expect(repo.transitionRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        actorMembershipId: 'manager',
        reason: 'Thiếu chứng từ',
        from: 'submitted',
        to: 'rejected',
      }),
      expect.anything(),
    );
  });

  it('prevents empty periods and confirms a sourced snapshot once', async () => {
    jest.setSystemTime(new Date('2026-12-06T00:00:00Z'));
    const { service, repo } = setup();
    repo.periodAssignments.mockResolvedValueOnce([]);
    await expect(service.confirmPeriod(actor, 'period-a')).rejects.toThrow(
      UnprocessableEntityException,
    );
    await expect(
      service.confirmPeriod(actor, 'period-a'),
    ).resolves.toMatchObject({
      revision: 1,
      snapshot: {
        status: 'confirmed',
        lines: [{ observedMinutes: 480 }],
        sourceEventIds: ['event-in', 'event-out'],
      },
    });
    expect(repo.saveSnapshot).toHaveBeenCalledTimes(1);
  });

  it('creates a new revision with an explicit reason, preserving the old snapshot', async () => {
    jest.setSystemTime(new Date('2026-12-06T00:00:00Z'));
    const { service, repo } = setup();
    const old = {
      id: 'snapshot-old',
      revision: 1,
      checksum: 'old-checksum',
      snapshot: { revision: 1 },
    };
    repo.latestSnapshot.mockResolvedValue(old);
    repo.saveSnapshot.mockResolvedValue({
      id: 'snapshot-new',
      revision: 2,
      checksum: 'new-checksum',
    });
    await expect(service.confirmPeriod(actor, 'period-a')).rejects.toThrow(
      ConflictException,
    );
    await expect(
      service.reconcilePeriod(actor, 'period-a', {
        expectedRevision: 1,
        reason: 'Sự kiện đến muộn đã đối chiếu',
      }),
    ).resolves.toMatchObject({
      id: 'snapshot-new',
      revision: 2,
      snapshot: { revision: 2 },
    });
    expect(repo.saveSnapshot).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        previousSnapshotId: 'snapshot-old',
        reconciliationReason: 'Sự kiện đến muộn đã đối chiếu',
      }),
    );
    expect(repo.saveSnapshot).toHaveBeenCalledTimes(1);
  });
});
