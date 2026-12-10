/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import AppPayrollPage from "./page";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
  getRuntimeDetailed: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}));

vi.mock("../../../../../lib/app-config/client", () => ({
  getRuntimeDetailed: mocks.getRuntimeDetailed,
}));

vi.mock("../../../../../components/payroll/PayrollWorkspace", () => ({
  default: ({ appId }: { appId: string }) => <div data-testid="payroll-ws">{appId}</div>,
}));

vi.mock("../../../../../components/attendance/AttendanceLoadingSkeleton", () => ({
  default: () => <div>loading</div>,
}));

describe("AppPayrollPage legacy ?tab= redirect", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getRuntimeDetailed.mockResolvedValue({
      ok: true,
      app: { name: "Nhân sự MẪU THỬ" },
    });
  });

  it("redirects legacy ?tab=periods&period=p1 to /tien-luong/ky-luong?period=p1", async () => {
    const element = await AppPayrollPage({
      params: Promise.resolve({ appId: "app-1" }),
      searchParams: Promise.resolve({ tab: "periods", period: "p1" }),
    });
    const AsyncContent = element.props.children.type;
    await expect(
      AsyncContent({
        params: Promise.resolve({ appId: "app-1" }),
        searchParams: Promise.resolve({ tab: "periods", period: "p1" }),
      }),
    ).rejects.toThrow("REDIRECT:/app/app-1/tien-luong/ky-luong?period=p1");
  });

  it("redirects legacy ?tab=run_detail&period=p1&run=r1 to /tien-luong/ky-luong?tab=run_detail&...", async () => {
    const element = await AppPayrollPage({
      params: Promise.resolve({ appId: "app-1" }),
      searchParams: Promise.resolve({ tab: "run_detail", period: "p1", run: "r1" }),
    });
    const AsyncContent = element.props.children.type;
    await expect(
      AsyncContent({
        params: Promise.resolve({ appId: "app-1" }),
        searchParams: Promise.resolve({ tab: "run_detail", period: "p1", run: "r1" }),
      }),
    ).rejects.toThrow(
      "REDIRECT:/app/app-1/tien-luong/ky-luong?tab=run_detail&period=p1&run=r1",
    );
  });

  it("renders PayrollWorkspace without redirect when no ?tab= is provided", async () => {
    const element = await AppPayrollPage({
      params: Promise.resolve({ appId: "app-1" }),
      searchParams: Promise.resolve({}),
    });
    const AsyncContent = element.props.children.type;
    const node = await AsyncContent({
      params: Promise.resolve({ appId: "app-1" }),
      searchParams: Promise.resolve({}),
    });
    render(node);
    expect(screen.getByTestId("payroll-ws")).toHaveTextContent("app-1");
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
