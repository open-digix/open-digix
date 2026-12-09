import { UnprocessableEntityException } from '@nestjs/common';

export interface ShiftTemplateInput {
  name: string;
  startsAt: string;
  endsAt: string;
  timeZone: 'Asia/Ho_Chi_Minh';
  breakStartsAt?: string | null;
  breakEndsAt?: string | null;
}

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY = 86_400_000;
const VN_OFFSET = 7 * 3_600_000;

function invalid(message: string): never {
  throw new UnprocessableEntityException({
    error: { code: 'INVALID_SHIFT_SCHEDULE', message },
  });
}

function day(value: string): number {
  if (!datePattern.test(value)) invalid('Date must be YYYY-MM-DD.');
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  if (
    !Number.isFinite(timestamp) ||
    new Date(timestamp).toISOString().slice(0, 10) !== value
  ) {
    invalid('Invalid calendar date.');
  }
  return timestamp;
}

export function validateShiftTemplate(input: ShiftTemplateInput): void {
  if (!input.name.trim() || input.name.length > 160)
    invalid('Invalid shift name.');
  if (input.timeZone !== 'Asia/Ho_Chi_Minh')
    invalid('Only Vietnam time is supported for shift schedules.');
  if (
    !timePattern.test(input.startsAt) ||
    !timePattern.test(input.endsAt) ||
    input.startsAt === input.endsAt
  ) {
    invalid('Shift start and end must be different HH:mm times.');
  }
  const breakStart = input.breakStartsAt ?? null;
  const breakEnd = input.breakEndsAt ?? null;
  if (
    (breakStart === null) !== (breakEnd === null) ||
    (breakStart !== null &&
      breakEnd !== null &&
      (typeof breakStart !== 'string' ||
        typeof breakEnd !== 'string' ||
        !timePattern.test(breakStart) ||
        !timePattern.test(breakEnd) ||
        input.endsAt <= input.startsAt ||
        breakStart <= input.startsAt ||
        breakEnd >= input.endsAt ||
        breakEnd <= breakStart))
  ) {
    invalid('Break must be inside a same-day shift with a start and end time.');
  }
}

/** Each selected date is an independent shift; crossing midnight belongs to its start date. */
export function scheduleOccurrences(
  template: ShiftTemplateInput,
  input: {
    fromDate: string;
    toDate: string;
    weekdays: number[];
    excludedDates: string[];
  },
): Array<{ startsAt: string; endsAt: string }> {
  validateShiftTemplate(template);
  const from = day(input.fromDate);
  const to = day(input.toDate);
  if (to < from || (to - from) / DAY >= 62)
    invalid('Choose at most 62 calendar days.');
  if (
    !Array.isArray(input.weekdays) ||
    !input.weekdays.length ||
    input.weekdays.some(
      (weekday) => !Number.isInteger(weekday) || weekday < 0 || weekday > 6,
    ) ||
    new Set(input.weekdays).size !== input.weekdays.length
  ) {
    invalid('Select valid, distinct weekdays.');
  }
  if (
    !Array.isArray(input.excludedDates) ||
    input.excludedDates.length > 62 ||
    input.excludedDates.some((date) => day(date) < from || day(date) > to)
  ) {
    invalid('Excluded dates must be inside the schedule.');
  }
  const excluded = new Set(input.excludedDates);
  const result: Array<{ startsAt: string; endsAt: string }> = [];
  const startMinutes =
    Number(template.startsAt.slice(0, 2)) * 60 +
    Number(template.startsAt.slice(3));
  const endMinutes =
    Number(template.endsAt.slice(0, 2)) * 60 + Number(template.endsAt.slice(3));
  for (let date = from; date <= to; date += DAY) {
    const localDate = new Date(date).toISOString().slice(0, 10);
    if (
      !input.weekdays.includes(new Date(date).getUTCDay()) ||
      excluded.has(localDate)
    )
      continue;
    const start = date - VN_OFFSET + startMinutes * 60_000;
    const end =
      date -
      VN_OFFSET +
      (endMinutes <= startMinutes ? DAY : 0) +
      endMinutes * 60_000;
    result.push({
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(end).toISOString(),
    });
  }
  if (!result.length) invalid('No working dates selected.');
  return result;
}
