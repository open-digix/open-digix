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
  formatFeatureActionsByResource,
  formatResourceLabel,
} from "./feature-labels";
import { formatPermissionLabelVi } from "./issue-messages";
import { getRoleLabel } from "../tenant/types";

describe("feature permission display labels", () => {
  it("uses human labels for attendance resources and actions", () => {
    expect(formatResourceLabel("requests", "hr.attendance")).toBe("Đơn chấm công");
    expect(formatFeatureActionsByResource([
      { resource: "events", action: "record_self", permission: "hr.attendance.events.record_self" },
      { resource: "periods", action: "reconcile", permission: "hr.attendance.periods.reconcile" },
    ], "hr.attendance")).toBe("Sự kiện chấm công: ghi nhận công của mình · Kỳ công: lập phiên đối soát");
    expect(formatPermissionLabelVi("hr.attendance.requests.create_self")).toBe("Đơn chấm công: tạo đơn của mình");
  });

  it("does not expose the attendance employee role code", () => {
    expect(getRoleLabel("attendance_employee")).toBe("Nhân viên chấm công");
  });
});
