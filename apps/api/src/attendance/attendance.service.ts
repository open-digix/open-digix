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
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AttendanceRepository } from './attendance.repository';
import { EmployeeSourceAdapter } from './attendance.source';
import {
  assertInterval,
  assertNoOverlappingAssignment,
  assertTimeZone,
  confirmSnapshot,
  instant,
  reconcile,
  sameEmployee,
} from './attendance.logic';
import { attendanceChecksum } from './attendance.checksum';
import {
  VIETNAM_ATTENDANCE_POLICY,
  validateVietnamPeriod,
  vietnamCutoff,
} from './attendance.policy';
import type {
  Assignment,
  EmployeeProjection,
  EmployeeRef,
} from './attendance.types';
import {
  scheduleOccurrences,
  validateShiftTemplate,
  type ShiftTemplateInput,
} from './attendance.schedule';
import { createHash } from 'node:crypto';

interface ActorScope {
  tenantId: string;
  applicationId: string;
  actorMembershipId: string;
}

function conflict(code: string, message: string): never {
  throw new ConflictException({ error: { code, message } });
}

@Injectable()
export class AttendanceService {
  constructor(
    private readonly repository: AttendanceRepository,
    private readonly employees: EmployeeSourceAdapter,
  ) {}

  private async version(scope: ActorScope): Promise<string> {
    const version = await this.repository.publishedVersion(scope);
    if (!version) {
      throw new NotFoundException({
        error: {
          code: 'APP_VERSION_NOT_FOUND',
          message: 'Published app required.',
        },
      });
    }
    return version;
  }

  private async employee(
    scope: ActorScope,
    ref: EmployeeRef,
    at: string,
  ): Promise<EmployeeProjection> {
    if (ref.tenantId !== scope.tenantId) {
      throw new NotFoundException({
        error: { code: 'EMPLOYEE_NOT_FOUND', message: 'Employee not found.' },
      });
    }
    const projection = await this.employees.source.resolve({
      targetAppId: scope.applicationId,
      actorMembershipId: scope.actorMembershipId,
      employee: ref,
      at,
    });
    if (
      projection.ref.tenantId !== scope.tenantId ||
      projection.ref.sourceAppId !== ref.sourceAppId ||
      projection.ref.employeeId !== ref.employeeId ||
      projection.status !== 'active' ||
      instant(at) < instant(projection.effectiveFrom) ||
      (projection.effectiveTo !== null &&
        instant(at) >= instant(projection.effectiveTo))
    ) {
      throw new NotFoundException({
        error: {
          code: 'EMPLOYEE_NOT_ACTIVE',
          message: 'Employee unavailable at this time.',
        },
      });
    }
    return projection;
  }

  async createShift(
    scope: ActorScope,
    input: { name: string; timeZone: string; startsAt: string; endsAt: string },
  ) {
    assertInterval(input.startsAt, input.endsAt);
    assertTimeZone(input.timeZone);
    this.assertSingleShift(input.startsAt, input.endsAt);
    if (!input.name.trim() || input.name.length > 160) {
      throw new UnprocessableEntityException('Invalid shift name.');
    }
    const created = await this.repository.createShift({ ...scope, ...input });
    if (!created) {
      throw new ServiceUnavailableException('Published app version not found.');
    }
    return created;
  }

  async selfEmployeeRef(scope: ActorScope): Promise<EmployeeRef | null> {
    return (
      this.employees.source.selfEmployeeRef?.({
        tenantId: scope.tenantId,
        targetAppId: scope.applicationId,
        actorMembershipId: scope.actorMembershipId,
      }) ?? null
    );
  }

  shifts(scope: ActorScope) {
    return this.repository.shifts(scope);
  }

  templates(scope: ActorScope) {
    return this.repository.templates(scope);
  }

  async createTemplate(scope: ActorScope, input: ShiftTemplateInput) {
    validateShiftTemplate(input);
    const created = await this.repository.createTemplate({
      ...scope,
      ...input,
    });
    if (!created)
      throw new ServiceUnavailableException('Published app version not found.');
    return created;
  }

