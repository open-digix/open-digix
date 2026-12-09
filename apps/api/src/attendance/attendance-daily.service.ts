import { createHash } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AttendanceRepository } from './attendance.repository';
import {
  AttendanceDailyRepository,
  type DailyScope,
} from './attendance-daily.repository';
import { EmployeeSourceAdapter } from './attendance.source';
import { scheduleOccurrences } from './attendance.schedule';
import type {
  DailyShift,
  EmployeeProjection,
  EmployeeRef,
} from './attendance.types';
import type { DailySelection } from './attendance-daily.input';

const hash = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail = (code: string, message: string): never => {
  throw new ConflictException({ error: { code, message } });
};

@Injectable()
export class AttendanceDailyService {
  constructor(
    private readonly repo: AttendanceDailyRepository,
    private readonly attendance: AttendanceRepository,
    private readonly source: EmployeeSourceAdapter,
  ) {}

  private async employee(scope: DailyScope, ref: EmployeeRef, at: string) {
    const projection = await this.source.source.resolve({
      targetAppId: scope.applicationId,
      actorMembershipId: scope.actorMembershipId,
      employee: ref,
      at,
    });
    if (
      ref.tenantId !== scope.tenantId ||
      projection.ref.tenantId !== scope.tenantId ||
      projection.ref.sourceAppId !== ref.sourceAppId ||
      projection.ref.employeeId !== ref.employeeId ||
      projection.status !== 'active' ||
      !projection.grantId ||
      projection.sourceVersion < 1 ||
      Date.parse(at) < Date.parse(projection.effectiveFrom) ||
      (projection.effectiveTo !== null &&
        Date.parse(at) >= Date.parse(projection.effectiveTo))
    )
      throw new ForbiddenException({
        error: {
          code: 'EMPLOYEE_UNAVAILABLE',
          message: 'Employee is outside the active share.',
        },
      });
    return projection;
  }

