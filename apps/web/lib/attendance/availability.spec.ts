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

import { describe, expect, it } from "vitest";
import { attendanceUiEnabled } from "./availability";

describe("attendance rollout", () => {
  it("allows only the configured environment's flag", () => {
    expect(attendanceUiEnabled({ APP_ENV: "development", ATTENDANCE_ENABLED: "true" })).toBe(true);
    expect(attendanceUiEnabled({ APP_ENV: "integration", ATTENDANCE_ENABLED: "true" })).toBe(false);
    expect(attendanceUiEnabled({ APP_ENV: "integration", ATTENDANCE_INTEGRATION_ENABLED: "true" })).toBe(true);
    expect(attendanceUiEnabled({ APP_ENV: "production", ATTENDANCE_ENABLED: "true" })).toBe(true);
    expect(attendanceUiEnabled({ APP_ENV: "production" })).toBe(false);
  });
});
