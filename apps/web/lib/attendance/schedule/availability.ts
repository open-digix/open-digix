/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { attendanceUiEnabled } from "../availability";

/**
 * UI lịch ca chỉ bật khi API lịch ca của Người 1 đã sẵn (không bật nút giả).
 * Cần cả cờ Chấm công lẫn ATTENDANCE_SCHEDULE_UI_ENABLED=true.
 */
export function attendanceScheduleUiEnabled(
  env: Partial<
    Record<
      | "APP_ENV"
      | "ATTENDANCE_ENABLED"
      | "ATTENDANCE_INTEGRATION_ENABLED"
      | "ATTENDANCE_SCHEDULE_UI_ENABLED",
      string
    >
  > = {
    APP_ENV: process.env.APP_ENV,
    ATTENDANCE_ENABLED: process.env.ATTENDANCE_ENABLED,
    ATTENDANCE_INTEGRATION_ENABLED: process.env.ATTENDANCE_INTEGRATION_ENABLED,
    ATTENDANCE_SCHEDULE_UI_ENABLED: process.env.ATTENDANCE_SCHEDULE_UI_ENABLED,
  },
): boolean {
  return (
    env.ATTENDANCE_SCHEDULE_UI_ENABLED === "true" && attendanceUiEnabled(env)
  );
}

/** Quyền dùng để HIỆN nút; server mới là nơi quyết định theo bản ghi. */
export const SCHEDULE_PERMISSIONS = {
  plan: "hr.attendance.assignments.create",
  teamRead: "hr.attendance.assignments.read_team",
  selfRead: "hr.attendance.assignments.read_self",
  change: "hr.attendance.assignments.change",
} as const;
