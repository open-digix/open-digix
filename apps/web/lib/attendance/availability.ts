/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/** Rollout gate for the dedicated attendance UI; evaluated per request. */
export function attendanceUiEnabled(
  env: Partial<Record<"APP_ENV" | "ATTENDANCE_ENABLED" | "ATTENDANCE_INTEGRATION_ENABLED", string>> = {
    APP_ENV: process.env.APP_ENV,
    ATTENDANCE_ENABLED: process.env.ATTENDANCE_ENABLED,
    ATTENDANCE_INTEGRATION_ENABLED: process.env.ATTENDANCE_INTEGRATION_ENABLED,
  },
): boolean {
  return (
    (env.APP_ENV === "development" && env.ATTENDANCE_ENABLED === "true") ||
    (env.APP_ENV === "integration" && env.ATTENDANCE_INTEGRATION_ENABLED === "true") ||
    (env.APP_ENV === "production" && env.ATTENDANCE_ENABLED === "true")
  );
}
