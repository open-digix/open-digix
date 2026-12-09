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

import { afterEach, describe, expect, it, vi } from "vitest";
import { metadata } from "../layout";
import { resolveAppName } from "./resolve-app-name";

const mocks = vi.hoisted(() => ({
  listRuntimeApps: vi.fn(),
  getRuntimeDetailed: vi.fn(),
}));
vi.mock("@/lib/app-config/client", () => ({
  listRuntimeApps: mocks.listRuntimeApps,
  getRuntimeDetailed: mocks.getRuntimeDetailed,
}));

const appId = "33333333-3333-4333-8333-333333333333";

describe("app title", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("has a static placeholder before the app catalog loads", () => {
    expect(metadata.title).toBe("Ứng dụng · DigiX");
  });

  it("uses the running app name for its pages and nested modules", async () => {
    mocks.listRuntimeApps.mockResolvedValue([{ appId, name: "Nhân sự" }]);

    expect(await resolveAppName(appId)).toBe("Nhân sự");
  });

  it("resolves seed slugs to their configured app", async () => {
    vi.stubEnv("RUNTIME_ERP_APP_ID", appId);
    mocks.listRuntimeApps.mockResolvedValue([{ appId, name: "ERP" }]);

    expect(await resolveAppName("erp-a")).toBe("ERP");
  });

  it("uses the app runtime when the catalog does not include an open app", async () => {
    mocks.listRuntimeApps.mockResolvedValue([]);
    mocks.getRuntimeDetailed.mockResolvedValue({
      ok: true,
      app: { name: "Nhân sự" },
    });

    expect(await resolveAppName(appId)).toBe("Nhân sự");
  });

  it("uses the app runtime when the catalog request fails", async () => {
    mocks.listRuntimeApps.mockRejectedValue(new Error("Unavailable"));
    mocks.getRuntimeDetailed.mockResolvedValue({
      ok: true,
      app: { name: "ERP" },
    });

    expect(await resolveAppName(appId)).toBe("ERP");
  });

  it("falls back without exposing app IDs when the catalog is unavailable", async () => {
    mocks.listRuntimeApps.mockRejectedValue(new Error("Unavailable"));
    mocks.getRuntimeDetailed.mockResolvedValue({ ok: false, reason: "forbidden" });

    expect(await resolveAppName(appId)).toBe("Ứng dụng");
  });
});
