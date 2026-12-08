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
import { payrollHref } from "./navigation";

describe("payroll links", () => {
  it("preserves the selected period and run for a shareable detail URL", () => {
    expect(payrollHref("app-id", "run_detail", "period-id", "run-id"))
      .toBe("/app/app-id/tien-luong?tab=run_detail&period=period-id&run=run-id");
  });

  it("does not carry a run to unrelated views", () => {
    expect(payrollHref("app-id", "periods", "period-id", "run-id"))
      .toBe("/app/app-id/tien-luong?tab=periods&period=period-id");
  });
});
