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
  teamId?: string;
  holidayOverrides?: { date: string; reason: string }[];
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
    ...(body.teamId === undefined ? {} : { teamId: body.teamId }),
    ...(body.holidayOverrides === undefined
      ? {}
      : { holidayOverrides: body.holidayOverrides }),
  };
  if (
    (result.teamId !== undefined &&
      (typeof result.teamId !== 'string' ||
        !result.teamId.trim() ||
        result.teamId.length > 160)) ||
    (result.holidayOverrides !== undefined &&
      (!Array.isArray(result.holidayOverrides) ||
        result.holidayOverrides.length > 62 ||
        result.holidayOverrides.some((item: unknown) => {
          if (!item || typeof item !== 'object' || Array.isArray(item))
            return true;
          const override = item as Record<string, unknown>;
          return (
            typeof override.date !== 'string' ||
            !/^\d{4}-\d{2}-\d{2}$/.test(override.date) ||
            !Number.isFinite(Date.parse(`${override.date}T00:00:00Z`)) ||
            new Date(`${override.date}T00:00:00Z`)
              .toISOString()
              .slice(0, 10) !== override.date ||
            typeof override.reason !== 'string' ||
            !override.reason.trim() ||
            override.reason.length > 1000
          );
        })))
  )
    invalid('Invalid team or holiday exception.');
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
  if (
    (result.holidayOverrides as DailySelection['holidayOverrides'])?.some(
      (override) =>
        override.date < (result.fromDate as string) ||
        override.date > (result.toDate as string) ||
        (result.excludedDates as string[]).includes(override.date),
    ) ||
    new Set(
      (result.holidayOverrides as DailySelection['holidayOverrides'])?.map(
        (row) => row.date,
      ),
    ).size !==
      ((result.holidayOverrides as DailySelection['holidayOverrides'])
        ?.length ?? 0)
  )
    invalid('Holiday exceptions must be distinct selected dates.');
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

export function editBody(value: unknown, preview = false) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    invalid('Expected an object.');
  const body = value as Record<string, unknown>;
  const expectedVersion = versionBody(body);
  if (
    typeof body.startsAt !== 'string' ||
    typeof body.endsAt !== 'string' ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.startsAt) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.endsAt) ||
    body.startsAt === body.endsAt
  )
    invalid('Choose different local HH:mm start and end times.');
  if (
    !preview &&
    (typeof body.reason !== 'string' ||
      !body.reason.trim() ||
      body.reason.length > 1000)
  )
    invalid('A reason is required.');
  if (
    !preview &&
    (typeof body.previewToken !== 'string' ||
      !/^[a-f0-9]{64}$/.test(body.previewToken))
  )
    invalid('A valid previewToken is required.');
  return {
    expectedVersion,
    startsAt: body.startsAt as string,
    endsAt: body.endsAt as string,
    reason: preview ? null : (body.reason as string).trim(),
    previewToken: preview ? null : (body.previewToken as string),
  };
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
  if (
    query.teamId !== undefined &&
    (typeof query.teamId !== 'string' ||
      !query.teamId.trim() ||
      query.teamId.length > 160)
  )
    invalid('Invalid teamId.');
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
    teamId: (query.teamId as string | undefined) ?? null,
  };
}

export function calendarBody(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    invalid('Expected a calendar object.');
  const body = value as Record<string, unknown>;
  const effectiveFrom = body.effectiveFrom;
  const unitRef = body.unitRef;
  const days = body.days;
  if (
    typeof effectiveFrom !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom) ||
    !Number.isFinite(Date.parse(`${effectiveFrom}T00:00:00Z`)) ||
    new Date(`${effectiveFrom}T00:00:00Z`).toISOString().slice(0, 10) !==
      effectiveFrom ||
    (unitRef !== undefined &&
      (typeof unitRef !== 'string' ||
        !unitRef.trim() ||
        unitRef.length > 160)) ||
    !Array.isArray(days) ||
    days.length > 366 ||
    days.some((item: unknown) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return true;
      const row = item as Record<string, unknown>;
      return (
        typeof row.date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
        !Number.isFinite(Date.parse(`${row.date}T00:00:00Z`)) ||
        new Date(`${row.date}T00:00:00Z`).toISOString().slice(0, 10) !==
          row.date ||
        row.date < effectiveFrom ||
        (row.kind !== 'holiday' && row.kind !== 'rest')
      );
    }) ||
    new Set((days as { date: string }[]).map((row) => row.date)).size !==
      days.length
  )
    invalid('Invalid versioned calendar.');
  return {
    effectiveFrom: effectiveFrom as string,
    unitRef: (unitRef as string | undefined) ?? null,
    days: days as { date: string; kind: 'holiday' | 'rest' }[],
  };
}

export { eventKey };
