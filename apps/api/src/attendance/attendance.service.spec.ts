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
    sourceKey: 'event-in-key',
    eventAt: assignment.startsAt,
    receivedAt: assignment.startsAt,
  },
  {
    id: 'event-out',
    employee,
    kind: 'out',
    source: 'web',
    sourceKey: 'event-out-key',
    eventAt: assignment.endsAt,
    receivedAt: assignment.endsAt,
  },
];

function setup() {
  const source = {
    resolve: jest.fn().mockResolvedValue(projection),
    selfEmployeeRef: jest.fn().mockResolvedValue(employee),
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
    periodAssignmentPage: jest
      .fn()
      .mockResolvedValue({ items: [assignment], hasMore: false }),
    periodEmployeePage: jest
      .fn()
      .mockResolvedValue({ items: [employee], hasMore: false }),
    assignmentEvidence: jest.fn().mockResolvedValue({
      events,
      requests: [],
      adjustments: [],
      complete: true,
    }),
    employeeAssignments: jest.fn().mockResolvedValue([assignment]),
    events: jest.fn().mockResolvedValue(events),
    eventDecisions: jest.fn().mockResolvedValue([]),
    recordEventDecision: jest.fn().mockResolvedValue(undefined),
    getEvent: jest.fn().mockResolvedValue(events[0]),
    eventPage: jest.fn().mockResolvedValue({ items: events, nextCursor: null }),
    requests: jest.fn().mockResolvedValue([]),
    adjustments: jest.fn().mockResolvedValue([]),
    adjustmentForRequest: jest.fn().mockResolvedValue(null),
    createAdjustment: jest.fn(),
    requestAdjustments: jest.fn().mockResolvedValue([]),
    requestPage: jest.fn().mockResolvedValue({ items: [], nextCursor: null }),
    period: jest.fn().mockResolvedValue({
      id: 'period-a',
      starts_at: new Date(assignment.startsAt),
      ends_at: new Date(assignment.endsAt),
      application_version_id: 'version-a',
      rule_version: 'approved-v1',
      late_grace_minutes: 0,
      time_zone: 'UTC',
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
    requestHistory: jest.fn().mockResolvedValue([]),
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

describe('Attendance event exclusion', () => {
  const stray = {
    ...events[0],
    id: 'stray-punch',
    eventAt: '2026-12-05T20:00:00Z',
  };
  const decision = {
    id: 'decision-a',
    eventId: stray.id,
    action: 'exclude' as const,
    reason: 'Chấm nhầm ngoài ca',
    actorMembershipId: actor.actorMembershipId,
    createdAt: '2026-12-06T00:00:00Z',
  };

  function withStray() {
    const context = setup();
    context.repo.period.mockResolvedValue({
      id: 'period-a',
      starts_at: new Date('2026-12-05T00:00:00Z'),
      ends_at: new Date('2026-12-06T00:00:00Z'),
      rule_version: 'approved-v1',
      late_grace_minutes: 0,
    });
    context.repo.events.mockResolvedValue([...events, stray]);
    context.repo.getEvent.mockResolvedValue(stray);
    return context;
  }

  it('ties an unscheduled exception to its source and keeps excluded evidence in the snapshot', async () => {
    const { service, repo } = withStray();
    const before = await service.reviewPeriod(actor, 'period-a');
    expect(before.exceptions).toContainEqual(
      expect.objectContaining({ code: 'UNSCHEDULED', eventId: stray.id }),
    );
    await service.decideUnscheduledEvent(
      actor,
      'period-a',
      stray.id,
      'exclude',
      decision.reason,
    );
    expect(repo.recordEventDecision).toHaveBeenCalledWith(
      actor,
      stray.id,
      'exclude',
      decision.reason,
      expect.anything(),
    );
    repo.eventDecisions.mockResolvedValue([decision]);
    const after = await service.reviewPeriod(actor, 'period-a');
    expect(after.exceptions).toEqual([]);
    expect(after.excludedEvents).toEqual([{ event: stray, decision }]);
    const confirmed = await service.confirmPeriod(actor, 'period-a');
    expect(confirmed.snapshot.excludedEventIds).toEqual([stray.id]);
    expect(confirmed.snapshot.excludedDecisionIds).toEqual(['decision-a']);
    expect(confirmed.snapshot.sourceEventIds).toEqual([
      'event-in',
      'event-out',
    ]);
  });

  it('rejects excluding a scheduled punch and restores excluded evidence', async () => {
    const { service, repo } = withStray();
    repo.getEvent.mockResolvedValue(events[0]);
    await expect(
      service.decideUnscheduledEvent(
        actor,
        'period-a',
        events[0].id,
        'exclude',
        decision.reason,
      ),
    ).rejects.toThrow();
    expect(repo.recordEventDecision).not.toHaveBeenCalled();
    repo.getEvent.mockResolvedValue(stray);
    repo.eventDecisions.mockResolvedValue([decision]);
    await service.decideUnscheduledEvent(
      actor,
      'period-a',
      stray.id,
      'restore',
      'Khôi phục lượt chấm',
    );
    expect(repo.recordEventDecision).toHaveBeenCalledWith(
      actor,
      stray.id,
      'restore',
      'Khôi phục lượt chấm',
      expect.anything(),
    );
    repo.eventDecisions.mockResolvedValue([{ ...decision, action: 'restore' }]);
    expect(
      (await service.reviewPeriod(actor, 'period-a')).exceptions,
    ).toContainEqual(
      expect.objectContaining({ code: 'UNSCHEDULED', eventId: stray.id }),
    );
  });
});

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

describe('AttendanceService overnight period evidence', () => {
  it('reviews the punch-out after month end for a shift starting in the month', async () => {
    const { service, repo } = setup();
    const overnight = {
      ...assignment,
      localStartDate: '2026-12-31',
      startsAt: '2026-12-31T15:00:00.000Z',
      endsAt: '2026-12-31T23:00:00.000Z',
    };
    repo.period.mockResolvedValue({
      starts_at: new Date('2026-11-30T17:00:00.000Z'),
      ends_at: new Date('2026-12-31T17:00:00.000Z'),
      time_zone: 'Asia/Ho_Chi_Minh',
    });
    repo.periodAssignments.mockResolvedValue([overnight]);
    repo.events.mockResolvedValue([
      { ...events[0], eventAt: overnight.startsAt },
      { ...events[1], eventAt: overnight.endsAt },
      { ...events[0], id: 'next-day', eventAt: '2027-01-01T01:00:00.000Z' },
    ]);
    const result = await service.reviewPeriod(actor, 'period-a');
    expect(repo.events).toHaveBeenCalledWith(
      actor,
      '2026-11-30T17:00:00.000Z',
      overnight.endsAt,
      undefined,
    );
    expect(result.exceptions).toEqual([]);
    expect(result.lines[0].observedMinutes).toBe(480);
    expect(result.lines[0].dailyShiftId).toBe(overnight.shiftId);
  });

  it('does not treat an unrelated checkout at the period boundary as period evidence', async () => {
    const { service, repo } = setup();
    repo.period.mockResolvedValue({
      starts_at: new Date('2026-12-01T00:00:00.000Z'),
      ends_at: new Date('2027-01-01T00:00:00.000Z'),
      time_zone: 'UTC',
    });
    repo.events.mockResolvedValue([
      ...events,
      {
        ...events[1],
        id: 'unrelated-boundary-out',
        employee: { ...employee, employeeId: 'person-b' },
        eventAt: '2027-01-01T00:00:00.000Z',
      },
    ]);
    const result = await service.reviewPeriod(actor, 'period-a');
    expect(result.exceptions).toEqual([]);
    expect(result.lines[0].eventIds).toEqual(['event-in', 'event-out']);
  });
});

describe('AttendanceService source and state guards', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(assignment.startsAt));
  });
  afterEach(() => jest.useRealTimers());

  it('keeps request pages limited to the creator or assigned approver', async () => {
    const { service, repo } = setup();
    const own = {
      id: 'request-own',
      employee,
      startsAt: assignment.startsAt,
      endsAt: assignment.endsAt,
      createdByMembershipId: actor.actorMembershipId,
      approverMembershipId: 'manager',
    };
    repo.requestPage.mockResolvedValue({
      items: [
        own,
        { ...own, id: 'request-other', createdByMembershipId: 'other' },
      ],
      nextCursor: 'next-page',
    });
    const input = {
      from: '2026-12-01T00:00:00.000Z',
      to: '2027-01-01T00:00:00.000Z',
      limit: 50,
      cursor: null,
    };
    await expect(service.requestPage(actor, input)).resolves.toEqual({
      items: [own],
      nextCursor: 'next-page',
    });
    expect(repo.requestPage).toHaveBeenCalledWith(
      actor,
      actor.actorMembershipId,
      input,
    );
  });

  it('limits a self event page to the linked employee and checks the live share', async () => {
    const { service, repo, source } = setup();
    repo.eventPage.mockResolvedValueOnce({
      items: [
        ...events,
        {
          ...events[0],
          id: 'other-employee',
          employee: { ...employee, employeeId: 'person-b' },
        },
      ],
      nextCursor: null,
    });
    const input = {
      from: '2026-12-01T00:00:00.000Z',
      to: '2027-01-01T00:00:00.000Z',
      limit: 50,
      cursor: null,
    };
    await expect(service.eventPage(actor, input, true)).resolves.toMatchObject({
      items: events,
      nextCursor: null,
    });
    expect(repo.eventPage).toHaveBeenCalledWith(actor, {
      ...input,
      employee,
    });
    source.selfEmployeeRef.mockResolvedValue(null);
    await expect(service.eventPage(actor, input, true)).resolves.toEqual({
      items: [],
      nextCursor: null,
    });
    expect(repo.eventPage).toHaveBeenCalledTimes(1);
  });

  it('filters a team event page by one employee and fails if that share is revoked', async () => {
    const { service, repo, source } = setup();
    const input = {
      from: '2026-12-01T00:00:00.000Z',
      to: '2027-01-01T00:00:00.000Z',
      limit: 50,
      cursor: null,
      employee: { sourceAppId: employee.sourceAppId, employeeId: 'person-a' },
    };
    await expect(service.eventPage(actor, input)).resolves.toMatchObject({
      items: events,
    });
    expect(repo.eventPage).toHaveBeenCalledWith(actor, {
      from: input.from,
      to: input.to,
      limit: 50,
      cursor: null,
      employee,
    });
    source.resolve.mockRejectedValueOnce(new ForbiddenException());
    await expect(service.eventPage(actor, input)).rejects.toThrow(
      ForbiddenException,
    );
    expect(repo.eventPage).toHaveBeenCalledTimes(1);
  });

  it('removes revoked employee rows from a team event page without losing its cursor', async () => {
    const { service, repo, source } = setup();
    source.resolve.mockImplementation(
      ({ employee: ref }: { employee: typeof employee }) =>
        ref.employeeId === 'person-b'
          ? Promise.reject(new ForbiddenException())
          : Promise.resolve(projection),
    );
    repo.eventPage.mockResolvedValue({
      items: [
        events[0],
        {
          ...events[1],
          id: 'revoked-event',
          employee: { ...employee, employeeId: 'person-b' },
        },
      ],
      nextCursor: 'next-page',
    });
    await expect(
      service.eventPage(actor, {
        from: '2026-12-01T00:00:00.000Z',
        to: '2027-01-01T00:00:00.000Z',
        limit: 50,
        cursor: null,
      }),
    ).resolves.toEqual({ items: [events[0]], nextCursor: 'next-page' });
  });

  it('links an event to its shift and enforces the self event scope', async () => {
    const { service, repo, source } = setup();
    repo.employeeAssignments.mockResolvedValue([
      { ...assignment, id: 'previous', endsAt: events[0].eventAt },
      assignment,
    ]);
    await expect(
      service.eventDetail(actor, events[0].id, true),
    ).resolves.toMatchObject({
      id: events[0].id,
      relatedShifts: [{ id: assignment.id }],
    });
    source.selfEmployeeRef.mockResolvedValue({
      ...employee,
      employeeId: 'person-b',
    });
    await expect(
      service.eventDetail(actor, events[0].id, true),
    ).rejects.toThrow();
    expect(repo.employeeAssignments).toHaveBeenCalledTimes(1);
  });

  it('includes an out event at the end of its shift without exposing revoked evidence', async () => {
    const { service, repo, source } = setup();
    repo.getEvent.mockResolvedValue(events[1]);
    await expect(
      service.eventDetail(actor, events[1].id),
    ).resolves.toMatchObject({
      relatedShifts: [{ id: assignment.id }],
    });
    source.resolve.mockRejectedValue(new ForbiddenException());
    await expect(service.eventDetail(actor, events[1].id)).rejects.toThrow();
  });

  it('fails closed when the assignment query reaches its source limit', async () => {
    const { service, repo } = setup();
    repo.periodAssignments.mockResolvedValue(
      Array.from({ length: 1000 }, (_, index) => ({
        ...assignment,
        id: `assignment-${index}`,
      })),
    );
    await expect(service.reviewPeriod(actor, 'period-a')).rejects.toThrow(
      UnprocessableEntityException,
    );
    expect(repo.events).not.toHaveBeenCalled();
  });

  it('pages detailed timesheet lines and summarizes the same full review lines', async () => {
    const { service, repo } = setup();
    const page = await service.timesheetPage(actor, 'period-a', {
      limit: 25,
      offset: 0,
    });
    expect(page).toMatchObject({
      sourceComplete: true,
      nextOffset: null,
      items: [
        {
          assignment: { id: assignment.id },
          line: { observedMinutes: 480, eventIds: ['event-in', 'event-out'] },
          exceptions: [],
        },
      ],
    });
    expect(repo.periodAssignmentPage).toHaveBeenCalledWith(
      actor,
      new Date(assignment.startsAt).toISOString(),
      new Date(assignment.endsAt).toISOString(),
      25,
      0,
    );
    await expect(
      service.reviewPeriod(actor, 'period-a'),
    ).resolves.toMatchObject({
      summary: {
        lineCount: 1,
        observedMinutes: 480,
        exceptionCount: 0,
        ruleVersion: 'approved-v1',
      },
    });
  });

  it('builds an employee × local-day matrix with inline adjustment evidence', async () => {
    const { service, repo } = setup();
    const correction: AttendanceRequest = {
      id: 'correction-a',
      employee,
      type: 'correction',
      status: 'approved',
      createdByMembershipId: 'member-a',
      approverMembershipId: 'manager',
      startsAt: assignment.startsAt,
      endsAt: assignment.endsAt,
      approvedByMembershipId: 'manager',
      lockVersion: 3,
    };
    const adjustment = {
      id: 'adjustment-out',
      employee,
      assignmentId: assignment.id,
      requestId: correction.id,
      requestVersion: 3,
      kind: 'out' as const,
      eventAt: assignment.endsAt,
      evidence: 'Camera at the exit gate',
      reason: 'Forgot to clock out',
      approvedByMembershipId: 'manager',
      createdAt: '2026-12-06T00:00:00Z',
    };
    repo.period.mockResolvedValue({
      id: 'period-a',
      starts_at: new Date('2026-12-04T00:00:00Z'),
      ends_at: new Date('2026-12-07T00:00:00Z'),
      application_version_id: 'version-a',
      rule_version: 'approved-v1',
      time_zone: 'UTC',
    });
    repo.periodAssignments.mockResolvedValue([assignment]);
    repo.assignmentEvidence.mockResolvedValue({
      events: [events[0]],
      requests: [correction],
      adjustments: [adjustment],
      complete: true,
    });
    const matrix = await service.timesheetMatrix(actor, 'period-a', {
      limit: 20,
      offset: 0,
    });
    expect(matrix.days).toEqual(['2026-12-04', '2026-12-05', '2026-12-06']);
    expect(repo.periodAssignments).toHaveBeenCalledWith(
      actor,
      '2026-12-04T00:00:00.000Z',
      '2026-12-07T00:00:00.000Z',
      undefined,
      employee,
    );
    expect(matrix.rows).toHaveLength(1);
    const [row] = matrix.rows;
    expect(row.cells.map((cell) => cell.status)).toEqual([
      'no_shift',
      'ok',
      'no_shift',
    ]);
    expect(row.cells[1].shifts[0]).toMatchObject({
      line: { observedMinutes: 0, adjustedMinutes: 480 },
      adjustments: [
        { id: 'adjustment-out', evidence: 'Camera at the exit gate' },
      ],
    });
    expect(row.totals).toEqual({
      shiftCount: 1,
      observedMinutes: 0,
      adjustedMinutes: 480,
      exceptionCount: 0,
      unscheduledEventCount: 0,
    });
    expect(repo.eventPage).toHaveBeenCalledWith(actor, {
      from: '2026-12-04T00:00:00.000Z',
      to: '2026-12-07T00:00:00.000Z',
      limit: 1000,
      cursor: null,
      employee,
    });
    expect(matrix.nextOffset).toBeNull();
  });

  it('counts a punch outside every shift in the matrix row exceptions', async () => {
    const { service, repo } = setup();
    repo.eventPage.mockResolvedValue({
      items: [
        ...events,
        {
          ...events[0],
          id: 'night-punch',
          eventAt: '2026-12-05T22:00:00Z',
        },
      ],
      nextCursor: null,
    });
    const matrix = await service.timesheetMatrix(actor, 'period-a', {
      limit: 20,
      offset: 0,
    });
    expect(matrix.rows[0].totals).toMatchObject({
      exceptionCount: 1,
      unscheduledEventCount: 1,
    });
    repo.eventPage.mockResolvedValue({ items: events, nextCursor: 'more' });
    await expect(
      service.timesheetMatrix(actor, 'period-a', { limit: 20, offset: 0 }),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('loads a matrix when an employee became active after the period began', async () => {
    const { service, repo, source } = setup();
    repo.period.mockResolvedValue({
      starts_at: new Date('2026-12-01T00:00:00Z'),
      ends_at: new Date('2027-01-01T00:00:00Z'),
      time_zone: 'Asia/Ho_Chi_Minh',
      rule_version: 'approved-v1',
      late_grace_minutes: 0,
    });
    source.resolve.mockResolvedValue({
      ...projection,
      effectiveFrom: '2026-12-05T00:00:00Z',
    });
    const matrix = await service.timesheetMatrix(actor, 'period-a', {
      limit: 20,
      offset: 0,
    });
    expect(matrix.rows[0].totals.shiftCount).toBe(1);
    expect(source.resolve).toHaveBeenCalledWith(
      expect.objectContaining({ at: assignment.startsAt }),
    );
  });

  it('rejects a matrix page when an employee source is truncated or revoked', async () => {
    const { service, repo, source } = setup();
    repo.periodAssignments.mockResolvedValueOnce(
      Array.from({ length: 1000 }, () => assignment),
    );
    await expect(
      service.timesheetMatrix(actor, 'period-a', { limit: 20, offset: 0 }),
    ).rejects.toThrow(UnprocessableEntityException);
    source.resolve.mockRejectedValue(new ForbiddenException());
    await expect(
      service.timesheetMatrix(actor, 'period-a', { limit: 20, offset: 0 }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('totals the full review per employee, including exceptions without lines', async () => {
    const { service, repo, source } = setup();
    const other = { ...employee, employeeId: 'person-b' };
    source.resolve.mockImplementation(
      ({ employee: ref }: { employee: typeof employee }) =>
        Promise.resolve({ ...projection, ref }),
    );
    repo.periodAssignments.mockResolvedValue([
      assignment,
      { ...assignment, id: 'assignment-b', employee: other },
    ]);
    const review = await service.reviewPeriod(actor, 'period-a');
    expect(review.summary.employees).toEqual([
      {
        employee,
        shiftCount: 1,
        observedMinutes: 480,
        adjustedMinutes: null,
        exceptionCount: 0,
      },
      {
        employee: other,
        shiftCount: 1,
        observedMinutes: 0,
        adjustedMinutes: null,
        exceptionCount: 2,
      },
    ]);
  });

  it('does not present a truncated or revoked timesheet page as complete', async () => {
    const { service, repo, source } = setup();
    repo.assignmentEvidence.mockResolvedValueOnce({
      events,
      requests: [],
      adjustments: [],
      complete: false,
    });
    await expect(
      service.timesheetPage(actor, 'period-a', { limit: 25, offset: 0 }),
    ).rejects.toThrow(UnprocessableEntityException);
    source.resolve.mockRejectedValue(new ForbiddenException());
    await expect(
      service.timesheetPage(actor, 'period-a', { limit: 25, offset: 0 }),
    ).rejects.toThrow(ForbiddenException);
  });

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
      source_key: 'event-in-key',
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
      sourceKey: 'event-in-key',
    });
    expect(repo.createEvent).not.toHaveBeenCalled();
    repo.findEventKey.mockResolvedValueOnce({
      ...events[0],
      source_application_id: employee.sourceAppId,
      source_key: 'event-in-key',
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

  it('only returns request details and history to the creator or assigned approver', async () => {
    const { service, repo } = setup();
    repo.getRequest.mockResolvedValue({
      id: 'request-a',
      employee,
      startsAt: assignment.startsAt,
      endsAt: assignment.endsAt,
      createdByMembershipId: 'member-a',
      approverMembershipId: 'manager',
    });
    repo.requestHistory.mockResolvedValue([
      { fromStatus: 'draft', toStatus: 'submitted' },
    ]);
    await expect(
      service.requestDetail(actor, 'request-a'),
    ).resolves.toMatchObject({
      history: [{ toStatus: 'submitted' }],
      relatedShifts: [{ id: assignment.id }],
    });
    expect(repo.employeeAssignments).toHaveBeenCalledWith(
      actor,
      employee,
      assignment.startsAt,
      assignment.endsAt,
    );
    await expect(
      service.requestDetail(
        { ...actor, actorMembershipId: 'outsider' },
        'request-a',
      ),
    ).rejects.toThrow();
    expect(repo.requestHistory).toHaveBeenCalledTimes(1);
  });

  it('records one immutable approved correction punch with evidence and version', async () => {
    const { service, repo } = setup();
    const manager = { ...actor, actorMembershipId: 'manager' };
    const approved = {
      id: 'request-a',
      employee,
      type: 'correction' as const,
      status: 'approved' as const,
      startsAt: assignment.startsAt,
      endsAt: assignment.endsAt,
      createdByMembershipId: 'member-a',
      approverMembershipId: 'manager',
      approvedByMembershipId: 'manager',
      lockVersion: 3,
    };
    const input = {
      expectedVersion: 3,
      assignmentId: assignment.id,
      kind: 'out' as const,
      eventAt: assignment.endsAt,
      evidence: 'Verified exit log',
      reason: 'Missing checkout evidence',
    };
    repo.getRequest.mockResolvedValue(approved);
    repo.createAdjustment.mockResolvedValue({
      id: 'adjustment-a',
      ...input,
      employee,
      requestId: approved.id,
      requestVersion: 3,
      approvedByMembershipId: 'manager',
    });
    await expect(
      service.createAdjustment(manager, approved.id, input),
    ).resolves.toMatchObject({
      id: 'adjustment-a',
      requestVersion: 3,
    });
    expect(repo.createAdjustment).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        actorMembershipId: 'manager',
        requestId: approved.id,
        assignmentId: assignment.id,
        evidence: input.evidence,
      }),
    );
    await expect(
      service.createAdjustment(actor, approved.id, input),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.createAdjustment(manager, approved.id, {
        ...input,
        expectedVersion: 2,
      }),
    ).rejects.toThrow(ConflictException);
    await expect(
      service.createAdjustment(manager, approved.id, {
        ...input,
        assignmentId: 'another-assignment',
      }),
    ).rejects.toThrow(UnprocessableEntityException);
    repo.adjustmentForRequest.mockResolvedValue({
      id: 'adjustment-a',
      ...input,
      employee,
      requestId: approved.id,
      requestVersion: 3,
      approvedByMembershipId: 'manager',
    });
    repo.createAdjustment.mockClear();
    await expect(
      service.createAdjustment(manager, approved.id, input),
    ).resolves.toMatchObject({ id: 'adjustment-a' });
    expect(repo.createAdjustment).not.toHaveBeenCalled();
    await expect(
      service.createAdjustment(manager, approved.id, {
        ...input,
        reason: 'Different evidence review',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('reviews and confirms correction provenance without changing raw minutes', async () => {
    const { service, repo } = setup();
    repo.events.mockResolvedValue([events[0]]);
    repo.requests.mockResolvedValue([
      {
        id: 'request-a',
        employee,
        type: 'correction',
        status: 'approved',
        startsAt: assignment.startsAt,
        endsAt: assignment.endsAt,
        lockVersion: 3,
        approvedByMembershipId: 'manager',
      },
    ]);
    repo.adjustments.mockResolvedValue([
      {
        id: 'adjustment-a',
        employee,
        assignmentId: assignment.id,
        requestId: 'request-a',
        requestVersion: 3,
        kind: 'out',
        eventAt: assignment.endsAt,
        evidence: 'Verified exit log',
        reason: 'Missing checkout evidence',
        approvedByMembershipId: 'manager',
      },
    ]);
    await expect(
      service.reviewPeriod(actor, 'period-a'),
    ).resolves.toMatchObject({
      exceptions: [],
      summary: { observedMinutes: 0, adjustedMinutes: 480 },
      lines: [
        {
          observedMinutes: 0,
          adjustedMinutes: 480,
          adjustmentIds: ['adjustment-a'],
        },
      ],
    });
    // Confirmation waits until every shift has ended.
    jest.setSystemTime(new Date(assignment.endsAt));
    await expect(
      service.confirmPeriod(actor, 'period-a'),
    ).resolves.toMatchObject({
      snapshot: { schemaVersion: 2, sourceAdjustmentIds: ['adjustment-a'] },
    });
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