  async scheduleTemplate(
    scope: ActorScope,
    templateId: string,
    employee: EmployeeRef,
    input: {
      fromDate: string;
      toDate: string;
      weekdays: number[];
      excludedDates: string[];
    },
  ) {
    const template = await this.repository.template(scope, templateId);
    if (!template) throw new NotFoundException('Shift template not found.');
    const occurrences = scheduleOccurrences(template, input);
    const versionId = await this.version(scope);
    return this.repository.transaction(async (client) => {
      await this.repository.lockApp(client, scope);
      const existing = await this.repository.employeeAssignments(
        scope,
        employee,
        occurrences[0].startsAt,
        occurrences.at(-1)!.endsAt,
        client,
      );
      if (existing.length >= 1000) {
        throw new UnprocessableEntityException(
          'Too many assignments to check safely.',
        );
      }
      const created: Assignment[] = [];
      for (const occurrence of occurrences) {
        const projection = await this.employee(
          scope,
          employee,
          occurrence.startsAt,
        );
        if (!projection.grantId || projection.sourceVersion < 1) {
          throw new ForbiddenException('Source grant and version required.');
        }
        assertNoOverlappingAssignment(
          { id: '', shiftId: '', employee, ...occurrence },
          existing,
        );
        const shift = await this.repository.createShift(
          {
            ...scope,
            name: template.name,
            timeZone: template.timeZone,
            templateId,
            templateFingerprint: createHash('sha256')
              .update(JSON.stringify(template))
              .digest('hex'),
            breakSnapshot:
              template.breakStartsAt && template.breakEndsAt
                ? {
                    startsAt: template.breakStartsAt,
                    endsAt: template.breakEndsAt,
                  }
                : null,
            ...occurrence,
          },
          client,
        );
        if (!shift || shift.applicationVersionId !== versionId) {
          conflict(
            'APP_VERSION_CHANGED',
            'Published app version changed during scheduling.',
          );
        }
        const assignment = await this.repository.createAssignment(client, {
          ...scope,
          shift,
          employee,
          sourceVersion: projection.sourceVersion,
          sourceGrantId: projection.grantId,
        });
        existing.push(assignment);
        created.push(assignment);
      }
      return { count: created.length, assignments: created };
    });
  }

  private assertSingleShift(startsAt: string, endsAt: string): void {
    if (instant(endsAt) - instant(startsAt) > 24 * 3_600_000) {
      throw new UnprocessableEntityException({
        error: {
          code: 'SHIFT_TOO_LONG',
          message:
            'A shift lasts at most 24 hours. Use a template to schedule multiple days.',
        },
      });
    }
  }

  assignments(scope: ActorScope, from: string, to: string) {
    assertInterval(from, to);
    return this.repository
      .assignments(scope, from, to)
      .then((rows) => this.filterReadable(scope, rows));
  }

  private async filterReadable<
    T extends { employee: EmployeeRef; startsAt?: string; eventAt?: string },
  >(scope: ActorScope, rows: T[]): Promise<T[]> {
    const allowed: T[] = [];
    for (const row of rows) {
      try {
        await this.employee(
          scope,
          row.employee,
          row.startsAt ?? row.eventAt ?? new Date().toISOString(),
        );
        allowed.push(row);
      } catch (error) {
        if (
          error instanceof NotFoundException ||
          error instanceof ForbiddenException
        ) {
          continue;
        }
        throw error;
      }
    }
    return allowed;
  }

  async assign(scope: ActorScope, shiftId: string, employee: EmployeeRef) {
    const shift = await this.repository.shift(scope, shiftId);
    if (!shift) throw new NotFoundException('Shift not found.');
    this.assertSingleShift(shift.startsAt, shift.endsAt);
    const projection = await this.employee(scope, employee, shift.startsAt);
    if (!projection.grantId || projection.sourceVersion < 1) {
      throw new ForbiddenException('Source grant and version required.');
    }
    return this.repository.transaction(async (client) => {
      await this.repository.lockApp(client, scope);
      const existing = await this.repository.employeeAssignments(
        scope,
        employee,
        shift.startsAt,
        shift.endsAt,
        client,
      );
      if (existing.length >= 1000) {
        throw new UnprocessableEntityException(
          'Too many assignments to check safely.',
        );
      }
      assertNoOverlappingAssignment(
        {
          id: '',
          shiftId,
          employee,
          startsAt: shift.startsAt,
          endsAt: shift.endsAt,
        },
        existing,
      );
      // Recheck the live grant immediately before the write.
      const current = await this.employee(scope, employee, shift.startsAt);
      if (
        current.grantId !== projection.grantId ||
        current.sourceVersion !== projection.sourceVersion
      ) {
        conflict(
          'EMPLOYEE_SOURCE_CHANGED',
          'Employee source changed during assignment.',
        );
      }
      return this.repository.createAssignment(client, {
        ...scope,
        shift,
        employee,
        sourceVersion: projection.sourceVersion,
        sourceGrantId: projection.grantId,
      });
    });
  }

