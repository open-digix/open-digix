/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { StrictMode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RuntimeMetaProvider, useRuntimeMeta } from "./RuntimeMetaProvider";

const mocks = vi.hoisted(() => ({
  meta: vi.fn(),
  pathname: vi.fn(() => "/app/app-a/cham-cong/shifts"),
}));
vi.mock("next/navigation", () => ({ usePathname: mocks.pathname }));
vi.mock("@/lib/app-config/actions", () => ({ getRuntimeMetaAction: mocks.meta }));

function Consumer({ name }: { name: string }) {
  const meta = useRuntimeMeta("app-a");
  return <span>{name}: {meta?.app?.name ?? "loading"}</span>;
}

describe("RuntimeMetaProvider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.meta.mockResolvedValue({ app: { name: "HR2" }, attendanceEnabled: true });
  });

  it("shares one request across shell consumers and Strict Mode replays", async () => {
    const view = (tenantId: string) => (
      <StrictMode>
        <RuntimeMetaProvider tenantId={tenantId} userId="user-a">
          <Consumer name="sidebar" />
          <Consumer name="topbar" />
          <Consumer name="assistant" />
        </RuntimeMetaProvider>
      </StrictMode>
    );
    const { rerender } = render(view("tenant-a"));
    expect(await screen.findByText("sidebar: HR2")).toBeTruthy();
    expect(mocks.meta).toHaveBeenCalledTimes(1);

    rerender(view("tenant-b"));
    await waitFor(() => expect(mocks.meta).toHaveBeenCalledTimes(2));
  });
});
