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