  async events(scope: ActorScope, from: string, to: string) {
    assertInterval(from, to);
    return this.filterReadable(
      scope,
      await this.repository.events(scope, from, to),
    );
  }

  async recordEvent(
    scope: ActorScope,
    input: {
      employee: EmployeeRef;
      kind: 'in' | 'out';
      eventAt: string;
      sourceKey: string;
    },
  ) {
    instant(input.eventAt);
    if (Math.abs(Date.now() - instant(input.eventAt)) > 5 * 60_000) {
      throw new UnprocessableEntityException({
        error: {
          code: 'ATTENDANCE_EVENT_TOO_OLD',
          message:
            'Clock events must be current; use a correction request for late events.',
        },
      });
    }
    const projection = await this.employee(
      scope,
      input.employee,
      input.eventAt,
    );
    if (projection.membershipId !== scope.actorMembershipId) {
      throw new ForbiddenException({
        error: {
          code: 'ATTENDANCE_SELF_ONLY',
          message: 'Can only record own events.',
        },
      });
    }
    const versionId = await this.version(scope);
    return this.repository.transaction(async (client) => {
      await this.repository.lockApp(client, scope);
      const prior = await this.repository.findEventKey(
        client,
        scope,
        'web',
        input.sourceKey,
      );
      if (prior) {
        if (
          prior.source_application_id !== input.employee.sourceAppId ||
          prior.employee_id !== input.employee.employeeId ||
          prior.kind !== input.kind ||
          prior.event_at.getTime() !== instant(input.eventAt)
        ) {
          conflict(
            'EVENT_KEY_CONFLICT',
            'Idempotency key has different payload.',
          );
        }
        return {
          id: prior.id,
          employee: input.employee,
          kind: prior.kind,
          source: prior.source,
          eventAt: prior.event_at.toISOString(),
          receivedAt: prior.received_at.toISOString(),
        };
      }
      await this.employee(scope, input.employee, input.eventAt);
      return this.repository.createEvent(client, {
        ...scope,
        ...input,
        versionId,
        source: 'web',
      });
    });
  }

  async createRequest(
    scope: ActorScope,
    input: {
      employee: EmployeeRef;
      type: 'correction' | 'leave' | 'overtime';
      startsAt: string;
      endsAt: string;
      reason: string;
    },
  ) {
    assertInterval(input.startsAt, input.endsAt);
    const projection = await this.employee(
      scope,
      input.employee,
      input.startsAt,
    );
    if (projection.membershipId !== scope.actorMembershipId) {
      throw new ForbiddenException('Can only request for yourself.');
    }
    const approverMembershipId = projection.approverMembershipId;
    if (
      !approverMembershipId ||
      approverMembershipId === scope.actorMembershipId
    ) {
      throw new UnprocessableEntityException(
        'A separate approver must be assigned.',
      );
    }
    if (!input.reason.trim() || input.reason.length > 1000) {
      throw new UnprocessableEntityException('Reason is required.');
    }
    const versionId = await this.version(scope);
    return this.repository.transaction(async (client) => {
      await this.repository.lockApp(client, scope);
      const current = await this.employee(
        scope,
        input.employee,
        input.startsAt,
      );
      if (current.approverMembershipId !== approverMembershipId) {
        conflict(
          'EMPLOYEE_SOURCE_CHANGED',
          'Approver changed during request creation.',
        );
      }
      return this.repository.createRequest(
        {
          ...scope,
          ...input,
          versionId,
          approverMembershipId,
        },
        client,
      );
    });
  }

  requests(scope: ActorScope, from: string, to: string) {
    assertInterval(from, to);
    return this.repository.requests(scope, from, to).then((rows) =>
      this.filterReadable(
        scope,
        rows.filter(
          (row) =>
            row.createdByMembershipId === scope.actorMembershipId ||
            row.approverMembershipId === scope.actorMembershipId,
        ),
      ),
    );
  }

