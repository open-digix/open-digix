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
import type {
  Assignment,
  AttendanceEvent,
  AttendanceException,
  AttendanceRequest,
  AttendanceSnapshot,
  EmployeeRef,
  SnapshotLine,
} from './attendance.types';

function invalid(message: string): never {
  throw new UnprocessableEntityException({
    error: { code: 'INVALID_ATTENDANCE_INPUT', message },
  });
}

export function instant(value: string): number {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(
      value,
    )
  ) {
    return invalid(
      'An ISO-8601 timestamp with an explicit offset is required.',
    );
  }
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return invalid('Invalid timestamp.');
  return time;
}

export function assertTimeZone(value: string): void {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
  } catch {
    invalid('Invalid IANA time zone.');
  }
}

export function assertInterval(startsAt: string, endsAt: string): void {
  if (instant(endsAt) <= instant(startsAt)) {
    invalid('endsAt must be later than startsAt.');
  }
}

export function sameEmployee(a: EmployeeRef, b: EmployeeRef): boolean {
  return (
    a.tenantId === b.tenantId &&
    a.sourceAppId === b.sourceAppId &&
    a.employeeId === b.employeeId
  );
}

export function assertNoOverlappingAssignment(
  candidate: Assignment,
  existing: readonly Assignment[],
): void {
  assertInterval(candidate.startsAt, candidate.endsAt);
  const start = instant(candidate.startsAt);
  const end = instant(candidate.endsAt);
  if (
    existing.some(
      (item) =>
        item.id !== candidate.id &&
        sameEmployee(item.employee, candidate.employee) &&
        start < instant(item.endsAt) &&
        instant(item.startsAt) < end,
    )
  ) {
    invalid('Employee already has an overlapping assignment.');
  }
}

export function reconcile(
  assignments: readonly Assignment[],
  events: readonly AttendanceEvent[],
  requests: readonly AttendanceRequest[],
): { lines: SnapshotLine[]; exceptions: AttendanceException[] } {
  const lines: SnapshotLine[] = [];
  const exceptions: AttendanceException[] = [];
  const ordered = [...assignments].sort(
    (a, b) =>
      instant(a.startsAt) - instant(b.startsAt) || a.id.localeCompare(b.id),
  );
  for (const assignment of ordered) {
    const start = instant(assignment.startsAt);
    const end = instant(assignment.endsAt);
    const relevant = events
      .filter(
        (event) =>
          sameEmployee(event.employee, assignment.employee) &&
          instant(event.eventAt) >= start &&
          (instant(event.eventAt) !== start || event.kind === 'in') &&
          (instant(event.eventAt) < end ||
            (instant(event.eventAt) === end && event.kind === 'out')),
      )
      .sort(
        (a, b) =>
          instant(a.eventAt) - instant(b.eventAt) || a.id.localeCompare(b.id),
      );
    const pending = requests.some(
      (request) =>
        sameEmployee(request.employee, assignment.employee) &&
        request.status === 'submitted' &&
        instant(request.startsAt) < end &&
        instant(request.endsAt) > start,
    );
    if (pending) {
      exceptions.push({
        code: 'PENDING_REQUEST',
        employee: assignment.employee,
        assignmentId: assignment.id,
      });
    }
    if (
      requests.some(
        (request) =>
          request.status === 'approved' &&
          request.type === 'correction' &&
          sameEmployee(request.employee, assignment.employee) &&
          instant(request.startsAt) < end &&
          instant(request.endsAt) > start,
      )
    ) {
      // A correction is a request, not a fabricated clock event. Q4 must
      // define its evidence/adjustment policy before it can change a snapshot.
      exceptions.push({
        code: 'UNRESOLVED_CORRECTION',
        employee: assignment.employee,
        assignmentId: assignment.id,
      });
    }
    const coveredByLeave = requests.some(
      (request) =>
        request.status === 'approved' &&
        request.type === 'leave' &&
        sameEmployee(request.employee, assignment.employee) &&
        instant(request.startsAt) <= start &&
        instant(request.endsAt) >= end,
    );
    if (!coveredByLeave && !relevant.some((event) => event.kind === 'in')) {
      exceptions.push({
        code: 'MISSING_IN',
        employee: assignment.employee,
        assignmentId: assignment.id,
      });
    }
    if (!coveredByLeave && !relevant.some((event) => event.kind === 'out')) {
      exceptions.push({
        code: 'MISSING_OUT',
        employee: assignment.employee,
        assignmentId: assignment.id,
      });
    }
    let opened: number | null = null;
    let observed = 0;
    for (const event of relevant) {
      const at = instant(event.eventAt);
      if (event.kind === 'in') {
        if (opened !== null) {
          exceptions.push({
            code: 'MISSING_OUT',
            employee: assignment.employee,
            assignmentId: assignment.id,
          });
        }
        opened = at;
      } else if (opened === null) {
        exceptions.push({
          code: 'MISSING_IN',
          employee: assignment.employee,
          assignmentId: assignment.id,
        });
      } else {
        observed += Math.floor((at - opened) / 60_000);
        opened = null;
      }
    }
    if (opened !== null) {
      exceptions.push({
        code: 'MISSING_OUT',
        employee: assignment.employee,
        assignmentId: assignment.id,
      });
    }
    const approvedRequestIds = requests
      .filter(
        (request) =>
          request.status === 'approved' &&
          sameEmployee(request.employee, assignment.employee) &&
          instant(request.startsAt) < end &&
          instant(request.endsAt) > start,
      )
      .map((request) => request.id)
      .sort();
    lines.push({
      employee: assignment.employee,
      assignmentId: assignment.id,
      eventIds: relevant.map((event) => event.id),
      approvedRequestIds,
      observedMinutes: observed,
    });
  }
  for (const event of events) {
    if (
      !ordered.some(
        (assignment) =>
          sameEmployee(assignment.employee, event.employee) &&
          instant(event.eventAt) >= instant(assignment.startsAt) &&
          (instant(event.eventAt) !== instant(assignment.startsAt) ||
            event.kind === 'in') &&
          (instant(event.eventAt) < instant(assignment.endsAt) ||
            (instant(event.eventAt) === instant(assignment.endsAt) &&
              event.kind === 'out')),
      )
    ) {
      exceptions.push({ code: 'UNSCHEDULED', employee: event.employee });
    }
  }
  return {
    lines,
    exceptions: [
      ...new Map(
        exceptions.map((issue) => [
          `${issue.code}:${issue.assignmentId ?? issue.employee.employeeId}`,
          issue,
        ]),
      ).values(),
    ],
  };
}

export function confirmSnapshot(
  periodId: string,
  revision: number,
  ruleVersion: string,
  assignments: readonly Assignment[],
  events: readonly AttendanceEvent[],
  requests: readonly AttendanceRequest[],
): { snapshot: AttendanceSnapshot; checksum: string } {
  if (assignments.length === 0) {
    invalid('No assignments exist in this period.');
  }
  const { lines, exceptions } = reconcile(assignments, events, requests);
  if (exceptions.length !== 0) {
    invalid('Unresolved attendance exceptions prevent confirmation.');
  }
  const snapshot: AttendanceSnapshot = {
    periodId,
    revision,
    schemaVersion: 1,
    status: 'confirmed',
    ruleVersion,
    lines,
    sourceEventIds: [...new Set(lines.flatMap((line) => line.eventIds))].sort(),
    sourceRequestIds: [
      ...new Set(lines.flatMap((line) => line.approvedRequestIds)),
    ].sort(),
  };
  const checksum = attendanceChecksum(snapshot);
  return { snapshot, checksum };
}
