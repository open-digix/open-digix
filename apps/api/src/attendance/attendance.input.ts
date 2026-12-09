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

export function eventDecisionBody(value: unknown) {
  const input = object(value);
  const reason = text(input.reason, 'reason', 500);
  if (reason.length < 10) {
    throw new UnprocessableEntityException(
      'Reason must be at least 10 characters.',
    );
  }
  return { reason };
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

export function adjustmentBody(value: unknown): {
  expectedVersion: number;
  assignmentId: string;
  kind: 'in' | 'out';
  eventAt: string;
  evidence: string;
  reason: string;
} {
  const input = object(value);
  const kind = input.kind;
  if (kind !== 'in' && kind !== 'out') {
    throw new UnprocessableEntityException('kind must be in or out.');
  }
  const evidence = text(input.evidence, 'evidence', 1000);
  const reason = text(input.reason, 'reason', 1000);
  if (evidence.length < 10 || reason.length < 10) {
    throw new UnprocessableEntityException(
      'Evidence and reason must each have at least 10 characters.',
    );
  }
  return {
    expectedVersion: versionBody(value),
    assignmentId: uuid(input.assignmentId, 'assignmentId'),
    kind,
    eventAt: time(input.eventAt, 'eventAt'),
    evidence,
    reason,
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

export function timesheetPageQuery(query: Record<string, unknown>) {
  const limit = query.limit === undefined ? 25 : Number(query.limit);
  const offset = query.offset === undefined ? 0 : Number(query.offset);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
    throw new UnprocessableEntityException('limit must be 1–50.');
  }
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) {
    throw new UnprocessableEntityException('offset must be 0–1000000.');
  }
  return { limit, offset };
}

export function timesheetMatrixQuery(query: Record<string, unknown>) {
  const limit = query.limit === undefined ? 20 : Number(query.limit);
  const offset = query.offset === undefined ? 0 : Number(query.offset);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
    throw new UnprocessableEntityException('limit must be 1–50.');
  }
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) {
    throw new UnprocessableEntityException('offset must be 0–1000000.');
  }
  return { limit, offset };
}

export function eventPageQuery(query: Record<string, unknown>) {
  const { from, to } = rangeQuery(query);
  const limit = query.limit === undefined ? 50 : Number(query.limit);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new UnprocessableEntityException('limit must be 1–100.');
  }
  const source: 'web' | 'manual' | 'device' | undefined =
    query.source === 'web' ||
    query.source === 'manual' ||
    query.source === 'device'
      ? query.source
      : undefined;
  if (query.source !== undefined && source === undefined) {
    throw new UnprocessableEntityException('Unknown event source.');
  }
  let cursor: { eventAt: string; id: string } | null = null;
  if (query.cursor !== undefined) {
    if (typeof query.cursor !== 'string' || query.cursor.length > 200) {
      throw new UnprocessableEntityException('Invalid event cursor.');
    }
    try {
      const decoded: unknown = JSON.parse(
        Buffer.from(query.cursor, 'base64url').toString('utf8'),
      );
      if (
        !Array.isArray(decoded) ||
        decoded.length !== 2 ||
        typeof decoded[0] !== 'string' ||
        typeof decoded[1] !== 'string'
      ) {
        throw new Error('Invalid cursor shape.');
      }
      const eventAt = time(decoded[0], 'cursor.eventAt');
      const id = uuid(decoded[1], 'cursor.id');
      if (instant(eventAt) < instant(from) || instant(eventAt) >= instant(to)) {
        throw new Error('Cursor outside range.');
      }
      cursor = { eventAt: new Date(instant(eventAt)).toISOString(), id };
    } catch {
      throw new UnprocessableEntityException('Invalid event cursor.');
    }
  }
  const hasSourceApp = query.sourceAppId !== undefined;
  const hasEmployee = query.employeeId !== undefined;
  if (hasSourceApp !== hasEmployee) {
    throw new UnprocessableEntityException(
      'sourceAppId and employeeId must be given together.',
    );
  }
  const employee = hasEmployee
    ? {
        sourceAppId: uuid(query.sourceAppId, 'sourceAppId'),
        employeeId: uuid(query.employeeId, 'employeeId'),
      }
    : undefined;
  return {
    from,
    to,
    limit,
    cursor,
    source,
    ...(employee ? { employee } : {}),
  };
}

export function requestPageQuery(query: Record<string, unknown>) {
  const { from, to } = rangeQuery(query);
  const limit = query.limit === undefined ? 50 : Number(query.limit);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new UnprocessableEntityException('limit must be 1–100.');
  }
  const status: 'draft' | 'submitted' | 'approved' | 'rejected' | undefined =
    query.status === 'draft' ||
    query.status === 'submitted' ||
    query.status === 'approved' ||
    query.status === 'rejected'
      ? query.status
      : undefined;
  if (query.status !== undefined && status === undefined) {
    throw new UnprocessableEntityException('Unknown request status.');
  }
  const type: 'correction' | 'leave' | 'overtime' | undefined =
    query.type === 'correction' ||
    query.type === 'leave' ||
    query.type === 'overtime'
      ? query.type
      : undefined;
  if (query.type !== undefined && type === undefined) {
    throw new UnprocessableEntityException('Unknown request type.');
  }
  let cursor: { startsAt: string; id: string } | null = null;
  if (query.cursor !== undefined) {
    if (typeof query.cursor !== 'string' || query.cursor.length > 200) {
      throw new UnprocessableEntityException('Invalid request cursor.');
    }
    try {
      const decoded: unknown = JSON.parse(
        Buffer.from(query.cursor, 'base64url').toString('utf8'),
      );
      if (
        !Array.isArray(decoded) ||
        decoded.length !== 2 ||
        typeof decoded[0] !== 'string' ||
        typeof decoded[1] !== 'string'
      ) {
        throw new Error('Invalid cursor shape.');
      }
      const startsAt = time(decoded[0], 'cursor.startsAt');
      const id = uuid(decoded[1], 'cursor.id');
      if (instant(startsAt) >= instant(to)) {
        throw new Error('Cursor outside range.');
      }
      cursor = { startsAt: new Date(instant(startsAt)).toISOString(), id };
    } catch {
      throw new UnprocessableEntityException('Invalid request cursor.');
    }
  }
  return { from, to, limit, status, type, cursor };
}
