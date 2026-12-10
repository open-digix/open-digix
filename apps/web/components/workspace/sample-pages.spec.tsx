/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import AppsPage from "../../app/(workspace)/apps/page";
import TasksPage from "../../app/(workspace)/tasks/page";
import ReportsPage from "../../app/(workspace)/reports/page";
import SettingsView from "../../app/(workspace)/settings/SettingsView";
import { redirect } from "next/navigation";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/apps",
  useSearchParams: () => new URLSearchParams(),
  redirect: vi.fn(),
}));

vi.mock("../../lib/app-config/actions", () => ({
  listRuntimeAppsAction: vi.fn().mockResolvedValue([
    {
      appId: "11111111-1111-4111-8111-111111111111",
      version: 1,
      schemaVersion: "2.5",
      name: "Vật tư và mua hàng",
    },
    {
      appId: "22222222-2222-4222-8222-222222222222",
      version: 1,
      schemaVersion: "2.5",
      name: "Khách hàng của đội kinh doanh",
    },
  ]),
}));

describe("Workspace Pages", () => {
  it("AppsPage renders applications from GET /v1/runtime/apps", async () => {
    render(<AppsPage />);

    await waitFor(() => {
      expect(screen.getByText("Vật tư và mua hàng")).toBeInTheDocument();
      expect(
        screen.getByText("Khách hàng của đội kinh doanh")
      ).toBeInTheDocument();
    });
  });

  it("TasksPage redirects to /apps", async () => {
    await TasksPage();
    expect(redirect).toHaveBeenCalledWith("/apps");
  });

  it("ReportsPage redirects to /apps", async () => {
    await ReportsPage();
    expect(redirect).toHaveBeenCalledWith("/apps");
  });

  it("SettingsView renders configuration rows and operational rules", () => {
    // Trang Cài đặt là server component (đọc ngữ cảnh doanh nghiệp); kiểm phần hiển thị.
    render(<SettingsView />);
    expect(screen.getByTestId("tenant-members-admin-only")).toBeInTheDocument();

    expect(
      screen.getByText("Thiết lập không gian làm việc"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Nguyên tắc Không tự duyệt"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Lưu thay đổi"),
    ).not.toBeInTheDocument();
  });
});
