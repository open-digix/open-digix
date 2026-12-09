import { UnprocessableEntityException } from '@nestjs/common';
import { employeeRef, eventKey, uuid, versionBody } from './attendance.input';
import { scheduleOccurrences } from './attendance.schedule';
import type { EmployeeRef } from './attendance.types';

export interface DailySelection {
  templateId: string;
  employees: EmployeeRef[];
  fromDate: string;
  toDate: string;
  weekdays: number[];
  excludedDates: string[];
}

const invalid = (message: string): never => {
  throw new UnprocessableEntityException({
    error: { code: 'INVALID_DAILY_SCHEDULE', message },
  });
};

export function selection(value: unknown, tenantId: string): DailySelection {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    invalid('Expected a schedule object.');
  const body = value as Record<string, unknown>;
  if (
    !Array.isArray(body.employees) ||
    !body.employees.length ||
    body.employees.length > 100
  )
    invalid('Choose 1–100 employees.');
  const employees = (body.employees as unknown[]).map((row) =>
    employeeRef(row, tenantId),
  );
  if (
    new Set(employees.map((row) => `${row.sourceAppId}:${row.employeeId}`))
      .size !== employees.length
  )
    invalid('Duplicate employee.');
  const result = {
    templateId: uuid(body.templateId, 'templateId'),
    employees,
    fromDate: body.fromDate,
    toDate: body.toDate,
    weekdays: body.weekdays,
    excludedDates: body.excludedDates,
  };
  if (
    typeof result.fromDate !== 'string' ||
    typeof result.toDate !== 'string' ||
    !Array.isArray(result.weekdays) ||
    !Array.isArray(result.excludedDates) ||
    result.excludedDates.some((date) => typeof date !== 'string')
  )
    invalid('Invalid dates.');
  // Validate date/weekday selection before querying; the actual template is validated again later.
  scheduleOccurrences(
    {
      name: 'validation',
      startsAt: '08:00',
      endsAt: '17:00',
      timeZone: 'Asia/Ho_Chi_Minh',
    },
    result as DailySelection,
  );
  return result as DailySelection;
}

export function applyBody(value: unknown, tenantId: string) {
  const body = value as Record<string, unknown>;
  const selected = selection(body, tenantId);
  if (
    typeof body.previewToken !== 'string' ||
    !/^[a-f0-9]{64}$/.test(body.previewToken)
  )
    invalid('A valid previewToken is required.');
  return { selection: selected, previewToken: body.previewToken as string };
}

export function changeBody(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    invalid('Expected an object.');
  const body = value as Record<string, unknown>;
  const expectedVersion = versionBody(body);
  if (
    typeof body.reason !== 'string' ||
    !body.reason.trim() ||
    body.reason.length > 1000
  )
    invalid('A reason is required.');
  if (body.action !== 'cancel')
    invalid(
      'Only cancellation is available until adjustment policy is approved.',
    );
  return { expectedVersion, reason: (body.reason as string).trim() };
}

export function dailyQuery(query: Record<string, unknown>) {
  const fromDate = query.fromDate;
  const toDate = query.toDate;
  if (typeof fromDate !== 'string' || typeof toDate !== 'string')
    invalid('fromDate and toDate are required.');
  scheduleOccurrences(
    {
      name: 'validation',
      startsAt: '08:00',
      endsAt: '17:00',
      timeZone: 'Asia/Ho_Chi_Minh',
    },
    {
      fromDate: fromDate as string,
      toDate: toDate as string,
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      excludedDates: [],
    },
  );
  if (query.teamId !== undefined)
    invalid('Team-scoped schedule requires a trusted team source.');
  const limit = query.limit === undefined ? 50 : Number(query.limit);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
    invalid('limit must be 1–100.');
  const cursor =
    query.cursor === undefined ? null : uuid(query.cursor, 'cursor');
  return {
    fromDate: fromDate as string,
    toDate: toDate as string,
    limit,
    cursor,
  };
}

export { eventKey };
