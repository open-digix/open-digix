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
