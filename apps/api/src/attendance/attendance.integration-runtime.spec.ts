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

import { CATALOG_FEATURES } from '../catalog/catalog.registry';
import { migrations } from '../database/migrations';
import { attendanceRuntimeEnabled } from './attendance.integration-gate';

describe('Attendance integration runtime registration', () => {
  it('registers the C1 feature and C2 migrations exactly with the dual gate', () => {
    const enabled = attendanceRuntimeEnabled();
    expect(CATALOG_FEATURES.some(({ id }) => id === 'hr.attendance')).toBe(
      enabled,
    );
    const attendanceMigrationIds = new Set([
      '0020_attendance_foundation',
      '0021_attendance_employee_read_grants',
      '0024_attendance_shift_templates',
      '0025_attendance_daily_schedule',
      '0028_attendance_period_grace',
      '0029_attendance_correction_ledger',
    ]);
    const attendanceMigrations = migrations.filter(({ id }) =>
      attendanceMigrationIds.has(id),
    );
    expect(attendanceMigrations.map(({ id }) => id)).toEqual(
      enabled
        ? [
            '0020_attendance_foundation',
            '0021_attendance_employee_read_grants',
            '0024_attendance_shift_templates',
            '0025_attendance_daily_schedule',
            '0028_attendance_period_grace',
            '0029_attendance_correction_ledger',
          ]
        : [],
    );
  });
});
