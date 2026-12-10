/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
