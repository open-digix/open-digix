import type { Migration } from '../database/migrations';

export const attendanceGraceMigration: Migration = {
  id: '0028_attendance_period_grace',
  sql: `
    ALTER TABLE attendance_periods
      ADD COLUMN late_grace_minutes integer NOT NULL DEFAULT 0
        CHECK (late_grace_minutes >= 0);
    UPDATE attendance_periods SET late_grace_minutes = 5
      WHERE rule_version = 'vn-office-v1';
  `,
};