  async approvalInbox(scope: ActorScope) {
    return this.filterReadable(
      scope,
      await this.repository.approvalInbox(scope, scope.actorMembershipId),
    );
  }

  async transitionRequest(
    scope: ActorScope,
    input: {
      id: string;
      expectedVersion: number;
      action: 'submit' | 'approve' | 'reject';
      reason?: string;
    },
  ) {
    const current = await this.repository.getRequest(scope, input.id);
    if (!current) throw new NotFoundException('Request not found.');
    await this.employee(scope, current.employee, current.startsAt);
    const decision = input.action !== 'submit';
    if (
      input.action === 'reject' &&
      (!input.reason?.trim() || input.reason.trim().length < 3)
    ) {
      throw new UnprocessableEntityException('A rejection reason is required.');
    }
    if (
      (decision && current.createdByMembershipId === scope.actorMembershipId) ||
      (decision && current.approverMembershipId !== scope.actorMembershipId) ||
      (!decision && current.createdByMembershipId !== scope.actorMembershipId)
    ) {
      throw new ForbiddenException(
        'Request actor is not allowed to perform this action.',
      );
    }
    const changed = await this.repository.transaction(async (client) => {
      await this.repository.lockApp(client, scope);
      return this.repository.transitionRequest(
        {
          ...scope,
          id: input.id,
          expectedVersion: input.expectedVersion,
          from: decision ? 'submitted' : 'draft',
          to:
            input.action === 'submit'
              ? 'submitted'
              : input.action === 'approve'
                ? 'approved'
                : 'rejected',
          decision,
          reason: input.reason?.trim() ?? null,
        },
        client,
      );
    });
    if (!changed) {
      conflict('REQUEST_VERSION_CONFLICT', 'Request state or version changed.');
    }
    return changed;
  }

  async createPeriod(
    scope: ActorScope,
    input: {
      startsAt: string;
      endsAt: string;
      timeZone: string;
      ruleVersion: string;
      lateGraceMinutes?: number;
    },
  ) {
    assertInterval(input.startsAt, input.endsAt);
    assertTimeZone(input.timeZone);
    validateVietnamPeriod(input);
    if (!input.ruleVersion.trim() || input.ruleVersion.length > 80) {
      throw new UnprocessableEntityException(
        'A reviewed rule version is required.',
      );
    }
    const grace =
      input.lateGraceMinutes ??
      (input.ruleVersion === VIETNAM_ATTENDANCE_POLICY.version
        ? VIETNAM_ATTENDANCE_POLICY.lateGraceMinutes
        : 0);
    if (!Number.isSafeInteger(grace) || grace < 0) {
      throw new UnprocessableEntityException(
        'lateGraceMinutes must be a non-negative integer.',
      );
    }
    if (
      input.ruleVersion === VIETNAM_ATTENDANCE_POLICY.version &&
      grace !== VIETNAM_ATTENDANCE_POLICY.lateGraceMinutes
    ) {
      throw new UnprocessableEntityException(
        'This published rule version has a fixed grace threshold.',
      );
    }
    const versionId = await this.version(scope);
    const row = await this.repository.transaction(async (client) => {
      await this.repository.lockApp(client, scope);
      const existing = await this.repository.ruleGrace(
        scope,
        input.ruleVersion,
        client,
      );
      if (existing !== null && existing !== grace) {
        conflict(
          'RULE_VERSION_CONFLICT',
          'A rule version already uses a different grace threshold.',
        );
      }
      return this.repository.createPeriod(
        { ...scope, ...input, lateGraceMinutes: grace, versionId },
        client,
      );
    });
    return {
      id: row.id,
      startsAt: row.starts_at.toISOString(),
      endsAt: row.ends_at.toISOString(),
      ruleVersion: row.rule_version,
      lateGraceMinutes: grace,
    };
  }

  periods(scope: ActorScope) {
    return this.repository.periods(scope);
  }

  policy() {
    return VIETNAM_ATTENDANCE_POLICY;
  }

  async reviewPeriod(scope: ActorScope, id: string) {
    const period = await this.repository.period(scope, id);
    if (!period) throw new NotFoundException('Period not found.');
    const from = period.starts_at.toISOString();
    const to = period.ends_at.toISOString();
    const { assignments, events, requests } = await this.periodSources(
      scope,
      from,
      to,
    );
    this.assertAssignmentsWithinPeriod(assignments, from, to);
    await this.requireSources(scope, assignments, events, requests);
    return reconcile(
      assignments,
      events,
      requests,
      period.late_grace_minutes ?? 0,
    );
  }

