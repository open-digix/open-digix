import { createHash } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { AttendanceDailyService } from './attendance-daily.service';
import type { AttendanceDailyRepository } from './attendance-daily.repository';
import type { AttendanceRepository } from './attendance.repository';
import type { DailySelection } from './attendance-daily.input';

const scope = {
  tenantId: 'tenant',
  applicationId: 'attendance',
  actorMembershipId: 'actor',
};
const employee = {
  tenantId: 'tenant',
  sourceAppId: 'hr',
  employeeId: 'worker',
};
const selection: DailySelection = {
  templateId: 'template',
  employees: [employee],
  fromDate: '2028-02-28',
  toDate: '2028-03-01',
  weekdays: [1, 2, 3],
  excludedDates: ['2028-02-28'],
};
const template = {
  id: 'template',
  name: 'Night',
  startsAt: '22:00',
  endsAt: '06:00',
  timeZone: 'Asia/Ho_Chi_Minh' as const,
  breakStartsAt: null,
  breakEndsAt: null,
};

function setup() {
  const repo = {
    template: jest.fn().mockResolvedValue(template),
    calendars: jest.fn().mockResolvedValue([]),
    hasTeamScope: jest.fn().mockResolvedValue(true),
    hasAnyTeamScope: jest.fn().mockResolvedValue(true),
    teams: jest.fn().mockResolvedValue([]),
    existing: jest.fn().mockResolvedValue([]),
    blockedPeriod: jest.fn().mockResolvedValue(false),
    batch: jest.fn().mockResolvedValue(null),
    createBatch: jest.fn().mockResolvedValue('batch'),
    create: jest.fn().mockResolvedValue(undefined),
    batchShifts: jest.fn().mockResolvedValue(
      ['shift', 'shift-2'].map((id) => ({
        id,
        employeeRef: employee,
        startsAt: '2028-02-29T15:00:00.000Z',
      })),
    ),
    list: jest.fn().mockResolvedValue({ items: [], nextCursor: null }),
    relatedRequests: jest.fn().mockResolvedValue(new Map()),
    detail: jest.fn(),
    history: jest.fn().mockResolvedValue([]),
    hasEvidence: jest.fn().mockResolvedValue(false),
    hasOtherAssignments: jest.fn().mockResolvedValue(false),
    cancel: jest.fn(),
    edit: jest.fn().mockResolvedValue({ id: 'shift', lockVersion: 2 }),
  };
  const attendance = {
    publishedVersion: jest.fn().mockResolvedValue('version'),
    lockApp: jest.fn().mockResolvedValue(undefined),
    transaction: jest
      .fn()
      .mockImplementation((fn: (client: object) => Promise<unknown>) => fn({})),
  };
  const source = {
    source: {
      resolve: jest.fn().mockResolvedValue({
        ref: employee,
        status: 'active',
        effectiveFrom: '2020-01-01T00:00:00Z',
        effectiveTo: null,
        sourceVersion: 3,
        grantId: 'grant',
        departmentRef: 'dept-1',
      }),
      selfEmployeeRef: jest.fn().mockResolvedValue(employee),
    },
  };
  const service = new AttendanceDailyService(
    repo as unknown as AttendanceDailyRepository,
    attendance as unknown as AttendanceRepository,
    source,
  );
  return { service, repo, attendance, source };
}

