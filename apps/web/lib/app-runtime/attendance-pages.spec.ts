/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import {
  attendancePageView,
  isDedicatedAttendancePage,
} from "./attendance-pages";

describe("isDedicatedAttendancePage", () => {
  it("routes generic attendance resource pages to the dedicated workspace", () => {
    expect(
      isDedicatedAttendancePage({
        components: [
          { featureId: "hr.attendance", type: "table", resource: "shifts" },
          { featureId: "hr.attendance", type: "action", resource: "shifts" },
        ],
      }),
    ).toBe(true);
    expect(
      attendancePageView({
        components: [
          { featureId: "hr.attendance", type: "table", resource: "shifts" },
        ],
      }),
    ).toBe("shifts");
  });

  it("keeps attendance task inboxes and pages with other features in the runtime", () => {
    expect(
      isDedicatedAttendancePage({
        components: [{ featureId: "hr.attendance", type: "my_tasks" }],
      }),
    ).toBe(false);
    expect(
      isDedicatedAttendancePage({
        components: [
          { featureId: "hr.attendance", type: "table" },
          { featureId: "hr.employees", type: "table" },
        ],
      }),
    ).toBe(false);
  });
});
