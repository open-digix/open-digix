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
import type { PoolClient } from 'pg';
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
  AttendanceAdjustment,
  AttendanceEvent,
  AttendanceException,
  AttendanceRequest,
  EmployeeProjection,
  EmployeeRef,
  SnapshotLine,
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

  async eventPage(
    scope: ActorScope,
    input: {
      from: string;
      to: string;
      limit: number;
      cursor: { eventAt: string; id: string } | null;
      source?: AttendanceEvent['source'];
      employee?: { sourceAppId: string; employeeId: string };
    },
    self = false,
  ) {
    const employee = self
      ? await this.selfEmployeeRef(scope)
      : input.employee
        ? { tenantId: scope.tenantId, ...input.employee }
        : null;
    if (self && !employee) return { items: [], nextCursor: null };
    if (employee) {
      // A revoked or unreadable employee must fail, not look like 0 events.
      await this.employee(scope, employee, new Date().toISOString());
    }
    const { employee: _requested, ...range } = input;
    void _requested;
    const page = await this.repository.eventPage(scope, {
      ...range,
      ...(employee ? { employee } : {}),
    });
    return {
      items: employee
        ? page.items.filter(
            (event) =>
              event.employee.tenantId === employee.tenantId &&
              event.employee.sourceAppId === employee.sourceAppId &&
              event.employee.employeeId === employee.employeeId,
          )
        : await this.filterReadable(scope, page.items),
      nextCursor: page.nextCursor,
    };
  }

  async eventDetail(scope: ActorScope, id: string, self = false) {
    const event = await this.repository.getEvent(scope, id);
    if (!event) throw new NotFoundException('Event not found.');
    if (self) {
      const employee = await this.selfEmployeeRef(scope);
      if (
        !employee ||
        employee.tenantId !== event.employee.tenantId ||
        employee.sourceAppId !== event.employee.sourceAppId ||
        employee.employeeId !== event.employee.employeeId
      ) {
        throw new NotFoundException('Event not found.');
      }
    }
    await this.employee(scope, event.employee, event.eventAt);
    const at = instant(event.eventAt);
    const relatedShifts = await this.repository.employeeAssignments(
      scope,
      event.employee,
      new Date(at - 1).toISOString(),
      new Date(at + 1).toISOString(),
    );
    if (relatedShifts.length >= 1000) {
      throw new UnprocessableEntityException(
        'Too many related shifts to show safely.',
      );
    }
    return {
      ...event,
      relatedShifts: relatedShifts.filter(
        (shift) =>
          (at >= instant(shift.startsAt) && at < instant(shift.endsAt)) ||
          (event.kind === 'out' && at === instant(shift.endsAt)),
      ),
    };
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
          sourceKey: prior.source_key,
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

  async requestPage(
    scope: ActorScope,
    input: {
      from: string;
      to: string;
      limit: number;
      cursor: { startsAt: string; id: string } | null;
      status?: AttendanceRequest['status'];
      type?: AttendanceRequest['type'];
    },
  ) {
    const page = await this.repository.requestPage(
      scope,
      scope.actorMembershipId,
      input,
    );
    return {
      items: await this.filterReadable(
        scope,
        page.items.filter(
          (request) =>
            request.createdByMembershipId === scope.actorMembershipId ||
            request.approverMembershipId === scope.actorMembershipId,
        ),
      ),
      nextCursor: page.nextCursor,
    };
  }

  async approvalInbox(scope: ActorScope) {
    return this.filterReadable(
      scope,
      await this.repository.approvalInbox(scope, scope.actorMembershipId),
    );
  }

  async requestDetail(scope: ActorScope, id: string) {
    const request = await this.repository.getRequest(scope, id);
    if (
      !request ||
      (request.createdByMembershipId !== scope.actorMembershipId &&
        request.approverMembershipId !== scope.actorMembershipId)
    ) {
      throw new NotFoundException('Request not found.');
    }
    await this.employee(scope, request.employee, request.startsAt);
    const relatedShifts = await this.repository.employeeAssignments(
      scope,
      request.employee,
      request.startsAt,
      request.endsAt,
    );
    if (relatedShifts.length >= 1000) {
      throw new UnprocessableEntityException(
        'Too many related shifts to show safely.',
      );
    }
    return {
      ...request,
      history: await this.repository.requestHistory(scope, id),
      relatedShifts,
      adjustments: await this.repository.requestAdjustments(scope, id),
    };
  }

  async createAdjustment(
    scope: ActorScope,
    requestId: string,
    input: {
      expectedVersion: number;
      assignmentId: string;
      kind: AttendanceAdjustment['kind'];
      eventAt: string;
      evidence: string;
      reason: string;
    },
  ) {
    const at = instant(input.eventAt);
    if (
      input.evidence.trim().length < 10 ||
      input.evidence.length > 1000 ||
      input.reason.trim().length < 10 ||
      input.reason.length > 1000
    ) {
      throw new UnprocessableEntityException(
        'Adjustment evidence and reason must each have 10–1000 characters.',
      );
    }
    return this.repository.transaction(async (client) => {
      await this.repository.lockApp(client, scope);
      const request = await this.repository.getRequest(
        scope,
        requestId,
        client,
      );
      if (!request) throw new NotFoundException('Request not found.');
      if (
        request.createdByMembershipId === scope.actorMembershipId ||
        request.approverMembershipId !== scope.actorMembershipId ||
        request.approvedByMembershipId !== scope.actorMembershipId
      ) {
        throw new ForbiddenException('Only the assigned approver can adjust.');
      }
      if (request.type !== 'correction' || request.status !== 'approved') {
        conflict(
          'CORRECTION_NOT_APPROVED',
          'An approved correction is required.',
        );
      }
      if (request.lockVersion !== input.expectedVersion) {
        conflict('REQUEST_VERSION_CONFLICT', 'Request version changed.');
      }
      if (at < instant(request.startsAt) || at > instant(request.endsAt)) {
        throw new UnprocessableEntityException(
          'Adjustment time must be within the approved request interval.',
        );
      }
      await this.employee(scope, request.employee, input.eventAt);
      const assignments = await this.repository.employeeAssignments(
        scope,
        request.employee,
        new Date(at - 1).toISOString(),
        new Date(at + 1).toISOString(),
        client,
      );
      if (assignments.length >= 1000) {
        throw new UnprocessableEntityException('Too many related shifts.');
      }
      if (
        !assignments.some(
          (assignment) =>
            assignment.id === input.assignmentId &&
            at >= instant(assignment.startsAt) &&
            (at < instant(assignment.endsAt) ||
              (input.kind === 'out' && at === instant(assignment.endsAt))),
        )
      ) {
        throw new UnprocessableEntityException(
          'Adjustment must match an active assigned shift.',
        );
      }
      const existing = await this.repository.adjustmentForRequest(
        client,
        scope,
        requestId,
        input.kind,
      );
      if (existing) {
        if (
          existing.assignmentId === input.assignmentId &&
          instant(existing.eventAt) === at &&
          existing.requestVersion === input.expectedVersion &&
          existing.evidence === input.evidence &&
          existing.reason === input.reason
        )
          return existing;
        conflict('ADJUSTMENT_EXISTS', 'A different adjustment already exists.');
      }
      const created = await this.repository.createAdjustment(client, {
        ...scope,
        requestId,
        requestVersion: input.expectedVersion,
        assignmentId: input.assignmentId,
        kind: input.kind,
        eventAt: input.eventAt,
        evidence: input.evidence,
        reason: input.reason,
      });
      if (!created) conflict('REQUEST_VERSION_CONFLICT', 'Request changed.');
      return created;
    });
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
    const {
      assignments,
      events,
      sourceEvents,
      requests,
      adjustments,
      excludedEvents,
    } = await this.periodSources(scope, period);
    const result = reconcile(
      assignments,
      events,
      requests,
      period.late_grace_minutes ?? 0,
      adjustments,
    );
    return {
      ...result,
      exceptions: result.exceptions.map((issue) => ({
        ...issue,
        ...(issue.eventId
          ? { event: sourceEvents.find((item) => item.id === issue.eventId) }
          : {}),
      })),
      excludedEvents,
      summary: {
        lineCount: result.lines.length,
        observedMinutes: result.lines.reduce(
          (total, line) => total + line.observedMinutes,
          0,
        ),
        adjustedMinutes: adjustments.length
          ? result.lines.reduce(
              (total, line) =>
                total + (line.adjustedMinutes ?? line.observedMinutes),
              0,
            )
          : null,
        exceptionCount: result.exceptions.length,
        ruleVersion: period.rule_version,
        // Per-employee totals come from the same complete line set as the
        // period totals above, never from a timesheet page.
        employees: employeeTotals(
          result.lines,
          result.exceptions,
          adjustments.length > 0,
        ),
        // No payable/workday amount is inferred from observed minutes.
      },
    };
  }

  async decideUnscheduledEvent(
    scope: ActorScope,
    periodId: string,
    eventId: string,
    action: 'exclude' | 'restore',
    reason: string,
  ) {
    return this.repository.transaction(async (client) => {
      await this.repository.lockApp(client, scope);
      const period = await this.repository.period(scope, periodId, client);
      if (!period) throw new NotFoundException('Period not found.');
      const sources = await this.periodSources(scope, period, client);
      const event = await this.repository.getEvent(scope, eventId, client);
      if (!event || !sources.sourceEvents.some((item) => item.id === eventId)) {
        throw new NotFoundException('Event not found in this period.');
      }
      const excluded = sources.excludedEvents.some(
        (item) => item.event.id === eventId,
      );
      if (action === 'exclude') {
        if (excluded)
          conflict('EVENT_ALREADY_EXCLUDED', 'Event already excluded.');
        const issues = reconcile(sources.assignments, [event], []).exceptions;
        if (
          !issues.some(
            (item) => item.code === 'UNSCHEDULED' && item.eventId === eventId,
          )
        ) {
          conflict(
            'EVENT_IS_SCHEDULED',
            'Only an unscheduled event may be excluded.',
          );
        }
      } else if (!excluded) {
        conflict('EVENT_NOT_EXCLUDED', 'Event is not excluded.');
      }
      await this.repository.recordEventDecision(
        scope,
        eventId,
        action,
        reason,
        client,
      );
      return { eventId, action };
    });
  }

  async timesheetPage(
    scope: ActorScope,
    id: string,
    input: { limit: number; offset: number },
  ) {
    const period = await this.repository.period(scope, id);
    if (!period) throw new NotFoundException('Period not found.');
    const page = await this.repository.periodAssignmentPage(
      scope,
      period.starts_at.toISOString(),
      period.ends_at.toISOString(),
      input.limit,
      input.offset,
    );
    this.assertAssignmentsWithinPeriod(
      page.items,
      period.starts_at.toISOString(),
      period.ends_at.toISOString(),
    );
    const items = await Promise.all(
      page.items.map((assignment) =>
        this.timesheetRow(scope, assignment, period.late_grace_minutes ?? 0),
      ),
    );
    return {
      items,
      nextOffset: page.hasMore ? input.offset + items.length : null,
      ruleVersion: period.rule_version,
      sourceComplete: true,
    };
  }

  /**
   * Employee × local-day matrix. Pages employees (not shifts) so each row
   * holds every shift of that employee in the period; a source limit or
   * revoked share rejects the page instead of showing empty cells.
   */
  async timesheetMatrix(
    scope: ActorScope,
    id: string,
    input: { limit: number; offset: number },
  ) {
    const period = await this.repository.period(scope, id);
    if (!period) throw new NotFoundException('Period not found.');
    const from = period.starts_at.toISOString();
    const to = period.ends_at.toISOString();
    const page = await this.repository.periodEmployeePage(
      scope,
      from,
      to,
      input.limit,
      input.offset,
    );
    const days = localDays(from, to, period.time_zone);
    const prior = await this.repository.priorPeriodAssignments(scope, from);
    this.assertCompleteSourceSet(prior.length, 0, 0);
    const rows = await Promise.all(
      page.items.map(async (employee) => {
        const assignments = await this.repository.periodAssignments(
          scope,
          from,
          to,
          undefined,
          employee,
        );
        this.assertCompleteSourceSet(assignments.length, 0, 0);
        this.assertAssignmentsWithinPeriod(assignments, from, to);
        if (!assignments.length) {
          conflict(
            'PERIOD_SOURCES_CHANGED',
            'Matrix source changed; reload period.',
          );
        }
        const lines = await Promise.all(
          assignments.map((assignment) =>
            this.timesheetRow(
              scope,
              assignment,
              period.late_grace_minutes ?? 0,
            ),
          ),
        );
        const cells = days.map((date) => {
          const shifts = lines.filter(
            ({ assignment }) =>
              (assignment.localStartDate ??
                localDate(assignment.startsAt, period.time_zone)) === date,
          );
          return {
            date,
            status: !shifts.length
              ? ('no_shift' as const)
              : shifts.some((item) => item.exceptions.length)
                ? ('exception' as const)
                : ('ok' as const),
            shifts,
          };
        });
        // Punches outside every shift are review exceptions too; count them
        // so a matrix row agrees with the per-employee review summary.
        const punches = await this.repository.eventPage(scope, {
          from,
          to,
          limit: 1000,
          cursor: null,
          employee,
        });
        if (punches.nextCursor) this.assertCompleteSourceSet(0, 5000, 0);
        // Punches of a previous period's night shift belong to that period.
        const ownPunches = punches.items.filter(
          (item) =>
            !prior.some(
              belongsToShift(item.employee, instant(item.eventAt), item.kind),
            ),
        );
        const decisions = await this.repository.eventDecisions(
          scope,
          ownPunches.map((item) => item.id),
        );
        const excludedIds = new Set(
          decisions
            .filter((item) => item.action === 'exclude')
            .map((item) => item.eventId),
        );
        const unscheduledEventCount = reconcile(
          assignments,
          ownPunches.filter((item) => !excludedIds.has(item.id)),
          [],
        ).exceptions.filter((item) => item.code === 'UNSCHEDULED').length;
        const hasAdjustments = lines.some(
          (item) => item.line.adjustedMinutes !== undefined,
        );
        return {
          employee,
          cells,
          totals: {
            shiftCount: lines.length,
            observedMinutes: lines.reduce(
              (total, item) => total + item.line.observedMinutes,
              0,
            ),
            adjustedMinutes: hasAdjustments
              ? lines.reduce(
                  (total, item) =>
                    total +
                    (item.line.adjustedMinutes ?? item.line.observedMinutes),
                  0,
                )
              : null,
            exceptionCount:
              lines.reduce((total, item) => total + item.exceptions.length, 0) +
              unscheduledEventCount,
            unscheduledEventCount,
          },
        };
      }),
    );
    return {
      days,
      rows,
      nextOffset: page.hasMore ? input.offset + rows.length : null,
      ruleVersion: period.rule_version,
      timeZone: period.time_zone,
      sourceComplete: true,
    };
  }

  private async timesheetRow(
    scope: ActorScope,
    assignment: Assignment,
    graceMinutes: number,
  ) {
    const sources = await this.repository.assignmentEvidence(scope, assignment);
    if (!sources.complete) this.assertCompleteSourceSet(1000, 0, 0);
    await this.requireSources(
      scope,
      [assignment],
      [...sources.events, ...sources.adjustments],
      sources.requests,
    );
    const decisions = await this.repository.eventDecisions(
      scope,
      sources.events.map((item) => item.id),
    );
    const excludedIds = new Set(
      decisions
        .filter((item) => item.action === 'exclude')
        .map((item) => item.eventId),
    );
    const review = reconcile(
      [assignment],
      sources.events.filter((item) => !excludedIds.has(item.id)),
      sources.requests,
      graceMinutes,
      sources.adjustments,
    );
    const ids = new Set(review.lines[0]?.adjustmentIds ?? []);
    return {
      assignment,
      line: review.lines[0],
      exceptions: review.exceptions,
      // Reviewers see adjustment evidence inline; the employee share was
      // checked by requireSources above.
      adjustments: sources.adjustments.filter((item) => ids.has(item.id)),
    };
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
      const { assignments, events, requests, adjustments, excludedEvents } =
        await this.periodSources(scope, period, client);
      if (assignments.some((item) => instant(item.endsAt) > Date.now())) {
        conflict(
          'PERIOD_SHIFT_PENDING',
          'A shift in this period has not ended.',
        );
      }
      const { snapshot, checksum } = confirmSnapshot(
        id,
        (previous?.revision ?? 0) + 1,
        period.rule_version,
        assignments,
        events,
        requests,
        period.late_grace_minutes ?? 0,
        adjustments,
        excludedEvents.map((item) => item.event.id),
        excludedEvents.map((item) => item.decision.id),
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
          adjustments,
          excludedEvents.map((item) => item.event.id),
          excludedEvents.map((item) => item.decision.id),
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
      const { assignments, events, requests, adjustments, excludedEvents } =
        await this.periodSources(scope, period, client);
      const { snapshot, checksum } = confirmSnapshot(
        id,
        previous.revision + 1,
        period.rule_version,
        assignments,
        events,
        requests,
        period.late_grace_minutes ?? 0,
        adjustments,
        excludedEvents.map((item) => item.event.id),
        excludedEvents.map((item) => item.decision.id),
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
    period: { starts_at: Date; ends_at: Date },
    client?: PoolClient,
  ) {
    const from = period.starts_at.toISOString();
    const to = period.ends_at.toISOString();
    const [assignments, prior] = await Promise.all([
      this.repository.periodAssignments(scope, from, to, client),
      this.repository.priorPeriodAssignments(scope, from, client),
    ]);
    this.assertCompleteSourceSet(assignments.length, 0, 0);
    this.assertCompleteSourceSet(prior.length, 0, 0);
    this.assertAssignmentsWithinPeriod(assignments, from, to);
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
    const [allEvents, allRequests, allAdjustments] = await Promise.all([
      this.repository.events(scope, from, sourceTo, client),
      this.repository.requests(scope, from, sourceTo, client),
      this.repository.adjustments(scope, from, sourceTo, client),
    ]);
    this.assertCompleteSourceSet(
      assignments.length,
      allEvents.length,
      allRequests.length,
      allAdjustments.length,
    );
    const ownsPunch = (item: {
      employee: EmployeeRef;
      eventAt: string;
      kind: 'in' | 'out';
    }) => {
      const at = instant(item.eventAt);
      const match = belongsToShift(item.employee, at, item.kind);
      return (
        assignments.some(match) || (at < instant(to) && !prior.some(match))
      );
    };
    const sourceEvents = allEvents.filter(ownsPunch);
    const decisions = await this.repository.eventDecisions(
      scope,
      sourceEvents.map((item) => item.id),
      client,
    );
    const exclusions = new Map(
      decisions
        .filter((item) => item.action === 'exclude')
        .map((item) => [item.eventId, item]),
    );
    const excludedEvents = sourceEvents
      .filter((item) => exclusions.has(item.id))
      .map((event) => ({ event, decision: exclusions.get(event.id)! }));
    const events = sourceEvents.filter((item) => !exclusions.has(item.id));
    const adjustments = allAdjustments.filter(ownsPunch);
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
    // A source revoke or employee status change must block review and *new*
    // confirmations.
    await this.requireSources(scope, assignments, sourceEvents, requests);
    await this.requireSources(scope, [], adjustments, []);
    return {
      assignments,
      events,
      sourceEvents,
      excludedEvents,
      requests,
      adjustments,
    };
  }

  private assertCompleteSourceSet(
    assignments: number,
    events: number,
    requests: number,
    adjustments = 0,
  ): void {
    if (
      assignments >= 1000 ||
      events >= 5000 ||
      requests >= 1000 ||
      adjustments >= 1000
    ) {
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
    assignments: Array<{
      startsAt: string;
      endsAt: string;
      localStartDate?: string;
    }>,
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

/** Whether a punch at `at` falls inside one employee's shift (an out-punch
 * may land exactly on the shift end). */
function belongsToShift(
  employee: EmployeeRef,
  at: number,
  kind?: 'in' | 'out',
) {
  return (shift: Assignment) =>
    sameEmployee(employee, shift.employee) &&
    at >= instant(shift.startsAt) &&
    (at < instant(shift.endsAt) ||
      (kind === 'out' && at === instant(shift.endsAt)));
}

function sameRef(a: EmployeeRef, b: EmployeeRef): boolean {
  return (
    a.tenantId === b.tenantId &&
    a.sourceAppId === b.sourceAppId &&
    a.employeeId === b.employeeId
  );
}

function employeeTotals(
  lines: readonly SnapshotLine[],
  exceptions: readonly AttendanceException[],
  hasAdjustments: boolean,
) {
  const totals: Array<{
    employee: EmployeeRef;
    shiftCount: number;
    observedMinutes: number;
    adjustedMinutes: number | null;
    exceptionCount: number;
  }> = [];
  const row = (employee: EmployeeRef) => {
    let found = totals.find((item) => sameRef(item.employee, employee));
    if (!found) {
      found = {
        employee,
        shiftCount: 0,
        observedMinutes: 0,
        adjustedMinutes: hasAdjustments ? 0 : null,
        exceptionCount: 0,
      };
      totals.push(found);
    }
    return found;
  };
  for (const line of lines) {
    const item = row(line.employee);
    item.shiftCount += 1;
    item.observedMinutes += line.observedMinutes;
    if (item.adjustedMinutes !== null) {
      item.adjustedMinutes += line.adjustedMinutes ?? line.observedMinutes;
    }
  }
  for (const exception of exceptions)
    row(exception.employee).exceptionCount += 1;
  return totals.sort(
    (a, b) =>
      a.employee.sourceAppId.localeCompare(b.employee.sourceAppId) ||
      a.employee.employeeId.localeCompare(b.employee.employeeId),
  );
}

function localDate(at: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(at));
}

/** Local calendar days of [from, to) in the period time zone. */
function localDays(from: string, to: string, timeZone: string): string[] {
  const first = localDate(from, timeZone);
  const last = localDate(new Date(instant(to) - 1).toISOString(), timeZone);
  const days: string[] = [];
  for (
    let day = new Date(`${first}T00:00:00Z`);
    days.length < 62;
    day = new Date(day.getTime() + 86_400_000)
  ) {
    const key = day.toISOString().slice(0, 10);
    days.push(key);
    if (key >= last) break;
  }
  return days;
}
