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
