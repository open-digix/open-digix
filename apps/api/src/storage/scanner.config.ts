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

export interface ScannerConfig {
  host: string;
  port: number;
  timeoutMs: number;
}

export function loadScannerConfig(
  env: NodeJS.ProcessEnv = process.env,
): ScannerConfig {
  const host = env.CLAMAV_HOST?.trim();
  const port = Number(env.CLAMAV_PORT);
  const timeoutMs = Number(env.CLAMAV_TIMEOUT_MS);
  if (
    !host ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1
  ) {
    throw new Error(
      'CLAMAV_HOST, CLAMAV_PORT and CLAMAV_TIMEOUT_MS must be configured',
    );
  }
  return { host, port, timeoutMs };
}