describe('daily schedule preview and apply', () => {
  it('previews leap day overnight without writing; applies one shift per date', async () => {
    const { service, repo } = setup();
    const preview = await service.preview(scope, selection);
    expect(preview.count).toBe(2);
    expect(preview.excludedDates).toEqual(['2028-02-28']);
    expect(preview.selectedDateList).toEqual(['2028-02-29', '2028-03-01']);
    expect(preview.candidates[0]).not.toHaveProperty('grantId');
    expect(preview.candidates[0]).toMatchObject({
      localStartDate: '2028-02-29',
      startsAt: '2028-02-29T15:00:00.000Z',
      endsAt: '2028-02-29T23:00:00.000Z',
    });
    expect(repo.create).not.toHaveBeenCalled();
    const applied = await service.apply(
      scope,
      selection,
      preview.previewToken,
      'key',
    );
    expect(applied.count).toBe(2);
    expect(repo.create).toHaveBeenCalledTimes(2);
  });

  it('rejects stale source, revoked source and overlaps without partial writes', async () => {
    const { service, repo, source } = setup();
    const preview = await service.preview(scope, selection);
    source.source.resolve.mockResolvedValueOnce({
      ref: employee,
      status: 'active',
      effectiveFrom: '2020-01-01T00:00:00Z',
      effectiveTo: null,
      sourceVersion: 4,
      grantId: 'grant',
      departmentRef: 'dept-1',
    });
    await expect(
      service.apply(scope, selection, preview.previewToken, 'key'),
    ).rejects.toThrow(ConflictException);
    expect(repo.createBatch).not.toHaveBeenCalled();
    source.source.resolve.mockRejectedValue(new ForbiddenException());
    expect((await service.preview(scope, selection)).canApply).toBe(false);
    source.source.resolve.mockReset().mockResolvedValue({
      ref: employee,
      status: 'active',
      effectiveFrom: '2020-01-01T00:00:00Z',
      effectiveTo: null,
      sourceVersion: 3,
      grantId: 'grant',
      departmentRef: 'dept-1',
    });
    repo.existing.mockResolvedValue([
      {
        startsAt: '2028-02-29T16:00:00.000Z',
        endsAt: '2028-03-01T00:00:00.000Z',
        localStartDate: '2028-02-29',
      },
    ]);
    expect((await service.preview(scope, selection)).candidates[0].status).toBe(
      'overlap',
    );
    repo.existing.mockResolvedValue([]);
    repo.blockedPeriod.mockResolvedValue(true);
    expect((await service.preview(scope, selection)).candidates[0].status).toBe(
      'closed_period',
    );
  });

  it('replays the same idempotency key and rejects a changed payload', async () => {
    const { service, repo, source } = setup();
    const preview = await service.preview(scope, selection);
    await service.apply(scope, selection, preview.previewToken, 'key');
    const payload = createHash('sha256')
      .update(
        JSON.stringify({
          selection,
          previewToken: preview.previewToken,
          actor: scope.actorMembershipId,
        }),
      )
      .digest('hex');
    repo.batch.mockResolvedValue({ id: 'batch', payload_fingerprint: payload });
    expect(
      (await service.apply(scope, selection, preview.previewToken, 'key'))
        .replayed,
    ).toBe(true);
    await expect(
      service.apply(scope, selection, 'a'.repeat(64), 'key'),
    ).rejects.toThrow(ConflictException);
    expect(repo.createBatch).toHaveBeenCalledTimes(1);
    source.source.resolve.mockRejectedValue(new ForbiddenException());
    await expect(
      service.apply(scope, selection, preview.previewToken, 'key'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('filters revoked employees while preserving the database page cursor', async () => {
    const { service, repo, source } = setup();
    repo.list.mockResolvedValue({
      items: [{ employeeRef: employee, startsAt: '2028-02-29T15:00:00.000Z' }],
      nextCursor: 'next-page',
    });
    source.source.resolve.mockRejectedValue(new ForbiddenException());
    const page = await service.list(scope, {
      fromDate: '2028-02-01',
      toDate: '2028-02-29',
      limit: 50,
      cursor: null,
      teamId: 'dept-1',
    });
    expect(page).toEqual({ items: [], nextCursor: 'next-page' });
  });

  it('filters schedule rows outside an assigned department without leaking detail/history', async () => {
    const { service, repo, source } = setup();
    repo.list.mockResolvedValue({
      items: [
        {
          id: 'outside',
          employeeRef: employee,
          startsAt: '2028-02-29T15:00:00.000Z',
        },
      ],
      nextCursor: 'next',
    });
    source.source.resolve.mockResolvedValue({
      ref: employee,
      status: 'active',
      effectiveFrom: '2020-01-01T00:00:00Z',
      effectiveTo: null,
      sourceVersion: 3,
      grantId: 'grant',
      departmentRef: 'other-department',
    });
    expect(
      await service.list(scope, {
        fromDate: '2028-02-01',
        toDate: '2028-02-29',
        limit: 50,
        cursor: null,
        teamId: 'dept-1',
      }),
    ).toEqual({ items: [], nextCursor: 'next' });
    repo.detail.mockResolvedValue({
      id: 'outside',
      employeeRef: employee,
      startsAt: '2028-02-29T15:00:00.000Z',
    });
    repo.hasTeamScope.mockResolvedValue(false);
    await expect(service.detail(scope, 'outside')).rejects.toThrow();
    expect(repo.history).not.toHaveBeenCalled();
  });

  it('lets a tenant admin with route permission read the app schedule without team grants', async () => {
    const { service, repo } = setup();
    const shift = {
      id: 'shift-1',
      employeeRef: employee,
      startsAt: '2028-02-29T15:00:00.000Z',
    };
    repo.list.mockResolvedValue({ items: [shift], nextCursor: null });
    repo.detail.mockResolvedValue(shift);
    repo.hasTeamScope.mockResolvedValue(false);
    repo.hasAnyTeamScope.mockResolvedValue(false);
    const adminScope = { ...scope, isTenantAdmin: true };

    expect(await service.teams(adminScope)).toMatchObject({ allTeams: true });
    expect(
      await service.list(adminScope, {
        fromDate: '2028-02-01',
        toDate: '2028-02-29',
        limit: 50,
        cursor: null,
        teamId: 'dept-1',
      }),
    ).toMatchObject({ items: [{ id: 'shift-1' }] });
    expect(await service.detail(adminScope, 'shift-1')).toMatchObject({
      id: 'shift-1',
    });
    expect(repo.hasTeamScope).not.toHaveBeenCalled();
    expect(repo.hasAnyTeamScope).not.toHaveBeenCalled();

    expect(await service.teams(scope)).toMatchObject({ allTeams: false });
    await expect(
      service.list(scope, {
        fromDate: '2028-02-01',
        toDate: '2028-02-29',
        limit: 50,
        cursor: null,
        teamId: 'dept-1',
      }),
    ).rejects.toThrow(ForbiddenException);
    await expect(service.detail(scope, 'shift-1')).rejects.toThrow();
  });

  it('lets an assigned approver read only their employee schedule without a team grant', async () => {
    const { service, repo, source } = setup();
    const shift = {
      id: 'approved-employee-shift',
      employeeRef: employee,
      startsAt: '2028-02-29T15:00:00.000Z',
    };
    repo.list.mockResolvedValue({ items: [shift], nextCursor: null });
    repo.detail.mockResolvedValue(shift);
    repo.hasTeamScope.mockResolvedValue(false);
    repo.hasAnyTeamScope.mockResolvedValue(false);
    source.source.resolve.mockResolvedValue({
      ref: employee,
      status: 'active',
      effectiveFrom: '2020-01-01T00:00:00Z',
      effectiveTo: null,
      sourceVersion: 3,
      grantId: 'grant',
      departmentRef: 'dept-1',
      approverMembershipId: scope.actorMembershipId,
    });

    const query = {
      fromDate: '2028-02-01',
      toDate: '2028-02-29',
      limit: 50,
      cursor: null,
    };
    expect(await service.list(scope, query)).toMatchObject({
      items: [{ id: shift.id }],
    });
    expect(await service.detail(scope, shift.id)).toMatchObject({
      id: shift.id,
    });
    expect(repo.hasTeamScope).not.toHaveBeenCalled();
    expect(repo.history).toHaveBeenCalledWith(scope, shift.id);

    // Removing the approver relationship revokes both views on the next read.
    source.source.resolve.mockResolvedValueOnce({
      ref: employee,
      status: 'active',
      effectiveFrom: '2020-01-01T00:00:00Z',
      effectiveTo: null,
      sourceVersion: 4,
      grantId: 'grant',
      departmentRef: 'dept-1',
      approverMembershipId: null,
    });
    expect(await service.list(scope, query)).toEqual({
      items: [],
      nextCursor: null,
    });
    source.source.resolve.mockResolvedValue({
      ref: employee,
      status: 'active',
      effectiveFrom: '2020-01-01T00:00:00Z',
      effectiveTo: null,
      sourceVersion: 4,
      grantId: 'grant',
      departmentRef: 'dept-1',
      approverMembershipId: null,
    });
    await expect(service.detail(scope, shift.id)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('does not let the approver relation bypass employee sharing or the self endpoint', async () => {
    const { service, repo, source } = setup();
    const shift = {
      id: 'other-employee-shift',
      employeeRef: employee,
      startsAt: '2028-02-29T15:00:00.000Z',
    };
    repo.detail.mockResolvedValue(shift);
    repo.list.mockResolvedValue({ items: [shift], nextCursor: null });
    repo.hasTeamScope.mockResolvedValue(false);
    source.source.resolve.mockResolvedValue({
      ref: { ...employee, tenantId: 'another-tenant' },
      status: 'active',
      effectiveFrom: '2020-01-01T00:00:00Z',
      effectiveTo: null,
      sourceVersion: 3,
      grantId: 'grant',
      departmentRef: 'dept-1',
      approverMembershipId: scope.actorMembershipId,
    });
    expect(
      await service.list(scope, {
        fromDate: '2028-02-01',
        toDate: '2028-02-29',
        limit: 50,
        cursor: null,
      }),
    ).toEqual({ items: [], nextCursor: null });
    await expect(service.detail(scope, shift.id)).rejects.toThrow(
      ForbiddenException,
    );

    source.source.resolve.mockResolvedValue({
      ref: employee,
      status: 'active',
      effectiveFrom: '2020-01-01T00:00:00Z',
      effectiveTo: null,
      sourceVersion: 3,
      grantId: 'grant',
      departmentRef: 'dept-1',
      approverMembershipId: scope.actorMembershipId,
    });
    source.source.selfEmployeeRef.mockResolvedValue({
      ...employee,
      employeeId: 'self',
    });
    await expect(service.detail(scope, shift.id, true)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('returns related requests for the self employee only', async () => {
    const { service, repo } = setup();
    repo.list.mockResolvedValue({
      items: [
        {
          id: 'self-shift',
          employeeRef: employee,
          startsAt: '2028-02-29T15:00:00.000Z',
        },
      ],
      nextCursor: null,
    });
    repo.relatedRequests.mockResolvedValue(
      new Map([
        ['self-shift', [{ id: 'request', type: 'leave', status: 'approved' }]],
      ]),
    );
    expect(
      await service.list(
        scope,
        {
          fromDate: '2028-02-01',
          toDate: '2028-02-29',
          limit: 50,
          cursor: null,
        },
        true,
      ),
    ).toMatchObject({
      items: [{ id: 'self-shift', relatedRequests: [{ id: 'request' }] }],
    });
    expect(repo.relatedRequests).toHaveBeenCalledWith(scope, employee, [
      'self-shift',
    ]);
  });

  it('blocks cancellation with evidence or a confirmed period and requires a version', async () => {
    const { service, repo } = setup();
    repo.detail.mockResolvedValue({
      id: 'shift',
      employeeRef: employee,
      startsAt: '2028-02-29T15:00:00.000Z',
      endsAt: '2028-02-29T23:00:00.000Z',
      lockVersion: 1,
      status: 'active',
    });
    await expect(
      service.cancel(scope, 'shift', 2, 'wrong version'),
    ).rejects.toThrow(ConflictException);
    repo.hasEvidence.mockResolvedValue(true);
    await expect(
      service.cancel(scope, 'shift', 1, 'has punch'),
    ).rejects.toThrow(ConflictException);
    repo.hasEvidence.mockResolvedValue(false);
    repo.blockedPeriod.mockResolvedValue(true);
    await expect(service.cancel(scope, 'shift', 1, 'closed')).rejects.toThrow(
      ConflictException,
    );
    expect(repo.cancel).not.toHaveBeenCalled();
    repo.blockedPeriod.mockResolvedValue(false);
    repo.hasOtherAssignments.mockResolvedValue(true);
    await expect(
      service.cancel(scope, 'shift', 1, 'shared shift'),
    ).rejects.toThrow(ConflictException);
  });

  it('allows a second non-overlapping shift on the same day, but not an overlap', async () => {
    const { service, repo } = setup();
    repo.existing.mockResolvedValue([
      {
        id: 'earlier',
        startsAt: '2028-02-29T06:00:00.000Z',
        endsAt: '2028-02-29T15:00:00.000Z',
        localStartDate: '2028-02-29',
      },
    ]);
    expect((await service.preview(scope, selection)).canApply).toBe(true);
    repo.existing.mockResolvedValue([
      {
        id: 'overlap',
        startsAt: '2028-02-29T16:00:00.000Z',
        endsAt: '2028-02-29T17:00:00.000Z',
        localStartDate: '2028-02-29',
      },
    ]);
    expect((await service.preview(scope, selection)).canApply).toBe(false);
  });

  it('previews an edit and applies it only with the same version and source', async () => {
    const { service, repo, source } = setup();
    repo.detail.mockResolvedValue({
      id: 'shift',
      assignmentId: 'assignment',
      employeeRef: employee,
      localStartDate: '2028-02-29',
      startsAt: '2028-02-29T15:00:00.000Z',
      endsAt: '2028-02-29T23:00:00.000Z',
      lockVersion: 1,
      status: 'active',
      breakSnapshot: null,
    });
    const edit = { startsAt: '21:00', endsAt: '05:00', expectedVersion: 1 };
    const preview = await service.previewEdit(scope, 'shift', edit);
    expect(preview.to).toEqual({
      startsAt: '2028-02-29T14:00:00.000Z',
      endsAt: '2028-02-29T22:00:00.000Z',
    });
    await service.edit(scope, 'shift', {
      ...edit,
      previewToken: preview.previewToken,
      reason: 'Adjust shift',
    });
    expect(repo.edit).toHaveBeenCalledWith(
      scope,
      expect.objectContaining({ id: 'shift' }),
      preview.to,
      'Adjust shift',
      expect.anything(),
    );
    source.source.resolve.mockResolvedValue({
      ref: employee,
      status: 'active',
      effectiveFrom: '2020-01-01T00:00:00Z',
      effectiveTo: null,
      sourceVersion: 4,
      grantId: 'grant',
      departmentRef: 'dept-1',
    });
    await expect(
      service.edit(scope, 'shift', {
        ...edit,
        previewToken: preview.previewToken,
        reason: 'Adjust shift',
      }),
    ).rejects.toThrow(ConflictException);
    repo.hasEvidence.mockResolvedValue(true);
    await expect(service.previewEdit(scope, 'shift', edit)).rejects.toThrow(
      ConflictException,
    );
  });

  it('blocks marked holidays until explicit override and invalidates a changed calendar', async () => {
    const { service, repo } = setup();
    repo.calendars.mockResolvedValue([
      {
        id: 'calendar-v1',
        unitRef: null,
        effectiveFrom: '2028-01-01',
        days: [{ date: '2028-02-29', kind: 'holiday' }],
      },
    ]);
    const blocked = await service.preview(scope, selection);
    expect(blocked.canApply).toBe(false);
    expect(blocked.candidates[0]).toMatchObject({
      status: 'holiday',
      calendarVersionId: 'calendar-v1',
      dayMark: 'holiday',
    });
    const withOverride: DailySelection = {
      ...selection,
      holidayOverrides: [{ date: '2028-02-29', reason: 'On-call' }],
    };
    const preview = await service.preview(scope, withOverride);
    expect(preview.canApply).toBe(true);
    repo.calendars.mockResolvedValue([
      {
        id: 'calendar-v2',
        unitRef: null,
        effectiveFrom: '2028-02-01',
        days: [{ date: '2028-02-29', kind: 'holiday' }],
      },
    ]);
    await expect(
      service.apply(scope, withOverride, preview.previewToken, 'holiday-key'),
    ).rejects.toThrow(ConflictException);
    expect(repo.createBatch).not.toHaveBeenCalled();
  });

  it('applies a holiday exception only to the employee whose unit marks that day', async () => {
    const { service, repo, source } = setup();
    const second = { ...employee, employeeId: 'worker-2' };
    source.source.resolve.mockImplementation(
      ({ employee: ref }: { employee: typeof employee }) => ({
        ref,
        status: 'active',
        effectiveFrom: '2020-01-01T00:00:00Z',
        effectiveTo: null,
        sourceVersion: 3,
        grantId: 'grant',
        departmentRef: ref.employeeId === 'worker-2' ? 'dept-2' : 'dept-1',
      }),
    );
    repo.calendars.mockResolvedValue([
      {
        id: 'unit-calendar',
        unitRef: 'dept-1',
        effectiveFrom: '2028-01-01',
        days: [{ date: '2028-02-29', kind: 'holiday' }],
      },
    ]);
    const preview = await service.preview(scope, {
      ...selection,
      employees: [employee, second],
      holidayOverrides: [{ date: '2028-02-29', reason: 'Cover' }],
    });
    expect(preview.canApply).toBe(true);
    expect(
      preview.candidates.filter(
        (candidate) => candidate.localStartDate === '2028-02-29',
      ),
    ).toMatchObject([
      { holidayOverrideReason: 'Cover', dayMark: 'holiday' },
      { holidayOverrideReason: null, dayMark: null },
    ]);
  });

  it('rejects a team selection outside the source department or assigned scope', async () => {
    const { service, repo } = setup();
    await expect(
      service.preview(scope, { ...selection, teamId: 'wrong-department' }),
    ).rejects.toThrow(ForbiddenException);
    repo.hasTeamScope.mockResolvedValue(false);
    await expect(
      service.preview(scope, { ...selection, teamId: 'dept-1' }),
    ).rejects.toThrow(ForbiddenException);
  });
});