  async confirmPeriod(scope: ActorScope, id: string) {
    return this.repository.transaction(async (client) => {
      await this.repository.lockApp(client, scope);
      const period = await this.repository.period(scope, id, client);
      if (!period) throw new NotFoundException('Period not found.');
      if (
        period.rule_version === VIETNAM_ATTENDANCE_POLICY.version &&
        Date.now() < vietnamCutoff(period.ends_at.toISOString()).getTime()
      ) {
        conflict(
          'PERIOD_CUTOFF_PENDING',
          'The attendance cutoff has not passed.',
        );
      }
      const previous = await this.repository.latestSnapshot(client, scope, id);
      const from = period.starts_at.toISOString();
      const to = period.ends_at.toISOString();
      const { assignments, events, requests } = await this.periodSources(
        scope,
        from,
        to,
        client,
      );
      this.assertAssignmentsWithinPeriod(assignments, from, to);
      if (assignments.some((item) => instant(item.endsAt) > Date.now())) {
        conflict(
          'PERIOD_SHIFT_PENDING',
          'A shift in this period has not ended.',
        );
      }
      // A source revoke or employee status change must block *new* confirmations.
      await this.requireSources(scope, assignments, events, requests);
      const { snapshot, checksum } = confirmSnapshot(
        id,
        (previous?.revision ?? 0) + 1,
        period.rule_version,
        assignments,
        events,
        requests,
        period.late_grace_minutes ?? 0,
      );
      if (previous) {
        const unchanged = confirmSnapshot(
          id,
          previous.revision,
          period.rule_version,
          assignments,
          events,
          requests,
          period.late_grace_minutes ?? 0,
        );
        if (unchanged.checksum === previous.checksum) {
          return {
            revision: previous.revision,
            checksum: previous.checksum,
            snapshot: previous.snapshot,
          };
        }
        // A late source requires explicit reconciliation, not silent replacement.
        conflict(
          'PERIOD_ALREADY_CONFIRMED',
          'Late changes require a reviewed reconciliation.',
        );
      }
      const saved = await this.repository.saveSnapshot(client, {
        ...scope,
        period,
        snapshot,
        checksum,
      });
      return { ...saved, snapshot };
    });
  }

  async reconcilePeriod(
    scope: ActorScope,
    id: string,
    input: { expectedRevision: number; reason: string },
  ) {
    if (
      !input.reason.trim() ||
      input.reason.trim().length < 10 ||
      input.reason.length > 1000
    ) {
      throw new UnprocessableEntityException(
        'A reconciliation reason of at least 10 characters is required.',
      );
    }
    return this.repository.transaction(async (client) => {
      await this.repository.lockApp(client, scope);
      const period = await this.repository.period(scope, id, client);
      if (!period) throw new NotFoundException('Period not found.');
      const previous = await this.repository.latestSnapshot(client, scope, id);
      if (!previous || previous.revision !== input.expectedRevision) {
        conflict(
          'SNAPSHOT_VERSION_CONFLICT',
          'Expected confirmed revision does not match.',
        );
      }
      const from = period.starts_at.toISOString();
      const to = period.ends_at.toISOString();
      const { assignments, events, requests } = await this.periodSources(
        scope,
        from,
        to,
        client,
      );
      this.assertAssignmentsWithinPeriod(assignments, from, to);
      await this.requireSources(scope, assignments, events, requests);
      const { snapshot, checksum } = confirmSnapshot(
        id,
        previous.revision + 1,
        period.rule_version,
        assignments,
        events,
        requests,
        period.late_grace_minutes ?? 0,
      );
      const oldShape = { ...snapshot, revision: previous.revision };
      const oldHash = attendanceChecksum(oldShape);
      if (oldHash === previous.checksum) {
        conflict(
          'NO_ATTENDANCE_CHANGE',
          'Nothing changed since the previous confirmation.',
        );
      }
      const saved = await this.repository.saveSnapshot(client, {
        ...scope,
        period,
        snapshot,
        checksum,
        previousSnapshotId: previous.id,
        reconciliationReason: input.reason.trim(),
      });
      return { ...saved, snapshot };
    });
  }