  private async inspect(
    scope: DailyScope,
    selection: DailySelection,
    db?: import('pg').PoolClient,
  ) {
    const template = await this.repo.template(scope, selection.templateId, db);
    if (!template) throw new NotFoundException('Shift template not found.');
    const occurrences = scheduleOccurrences(template, selection);
    const versionId = await this.attendance.publishedVersion(scope);
    if (!versionId)
      throw new NotFoundException('Published app version not found.');
    const fingerprint = hash(template);
    const excludedDates = selection.excludedDates;
    const calendars = await this.repo.calendars(scope, selection.toDate, db);
    const candidates: Array<{
      employeeRef: EmployeeRef;
      localStartDate: string;
      startsAt: string;
      endsAt: string;
      status: 'ready' | 'overlap' | 'unavailable' | 'closed_period' | 'holiday';
      reason: string | null;
      sourceVersion: number | null;
      grantId: string | null;
      calendarVersionId: string | null;
      holidayOverrideReason: string | null;
      dayMark: 'holiday' | 'rest' | null;
    }> = [];
    for (const ref of selection.employees) {
      const existing = await this.repo.existing(
        scope,
        ref,
        occurrences[0].startsAt,
        occurrences.at(-1)!.endsAt,
        db,
      );
      if (existing.length > 1000)
        throw new UnprocessableEntityException(
          'Too many assignments to inspect.',
        );
      for (const occurrence of occurrences) {
        const localStartDate = new Date(
          Date.parse(occurrence.startsAt) + 7 * 3600_000,
        )
          .toISOString()
          .slice(0, 10);
        let projection: EmployeeProjection | null = null;
        let status: (typeof candidates)[number]['status'] = 'ready';
        try {
          projection = await this.employee(scope, ref, occurrence.startsAt);
        } catch (error) {
          if (!(
            error instanceof ForbiddenException ||
            error instanceof NotFoundException
          ))
            throw error;
          status = 'unavailable';
        }
        if (selection.teamId && projection) {
          if (
            projection.departmentRef !== selection.teamId ||
            !(await this.repo.hasTeamScope(
              scope,
              ref.sourceAppId,
              selection.teamId,
              db,
            ))
          )
            throw new ForbiddenException('Employee is outside assigned team.');
        }
        const calendar =
          calendars.find(
            (row) =>
              row.unitRef === (projection?.departmentRef ?? null) &&
              row.unitRef !== null &&
              row.effectiveFrom <= localStartDate,
          ) ??
          calendars.find(
            (row) =>
              row.unitRef === null && row.effectiveFrom <= localStartDate,
          );
        const dayMark =
          calendar?.days.find((row) => row.date === localStartDate)?.kind ??
          null;
        const override = selection.holidayOverrides?.find(
          (row) => row.date === localStartDate,
        );
        if (status === 'ready' && dayMark && !override) status = 'holiday';
        if (
          status === 'ready' &&
          (await this.repo.blockedPeriod(
            scope,
            occurrence.startsAt,
            occurrence.endsAt,
            db,
          ))
        )
          status = 'closed_period';
        if (
          status === 'ready' &&
          existing.some(
            (row) =>
              row.startsAt < occurrence.endsAt &&
              row.endsAt > occurrence.startsAt,
          )
        )
          status = 'overlap';
        candidates.push({
          employeeRef: ref,
          localStartDate,
          ...occurrence,
          status,
          reason: status === 'ready' ? null : status,
          sourceVersion: projection?.sourceVersion ?? null,
          grantId: projection?.grantId ?? null,
          calendarVersionId: calendar?.id ?? null,
          holidayOverrideReason: dayMark ? (override?.reason ?? null) : null,
          dayMark,
        });
      }
    }
    if (
      selection.holidayOverrides?.some(
        (override) =>
          !candidates.some(
            (candidate) =>
              candidate.localStartDate === override.date && candidate.dayMark,
          ),
      )
    )
      throw new UnprocessableEntityException(
        'Holiday exception requires a selected marked day.',
      );
    const previewToken = hash({
      scope: [scope.tenantId, scope.applicationId, scope.actorMembershipId],
      selection,
      versionId,
      fingerprint,
      candidates,
    });
    return {
      previewToken,
      template,
      templateFingerprint: fingerprint,
      versionId,
      selectedDates: candidates.length / selection.employees.length,
      selectedDateList: occurrences.map((row) =>
        new Date(Date.parse(row.startsAt) + 7 * 3600_000)
          .toISOString()
          .slice(0, 10),
      ),
      excludedDates,
      count: candidates.filter((row) => row.status === 'ready').length,
      canApply: candidates.every((row) => row.status === 'ready'),
      candidates,
    };
  }

  async preview(scope: DailyScope, selection: DailySelection) {
    const { candidates, ...review } = await this.inspect(scope, selection);
    return {
      ...review,
      candidates: candidates.map((candidate) => ({
        employeeRef: candidate.employeeRef,
        localStartDate: candidate.localStartDate,
        startsAt: candidate.startsAt,
        endsAt: candidate.endsAt,
        status: candidate.status,
        reason: candidate.reason,
        sourceVersion: candidate.sourceVersion,
        calendarVersionId: candidate.calendarVersionId,
        dayMark: candidate.dayMark,
        holidayOverrideReason: candidate.holidayOverrideReason,
      })),
    };
  }

