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

import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const mockPush = vi.fn();
let mockPathname = "/app/erp-a/purchase";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, refresh: vi.fn() }),
  usePathname: () => mockPathname,
  useSearchParams: () => new URLSearchParams(),
}));

const mockListRuntimeAppsAction = vi.fn();
vi.mock("../../lib/app-config/actions", () => ({
  listRuntimeAppsAction: (...args: unknown[]) =>
    mockListRuntimeAppsAction(...args),
}));

const mockClearAppScopedState = vi.fn();
vi.mock("../../lib/app-runtime/app-switch", () => ({
  clearAppScopedState: (...args: unknown[]) => mockClearAppScopedState(...args),
}));

const { mockApiCall } = vi.hoisted(() => ({ mockApiCall: vi.fn() }));

vi.mock("../../lib/api/server", () => ({
  getTenantContext: vi.fn().mockResolvedValue({
    roles: ["buyer"],
    currentTenant: { id: "t1", name: "Alpha" },
    currentMembership: { id: "m1" },
  }),
  apiCall: (...args: unknown[]) => mockApiCall(...args),
  ApiError: class ApiError extends Error {},
}));

vi.mock("../../lib/app-sharing/client", () => ({
  listIncomingShares: vi.fn().mockResolvedValue({ items: [] }),
}));

import AppSelect from "./AppSelect";
import AppPageContent from "../../app/(workspace)/app/[appId]/[[...page]]/AppPageContent";

describe("F07 AppSelect & Deep Link UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = "/app/erp-a/purchase";
  });

  it("AppSelect hiện 'Tên · vN' từ /v1/runtime/apps, xóa trạng thái khi đổi app và ẩn khi rỗng", async () => {
    // GET /v1/runtime/apps: mỗi app một dòng, đã là bản xuất bản mới nhất
    mockListRuntimeAppsAction.mockResolvedValueOnce([
      {
        appId: "11111111-1111-4111-8111-111111111111",
        version: 1,
        schemaVersion: "2.5",
        name: "Vật tư và mua hàng",
        pinnedCatalogVersion: "2.5.0",
        snapshotChecksum: "sha256:erp",
      },
      {
        appId: "22222222-2222-4222-8222-222222222222",
        version: 1,
        schemaVersion: "2.5",
        name: "Khách hàng",
        pinnedCatalogVersion: "2.5.0",
        snapshotChecksum: "sha256:crm",
      },
    ]);
    render(<AppSelect currentTenantId="t1" />);

    const select = (await screen.findByLabelText("Chọn ứng dụng")) as HTMLSelectElement;
    const optionTexts = Array.from(select.options).map((o) => o.text);
    expect(optionTexts).toEqual([
      "Vật tư và mua hàng · v1",
      "Khách hàng · v1",
    ]);
    // Nhận diện đúng app hiện tại dù URL dùng slug mẫu /app/erp-a/...
    expect(select.value).toBe("11111111-1111-4111-8111-111111111111");

    // Đổi app -> xóa trạng thái của app cũ rồi điều hướng
    fireEvent.change(select, {
      target: { value: "22222222-2222-4222-8222-222222222222" },
    });
    expect(mockClearAppScopedState).toHaveBeenCalledWith(
      "11111111-1111-4111-8111-111111111111",
    );
    expect(mockPush).toHaveBeenCalledWith(
      "/app/22222222-2222-4222-8222-222222222222",
    );
  });

  it("người dùng nghiệp vụ (buyer, không có app.draft.read) vẫn thấy app trong bộ chọn nhờ /v1/runtime/apps", async () => {
    mockPathname = "/app/5e843f69-13b6-4905-a36c-58361a4d8c63";
    mockListRuntimeAppsAction.mockResolvedValueOnce([
      {
        appId: "5e843f69-13b6-4905-a36c-58361a4d8c63",
        version: 2,
        schemaVersion: "2.5",
        name: "CRM Kinh doanh",
        pinnedCatalogVersion: null,
        snapshotChecksum: "sha256:crm",
      },
    ]);

    render(<AppSelect currentTenantId="t1" />);

    const select = (await screen.findByLabelText("Chọn ứng dụng")) as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.text)).toEqual([
      "CRM Kinh doanh · v2",
    ]);
    expect(select.value).toBe("5e843f69-13b6-4905-a36c-58361a4d8c63");
  });

  it("AppSelect ẩn im lặng khi danh sách rỗng", async () => {
    mockListRuntimeAppsAction.mockResolvedValueOnce([]);
    const { container } = render(<AppSelect currentTenantId="t1" />);
    await waitFor(() => {
      expect(mockListRuntimeAppsAction).toHaveBeenCalledTimes(1);
    });
    expect(container.querySelector('[data-testid="app-select"]')).toBeNull();
  });

  it("Deep link tới đường dẫn trang không tồn tại hiện màn an toàn + nút Về trang đầu tiên", async () => {
    const { FIXTURE_ERP_A } = await import("../../lib/app-runtime/fixtures");
    const APP_ID = "44444444-4444-4444-8444-444444444444";
    mockApiCall.mockResolvedValueOnce({ ...FIXTURE_ERP_A, appId: APP_ID });
    const jsx = await AppPageContent({
      params: Promise.resolve({
        appId: APP_ID,
        page: ["khong-ton-tai"],
      }),
    });
    render(jsx);

    expect(screen.getByTestId("app-page-forbidden-screen")).toBeTruthy();
    expect(
      screen.getByText("Bạn không có quyền xem trang này hoặc trang không tồn tại"),
    ).toBeTruthy();
    const backBtn = screen.getByTestId("btn-back-to-first-page");
    expect(backBtn.getAttribute("href")).toContain(
      "/app/44444444-4444-4444-8444-444444444444/",
    );
  });
});
