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

import { describe, expect, it, vi } from "vitest";
import { guardPerformanceMeasure, isNegativeMeasureError } from "./instrumentation-client";

describe("instrumentation-client (#200)", () => {
  it("nhan dung loi moc am cua Chrome va Firefox", () => {
    expect(isNegativeMeasureError(new TypeError("'Page' cannot have a negative time stamp."))).toBe(true);
    expect(
      isNegativeMeasureError(new TypeError("Performance.measure: Given attribute end cannot be negative")),
    ).toBe(true);
    expect(isNegativeMeasureError(new TypeError("other"))).toBe(false);
  });

  it("chi bo qua loi moc am, loi khac van nem ra", () => {
    let next: Error = new TypeError("Performance.measure: Given attribute end cannot be negative");
    const perf = {
      measure: vi.fn(() => {
        throw next;
      }),
    } as unknown as Performance;
    guardPerformanceMeasure(perf);
    expect(() => perf.measure("x")).not.toThrow();
    next = new TypeError("khac");
    expect(() => perf.measure("x")).toThrow("khac");
  });
});
