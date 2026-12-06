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
    ]);
    const attendanceMigrations = migrations.filter(({ id }) =>
      attendanceMigrationIds.has(id),
    );
    expect(attendanceMigrations.map(({ id }) => id)).toEqual(
      enabled
        ? ['0020_attendance_foundation', '0021_attendance_employee_read_grants']
        : [],
    );
  });
});
