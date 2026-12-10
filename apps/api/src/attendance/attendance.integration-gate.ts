/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/** Isolated synthetic stack gate. */
export function attendanceIntegrationEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return (
    env.APP_ENV === 'integration' &&
    env.ATTENDANCE_INTEGRATION_ENABLED === 'true'
  );
}

/**
 * Production remains off unless explicitly enabled in both API and Web
 * deployments. Dev/test are deliberately not accepted as substitutes.
 */
export function attendanceRuntimeEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (attendanceIntegrationEnabled(env)) return true;
  if (env.APP_ENV === 'development' && env.ATTENDANCE_ENABLED === 'true') {
    return true;
  }
  return env.APP_ENV === 'production' && env.ATTENDANCE_ENABLED === 'true';
}
