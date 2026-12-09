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
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { assertInterval, assertTimeZone, instant } from './attendance.logic';
import type { EmployeeRef } from './attendance.types';
import {
  validateShiftTemplate,
  type ShiftTemplateInput,
} from './attendance.schedule';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function uuid(value: unknown, name: string): string {
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw new BadRequestException({
      error: { code: 'INVALID_ID', message: `${name} must be a UUID.` },
    });
  }
  return value.toLowerCase();
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new UnprocessableEntityException('Expected an object.');
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, name: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new UnprocessableEntityException(`${name} is required (max ${max}).`);
  }
  return value.trim();
}

function time(value: unknown, name: string): string {
  if (typeof value !== 'string') {
    throw new UnprocessableEntityException(`${name} must be a timestamp.`);
  }
  instant(value);
  return value;
}

export function employeeRef(value: unknown, tenantId: string): EmployeeRef {
  const input = object(value);
  // Do not let the client assert tenant identity.
  if (input.tenantId !== undefined) {
    throw new UnprocessableEntityException(
      'tenantId is derived from identity.',
    );
  }
  return {
    tenantId,
    sourceAppId: uuid(input.sourceAppId, 'sourceAppId'),
    employeeId: uuid(input.employeeId, 'employeeId'),
  };
}

export function shiftBody(value: unknown) {
  const input = object(value);
  const startsAt = time(input.startsAt, 'startsAt');
  const endsAt = time(input.endsAt, 'endsAt');
  const timeZone = text(input.timeZone, 'timeZone', 80);
  assertInterval(startsAt, endsAt);
  assertTimeZone(timeZone);
  return {
    name: text(input.name, 'name', 160),
    startsAt,
    endsAt,
    timeZone,
  };
}

export function shiftTemplateBody(value: unknown): ShiftTemplateInput {
  const input = object(value);
  const result = {
    name: text(input.name, 'name', 160),
    startsAt: text(input.startsAt, 'startsAt', 5),
    endsAt: text(input.endsAt, 'endsAt', 5),
    timeZone: input.timeZone as 'Asia/Ho_Chi_Minh',
    breakStartsAt: input.breakStartsAt ?? null,
    breakEndsAt: input.breakEndsAt ?? null,
  };
  validateShiftTemplate(result as ShiftTemplateInput);
  return result as ShiftTemplateInput;
}

export function scheduleBody(value: unknown, tenantId: string) {
  const input = object(value);
  if (
    !Array.isArray(input.weekdays) ||
    !Array.isArray(input.excludedDates) ||
    input.weekdays.length > 7 ||
    input.excludedDates.length > 62 ||
    input.weekdays.some((day) => typeof day !== 'number') ||
    input.excludedDates.some((date) => typeof date !== 'string')
  ) {
    throw new UnprocessableEntityException(
      'Invalid schedule dates or weekdays.',
    );
  }
  return {
    employee: employeeRef(input.employee, tenantId),
    fromDate: text(input.fromDate, 'fromDate', 10),
    toDate: text(input.toDate, 'toDate', 10),
    weekdays: input.weekdays as number[],
    excludedDates: input.excludedDates as string[],
  };
}

export function eventBody(
  value: unknown,
  tenantId: string,
): {
  employee: EmployeeRef;
  kind: 'in' | 'out';
  eventAt: string;
} {
  const input = object(value);
  const kind = input.kind;
  if (kind !== 'in' && kind !== 'out') {
    throw new UnprocessableEntityException('kind must be in or out.');
  }
  return {
    employee: employeeRef(input.employee, tenantId),
    kind,
    eventAt: time(input.eventAt, 'eventAt'),
  };
}

export function requestBody(
  value: unknown,
  tenantId: string,
): {
  employee: EmployeeRef;
  type: 'correction' | 'leave' | 'overtime';
  startsAt: string;
  endsAt: string;
  reason: string;
} {
  const input = object(value);
  const type = input.type;
  if (type !== 'correction' && type !== 'leave' && type !== 'overtime') {
    throw new UnprocessableEntityException('Unknown request type.');
  }
  const startsAt = time(input.startsAt, 'startsAt');
  const endsAt = time(input.endsAt, 'endsAt');
  assertInterval(startsAt, endsAt);
  return {
    employee: employeeRef(input.employee, tenantId),
    type,
    startsAt,
    endsAt,
    reason: text(input.reason, 'reason', 1000),
  };
}

export function periodBody(value: unknown) {
  const input = object(value);
  const startsAt = time(input.startsAt, 'startsAt');
  const endsAt = time(input.endsAt, 'endsAt');
  assertInterval(startsAt, endsAt);
  const timeZone = text(input.timeZone, 'timeZone', 80);
  assertTimeZone(timeZone);
  if (
    input.lateGraceMinutes !== undefined &&
    (typeof input.lateGraceMinutes !== 'number' ||
      !Number.isSafeInteger(input.lateGraceMinutes) ||
      input.lateGraceMinutes < 0)
  ) {
    throw new UnprocessableEntityException(
      'lateGraceMinutes must be a non-negative integer.',
    );
  }
  return {
    startsAt,
    endsAt,
    timeZone,
    ruleVersion: text(input.ruleVersion, 'ruleVersion', 80),
    lateGraceMinutes: input.lateGraceMinutes,
  };
}

export function versionBody(value: unknown): number {
  const { expectedVersion } = object(value);
  if (
    typeof expectedVersion !== 'number' ||
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 1
  ) {
    throw new UnprocessableEntityException('expectedVersion must be positive.');
  }
  return expectedVersion;
}

export function requestActionBody(value: unknown): {
  expectedVersion: number;
  reason?: string;
} {
  const input = object(value);
  const expectedVersion = versionBody(value);
  return {
    expectedVersion,
    ...(input.reason === undefined
      ? {}
      : { reason: text(input.reason, 'reason', 1000) }),
  };
}

export function reconciliationBody(value: unknown) {
  const input = object(value);
  const expectedRevision = input.expectedRevision;
  if (
    typeof expectedRevision !== 'number' ||
    !Number.isSafeInteger(expectedRevision) ||
    expectedRevision < 1
  ) {
    throw new UnprocessableEntityException(
      'expectedRevision must be positive.',
    );
  }
  return {
    expectedRevision,
    reason: text(input.reason, 'reason', 1000),
  };
}

export function eventKey(value: string | undefined): string {
  if (!value || !/^[A-Za-z0-9._:-]{8,200}$/.test(value)) {
    throw new UnprocessableEntityException(
      'Idempotency-Key (8–200 safe characters) is required.',
    );
  }
  return value;
}

export function rangeQuery(query: Record<string, unknown>) {
  const from = time(query.from, 'from');
  const to = time(query.to, 'to');
  assertInterval(from, to);
  return { from, to };
}
