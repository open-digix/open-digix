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
