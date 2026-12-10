/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it, vi } from "vitest";
import AttendancePage from "./page";
import AttendanceViewPage from "./[view]/page";

const redirect = vi.hoisted(() =>
  vi.fn((path: string): never => { throw new Error(`REDIRECT:${path}`); }),
);
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("./AttendanceRoute", () => ({ default: () => null }));

describe("legacy attendance URL", () => {
  it("uses a skeleton for the route suspense fallback", () => {
    const boundary = AttendancePage({
      params: Promise.resolve({ appId: "app-a" }),
      searchParams: Promise.resolve({}),
    });
    const fallback = boundary.props.fallback.type(boundary.props.fallback.props);
    expect(fallback.props["data-testid"]).toBe("workspace-loading-skeleton");
    expect(fallback.props["aria-busy"]).toBe("true");
  });

  it("uses the same skeleton fallback for dedicated views", () => {
    const boundary = AttendanceViewPage({
      params: Promise.resolve({ appId: "app-a", view: "shifts" }),
      searchParams: Promise.resolve({}),
    });
    const fallback = boundary.props.fallback.type(boundary.props.fallback.props);
    expect(fallback.props["data-testid"]).toBe("workspace-loading-skeleton");
  });

  it("preserves the linked period when redirecting to the dedicated view", async () => {
    const boundary = AttendancePage({
      params: Promise.resolve({ appId: "app-a" }),
      searchParams: Promise.resolve({ view: "periods", period: "period-a" }),
    });
    const content = boundary.props.children;
    await expect(content.type(content.props))
      .rejects.toThrow("REDIRECT:/app/app-a/cham-cong/periods?period=period-a");
  });
});
