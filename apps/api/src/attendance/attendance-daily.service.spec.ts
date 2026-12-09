import { createHash } from 'node:crypto';
import { ConflictException, ForbiddenException } from '@nestjs/common';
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
    detail: jest.fn(),
    history: jest.fn().mockResolvedValue([]),
    hasEvidence: jest.fn().mockResolvedValue(false),
    hasOtherAssignments: jest.fn().mockResolvedValue(false),
    cancel: jest.fn(),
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
    });
    expect(page).toEqual({ items: [], nextCursor: 'next-page' });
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
});