  async apply(
    scope: DailyScope,
    selection: DailySelection,
    previewToken: string,
    key: string,
  ) {
    const payload = hash({
      selection,
      previewToken,
      actor: scope.actorMembershipId,
    });
    return this.attendance.transaction(async (client) => {
      await this.attendance.lockApp(client, scope);
      const prior = await this.repo.batch(scope, key, client);
      if (prior) {
        if (prior.payload_fingerprint !== payload)
          fail(
            'SCHEDULE_KEY_CONFLICT',
            'Key already used with another payload.',
          );
        const assignments = await this.repo.batchShifts(
          scope,
          prior.id,
          client,
        );
        for (const shift of assignments) await this.readable(scope, shift);
        return {
          batchId: prior.id,
          count: assignments.length,
          assignments,
          replayed: true,
        };
      }
      const review = await this.inspect(scope, selection, client);
      if (review.previewToken !== previewToken)
        fail('SCHEDULE_STALE', 'Preview is stale; preview again.');
      if (!review.canApply)
        fail('SCHEDULE_CONFLICT', 'Schedule contains blocked shifts.');
      const batchId = await this.repo.createBatch(
        scope,
        selection,
        key,
        payload,
        review.templateFingerprint,
        review.versionId,
        client,
      );
      for (const item of review.candidates) {
        await this.repo.create(
          scope,
          {
            batchId,
            templateId: selection.templateId,
            fingerprint: review.templateFingerprint,
            name: review.template.name,
            timeZone: review.template.timeZone,
            breakSnapshot:
              review.template.breakStartsAt && review.template.breakEndsAt
                ? {
                    startsAt: review.template.breakStartsAt,
                    endsAt: review.template.breakEndsAt,
                  }
                : null,
            ref: item.employeeRef,
            sourceVersion: item.sourceVersion!,
            grantId: item.grantId!,
            startsAt: item.startsAt,
            endsAt: item.endsAt,
            localStartDate: item.localStartDate,
            versionId: review.versionId,
            calendarVersionId: item.calendarVersionId,
            holidayOverrideReason: item.holidayOverrideReason,
          },
          client,
        );
      }
      const assignments = await this.repo.batchShifts(scope, batchId, client);
      return {
        batchId,
        count: assignments.length,
        assignments,
        replayed: false,
      };
    });
  }

  private async readable(scope: DailyScope, shift: DailyShift) {
    return this.employee(scope, shift.employeeRef, shift.startsAt);
  }

  private async canReadTeamShift(
    scope: DailyScope,
    shift: DailyShift,
    projection: EmployeeProjection,
  ): Promise<boolean> {
    if (
      scope.isTenantAdmin ||
      projection.approverMembershipId === scope.actorMembershipId
    )
      return true;
    return (
      !!projection.departmentRef &&
      (await this.repo.hasTeamScope(
        scope,
        shift.employeeRef.sourceAppId,
        projection.departmentRef,
      ))
    );
  }

  async createCalendar(
    scope: DailyScope,
    input: {
      effectiveFrom: string;
      unitRef: string | null;
      days: { date: string; kind: 'holiday' | 'rest' }[];
    },
  ) {
    return this.attendance.transaction(async (client) => {
      await this.attendance.lockApp(client, scope);
      return this.repo.createCalendar(scope, input, client);
    });
  }

  async dayMarks(scope: DailyScope, from: string, to: string, teamId: string) {
    if (!(await this.repo.hasAnyTeamScope(scope, teamId)))
      throw new ForbiddenException('Team scope not assigned.');
    const calendars = await this.repo.calendars(scope, to);
    const marks: { date: string; kind: string; calendarVersionId: string }[] =
      [];
    for (
      let date = Date.parse(`${from}T00:00:00Z`);
      date <= Date.parse(`${to}T00:00:00Z`);
      date += 86_400_000
    ) {
      const localDate = new Date(date).toISOString().slice(0, 10);
      const calendar =
        calendars.find(
          (row) => row.unitRef === teamId && row.effectiveFrom <= localDate,
        ) ??
        calendars.find(
          (row) => row.unitRef === null && row.effectiveFrom <= localDate,
        );
      const mark = calendar?.days.find((row) => row.date === localDate);
      if (calendar && mark)
        marks.push({
          date: localDate,
          kind: mark.kind,
          calendarVersionId: calendar.id,
        });
    }
    return { dayMarks: marks };
  }

  async teams(scope: DailyScope) {
    return {
      items: await this.repo.teams(scope),
      allTeams: scope.isTenantAdmin === true,
    };
  }

