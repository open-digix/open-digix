import { describe, expect, it, vi } from "vitest";
import AttendancePage from "./page";

const redirect = vi.hoisted(() =>
  vi.fn((path: string): never => { throw new Error(`REDIRECT:${path}`); }),
);
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("./AttendanceRoute", () => ({ default: () => null }));

describe("legacy attendance URL", () => {
  it("preserves the linked period when redirecting to the dedicated view", async () => {
    await expect(AttendancePage({
      params: Promise.resolve({ appId: "app-a" }),
      searchParams: Promise.resolve({ view: "periods", period: "period-a" }),
    })).rejects.toThrow("REDIRECT:/app/app-a/cham-cong/periods?period=period-a");
  });
});
