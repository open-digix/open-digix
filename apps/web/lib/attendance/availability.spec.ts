/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