  async list(
    scope: DailyScope,
    query: {
      fromDate: string;
      toDate: string;
      limit: number;
      cursor: string | null;
      teamId?: string | null;
    },
    self = false,
  ) {
    if (
      !self &&
      !scope.isTenantAdmin &&
      query.teamId &&
      !(await this.repo.hasAnyTeamScope(scope, query.teamId))
    )
      throw new ForbiddenException('Team scope not assigned.');
    const ref = self
      ? await this.source.source.selfEmployeeRef?.({
          tenantId: scope.tenantId,
          targetAppId: scope.applicationId,
          actorMembershipId: scope.actorMembershipId,
        })
      : null;
    if (self && !ref) return { items: [], nextCursor: null };
    const page = await this.repo.list(
      scope,
      query.fromDate,
      query.toDate,
      query.limit,
      query.cursor,
      ref ?? null,
    );
    const items: DailyShift[] = [];
    for (const shift of page.items) {
      try {
        const projection = await this.readable(scope, shift);
        if (
          (self &&
            shift.employeeRef.sourceAppId === ref?.sourceAppId &&
            shift.employeeRef.employeeId === ref?.employeeId) ||
          (!self &&
            (!query.teamId || projection.departmentRef === query.teamId) &&
            (await this.canReadTeamShift(scope, shift, projection)))
        )
          items.push(shift);
      } catch (error) {
        if (!(
          error instanceof ForbiddenException ||
          error instanceof NotFoundException
        ))
          throw error;
      }
    }
    if (self && ref) {
      const requests = await this.repo.relatedRequests(
        scope,
        ref,
        items.map((item) => item.id),
      );
      for (const item of items)
        item.relatedRequests = requests.get(item.id) ?? [];
    }
    return { items, nextCursor: page.nextCursor };
  }

  async detail(scope: DailyScope, id: string, self = false) {
    const shift = await this.repo.detail(scope, id);
    if (!shift) throw new NotFoundException('Daily shift not found.');
    const projection = await this.readable(scope, shift);
    if (self) {
      const ref = await this.source.source.selfEmployeeRef?.({
        tenantId: scope.tenantId,
        targetAppId: scope.applicationId,
        actorMembershipId: scope.actorMembershipId,
      });
      if (
        !ref ||
        ref.sourceAppId !== shift.employeeRef.sourceAppId ||
        ref.employeeId !== shift.employeeRef.employeeId
      )
        throw new NotFoundException('Daily shift not found.');
    }
    if (!self && !(await this.canReadTeamShift(scope, shift, projection)))
      throw new NotFoundException('Daily shift not found.');
    return { ...shift, history: await this.repo.history(scope, id) };
  }

  async cancel(
    scope: DailyScope,
    id: string,
    expectedVersion: number,
    reason: string,
  ) {
    return this.attendance.transaction(async (client) => {
      await this.attendance.lockApp(client, scope);
      const shift = await this.repo.detail(scope, id, client);
      if (!shift) throw new NotFoundException('Daily shift not found.');
      const projection = await this.readable(scope, shift);
      if (
        !projection.departmentRef ||
        !(await this.repo.hasTeamScope(
          scope,
          shift.employeeRef.sourceAppId,
          projection.departmentRef,
          client,
        ))
      )
        throw new NotFoundException('Daily shift not found.');
      if (shift.lockVersion !== expectedVersion || shift.status !== 'active')
        fail('SCHEDULE_VERSION_CONFLICT', 'Daily shift changed.');
      if (await this.repo.hasOtherAssignments(scope, shift, client))
        fail(
          'SCHEDULE_SHARED_SHIFT',
          'A shared legacy shift cannot be cancelled as one employee day.',
        );
      if (
        (await this.repo.blockedPeriod(
          scope,
          shift.startsAt,
          shift.endsAt,
          client,
        )) ||
        (await this.repo.hasEvidence(scope, shift, client))
      )
        fail(
          'SCHEDULE_EVIDENCE_LOCKED',
          'Use the reviewed adjustment process for a shift with evidence or a confirmed period.',
        );
      return this.repo.cancel(scope, shift, reason, client);
    });
  }

