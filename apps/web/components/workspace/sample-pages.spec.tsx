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
      screen.getByText("Nguyên tắc Không tự duyệt (No Self-Approval)"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Lưu thay đổi"),
    ).not.toBeInTheDocument();
  });
});
