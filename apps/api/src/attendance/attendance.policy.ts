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

/** Versioned Vietnam office baseline. Changing policy requires a new version. */
export const VIETNAM_ATTENDANCE_POLICY = Object.freeze({
  version: 'vn-office-v1',
  timeZone: 'Asia/Ho_Chi_Minh',
  period: 'calendar_month',
  cutoffWorkingDays: 3,
  cutoffHour: 17,
  lateGraceMinutes: 5,
  officeShift: Object.freeze({
    startsAt: '08:00',
    endsAt: '17:00',
    breakStartsAt: '12:00',
    breakEndsAt: '13:00',
  }),
  approvalRequiredFor: ['leave', 'overtime', 'correction'] as const,
  selfApprovalAllowed: false,
  missingPunchIsException: true,
  correctionRequiresEvidence: true,
});

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const VN_OFFSET = 7 * HOUR;

export function validateVietnamPeriod(input: {
  startsAt: string;
  endsAt: string;
  timeZone: string;
  ruleVersion: string;
}): void {
  if (input.ruleVersion !== VIETNAM_ATTENDANCE_POLICY.version) return;
  const from = new Date(input.startsAt).getTime();
  const local = new Date(from + VN_OFFSET);
  const start =
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - VN_OFFSET;
  const end =
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 1) - VN_OFFSET;
  if (
    input.timeZone !== VIETNAM_ATTENDANCE_POLICY.timeZone ||
    from !== start ||
    new Date(input.endsAt).getTime() !== end
  ) {
    throw new UnprocessableEntityException(
      'Vietnam policy requires a calendar month in Asia/Ho_Chi_Minh.',
    );
  }
}

/** Weekdays baseline; HR must account for statutory holidays before closing. */
export function vietnamCutoff(endsAt: string): Date {
  let day = new Date(endsAt).getTime() + VN_OFFSET - DAY;
  let weekdays = 0;
  while (weekdays < VIETNAM_ATTENDANCE_POLICY.cutoffWorkingDays) {
    day += DAY;
    const weekday = new Date(day).getUTCDay();
    if (weekday !== 0 && weekday !== 6) weekdays++;
  }
  const date = new Date(day);
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
      VIETNAM_ATTENDANCE_POLICY.cutoffHour,
    ) - VN_OFFSET,
  );
}
