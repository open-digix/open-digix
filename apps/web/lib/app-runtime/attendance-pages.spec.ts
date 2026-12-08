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