  private async inspectEdit(
    scope: DailyScope,
    id: string,
    input: { startsAt: string; endsAt: string; expectedVersion: number },
    db?: import('pg').PoolClient,
  ) {
    const shift = await this.repo.detail(scope, id, db);
    if (!shift) throw new NotFoundException('Daily shift not found.');
    const currentProjection = await this.readable(scope, shift);
    if (
      !currentProjection.departmentRef ||
      !(await this.repo.hasTeamScope(
        scope,
        shift.employeeRef.sourceAppId,
        currentProjection.departmentRef,
        db,
      ))
    )
      throw new NotFoundException('Daily shift not found.');
    if (
      shift.status !== 'active' ||
      shift.lockVersion !== input.expectedVersion
    )
      fail('SCHEDULE_VERSION_CONFLICT', 'Daily shift changed.');
    const [occurrence] = scheduleOccurrences(
      {
        name: 'Edited shift',
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        timeZone: 'Asia/Ho_Chi_Minh',
        breakStartsAt: shift.breakSnapshot?.startsAt,
        breakEndsAt: shift.breakSnapshot?.endsAt,
      },
      {
        fromDate: shift.localStartDate,
        toDate: shift.localStartDate,
        weekdays: [new Date(`${shift.localStartDate}T00:00:00Z`).getUTCDay()],
        excludedDates: [],
      },
    );
    if (
      (await this.repo.hasOtherAssignments(scope, shift, db)) ||
      (await this.repo.hasEvidence(scope, shift, db)) ||
      (await this.repo.blockedPeriod(
        scope,
        shift.startsAt,
        shift.endsAt,
        db,
      )) ||
      (await this.repo.blockedPeriod(
        scope,
        occurrence.startsAt,
        occurrence.endsAt,
        db,
      ))
    )
      fail(
        'SCHEDULE_EVIDENCE_LOCKED',
        'Use an adjustment for a shift with evidence or a closed period.',
      );
    const projection = await this.employee(
      scope,
      shift.employeeRef,
      occurrence.startsAt,
    );
    const existing = await this.repo.existing(
      scope,
      shift.employeeRef,
      occurrence.startsAt,
      occurrence.endsAt,
      db,
    );
    if (
      existing.some(
        (row) =>
          row.id !== id &&
          row.startsAt < occurrence.endsAt &&
          row.endsAt > occurrence.startsAt,
      )
    )
      fail('SCHEDULE_CONFLICT', 'Edited shift overlaps another assignment.');
    const previewToken = hash({
      scope: [scope.tenantId, scope.applicationId, scope.actorMembershipId],
      id,
      shift,
      input,
      occurrence,
      sourceVersion: projection.sourceVersion,
      grantId: projection.grantId,
    });
    return {
      shift,
      occurrence,
      previewToken,
      sourceVersion: projection.sourceVersion,
    };
  }

  async previewEdit(
    scope: DailyScope,
    id: string,
    input: { startsAt: string; endsAt: string; expectedVersion: number },
  ) {
    const { occurrence, previewToken, shift } = await this.inspectEdit(
      scope,
      id,
      input,
    );
    return {
      previewToken,
      dailyShiftId: id,
      expectedVersion: shift.lockVersion,
      from: { startsAt: shift.startsAt, endsAt: shift.endsAt },
      to: occurrence,
      canApply: true,
    };
  }

  async edit(
    scope: DailyScope,
    id: string,
    input: {
      startsAt: string;
      endsAt: string;
      expectedVersion: number;
      previewToken: string;
      reason: string;
    },
  ) {
    return this.attendance.transaction(async (client) => {
      await this.attendance.lockApp(client, scope);
      const { shift, occurrence, previewToken } = await this.inspectEdit(
        scope,
        id,
        {
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          expectedVersion: input.expectedVersion,
        },
        client,
      );
      if (input.previewToken !== previewToken)
        fail('SCHEDULE_STALE', 'Preview is stale; preview again.');
      return this.repo.edit(scope, shift, occurrence, input.reason, client);
    });
  }
}
