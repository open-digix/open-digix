/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { UnprocessableEntityException } from '@nestjs/common';
import {
  VIETNAM_ATTENDANCE_POLICY,
  validateVietnamPeriod,
  vietnamCutoff,
} from './attendance.policy';

describe('Vietnam attendance policy v1', () => {
  it('accepts only a full local calendar month for this policy version', () => {
    const input = {
      startsAt: '2026-11-30T17:00:00.000Z',
      endsAt: '2026-12-31T17:00:00.000Z',
      timeZone: 'Asia/Ho_Chi_Minh',
      ruleVersion: VIETNAM_ATTENDANCE_POLICY.version,
    };
    expect(() => validateVietnamPeriod(input)).not.toThrow();
    expect(() =>
      validateVietnamPeriod({
        ...input,
        endsAt: '2027-01-01T17:00:00.000Z',
      }),
    ).toThrow(UnprocessableEntityException);
    expect(() => validateVietnamPeriod({ ...input, timeZone: 'UTC' })).toThrow(
      UnprocessableEntityException,
    );
  });

  it('sets the third weekday cutoff at 17:00 Vietnam time', () => {
    // End of November 2026 is Tuesday 1 December local: Tue/Wed/Thu.
    expect(vietnamCutoff('2026-11-30T17:00:00.000Z').toISOString()).toBe(
      '2026-12-03T10:00:00.000Z',
    );
    // January 2027 ends on Sunday: Mon/Tue/Wed.
    expect(vietnamCutoff('2027-01-31T17:00:00.000Z').toISOString()).toBe(
      '2027-02-03T10:00:00.000Z',
    );
  });
});