  private async periodSources(
    scope: ActorScope,
    from: string,
    to: string,
    client?: import('pg').PoolClient,
  ) {
    const [assignments, prior] = await Promise.all([
      this.repository.periodAssignments(scope, from, to, client),
      this.repository.priorPeriodAssignments(scope, from, client),
    ]);
    this.assertCompleteSourceSet(assignments.length, 0, 0);
    this.assertCompleteSourceSet(prior.length, 0, 0);
    if (
      prior.some(
        (item) =>
          instant(item.endsAt) - instant(item.startsAt) > 24 * 3_600_000,
      )
    ) {
      throw new UnprocessableEntityException({
        error: {
          code: 'SHIFT_TOO_LONG',
          message: 'A legacy multi-day shift crosses the period boundary.',
        },
      });
    }
    // The period owns shifts by their start. Extend the source window only as
    // far as its last shift ends; never assign next month's unrelated punches
    // to this period.
    const sourceTo = assignments.reduce(
      (latest, item) =>
        instant(item.endsAt) > instant(latest) ? item.endsAt : latest,
      to,
    );
    const [allEvents, allRequests] = await Promise.all([
      this.repository.events(scope, from, sourceTo, client),
      this.repository.requests(scope, from, sourceTo, client),
    ]);
    this.assertCompleteSourceSet(
      assignments.length,
      allEvents.length,
      allRequests.length,
    );
    const belongs =
      (item: { employee: EmployeeRef }, at: number, kind?: 'in' | 'out') =>
      (shift: Assignment) =>
        sameEmployee(item.employee, shift.employee) &&
        at >= instant(shift.startsAt) &&
        (at < instant(shift.endsAt) ||
          (kind === 'out' && at === instant(shift.endsAt)));
    const events = allEvents.filter((event) => {
      const at = instant(event.eventAt);
      const match = belongs(event, at, event.kind);
      return (
        assignments.some(match) || (at < instant(to) && !prior.some(match))
      );
    });
    const requests = allRequests.filter((request) => {
      const matches = (shift: Assignment) =>
        sameEmployee(request.employee, shift.employee) &&
        instant(request.startsAt) < instant(shift.endsAt) &&
        instant(request.endsAt) > instant(shift.startsAt);
      return (
        assignments.some(matches) ||
        (instant(request.startsAt) < instant(to) && !prior.some(matches))
      );
    });
    return { assignments, events, requests };
  }

  private assertCompleteSourceSet(
    assignments: number,
    events: number,
    requests: number,
  ): void {
    if (assignments >= 1000 || events >= 5000 || requests >= 1000) {
      throw new UnprocessableEntityException({
        error: {
          code: 'ATTENDANCE_SOURCE_LIMIT',
          message:
            'Period is too large to confirm safely; split or paginate sources.',
        },
      });
    }
  }

  private assertAssignmentsWithinPeriod(
    assignments: Array<{ startsAt: string; endsAt: string }>,
    from: string,
    to: string,
  ): void {
    if (
      assignments.some(
        (assignment) =>
          instant(assignment.endsAt) - instant(assignment.startsAt) >
          24 * 3_600_000,
      )
    ) {
      throw new UnprocessableEntityException({
        error: {
          code: 'SHIFT_TOO_LONG',
          message:
            'A legacy multi-day shift cannot be reconciled as a single workday.',
        },
      });
    }
    if (
      assignments.some(
        (assignment) =>
          instant(assignment.startsAt) < instant(from) ||
          instant(assignment.startsAt) >= instant(to),
      )
    ) {
      throw new UnprocessableEntityException({
        error: {
          code: 'ASSIGNMENT_CROSSES_PERIOD',
          message: 'A shift must start inside its assigned period.',
        },
      });
    }
  }

  private async requireSources(
    scope: ActorScope,
    assignments: Array<{ employee: EmployeeRef; startsAt: string }>,
    events: Array<{ employee: EmployeeRef; eventAt: string }>,
    requests: Array<{ employee: EmployeeRef; startsAt: string }>,
  ): Promise<void> {
    for (const source of [...assignments, ...events, ...requests]) {
      await this.employee(
        scope,
        source.employee,
        'eventAt' in source ? source.eventAt : source.startsAt,
      );
    }
  }
}
