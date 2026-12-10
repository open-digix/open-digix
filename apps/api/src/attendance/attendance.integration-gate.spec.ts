/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import {
  attendanceIntegrationEnabled,
  attendanceRuntimeEnabled,
} from './attendance.integration-gate';

describe('attendance integration runtime gate', () => {
  it('is disabled by default and in every non-integration environment', () => {
    expect(attendanceIntegrationEnabled({})).toBe(false);
    expect(
      attendanceIntegrationEnabled({
        APP_ENV: 'development',
        ATTENDANCE_INTEGRATION_ENABLED: 'true',
      }),
    ).toBe(false);
    expect(
      attendanceIntegrationEnabled({
        APP_ENV: 'production',
        ATTENDANCE_INTEGRATION_ENABLED: 'true',
      }),
    ).toBe(false);
  });

  it('requires both explicit integration environment and opt-in', () => {
    expect(
      attendanceIntegrationEnabled({
        APP_ENV: 'integration',
        ATTENDANCE_INTEGRATION_ENABLED: 'false',
      }),
    ).toBe(false);
    expect(
      attendanceIntegrationEnabled({
        APP_ENV: 'integration',
        ATTENDANCE_INTEGRATION_ENABLED: 'true',
      }),
    ).toBe(true);
  });

  it('allows production only through the separate explicit production opt-in', () => {
    expect(
      attendanceRuntimeEnabled({
        APP_ENV: 'production',
        ATTENDANCE_INTEGRATION_ENABLED: 'true',
      }),
    ).toBe(false);
    expect(
      attendanceRuntimeEnabled({
        APP_ENV: 'production',
        ATTENDANCE_ENABLED: 'true',
      }),
    ).toBe(true);
    expect(
      attendanceRuntimeEnabled({
        APP_ENV: 'development',
        ATTENDANCE_ENABLED: 'false',
      }),
    ).toBe(false);
    expect(
      attendanceRuntimeEnabled({
        APP_ENV: 'development',
        ATTENDANCE_ENABLED: 'true',
      }),
    ).toBe(true);
  });
});
