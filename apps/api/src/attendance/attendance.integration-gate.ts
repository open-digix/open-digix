/**
 * The isolated Attendance integration is opt-in and cannot be enabled by a
 * production environment variable alone.
 */
export function attendanceIntegrationEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return (
    env.APP_ENV === 'integration' &&
    env.ATTENDANCE_INTEGRATION_ENABLED === 'true'
  );
}
