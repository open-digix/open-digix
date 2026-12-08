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
