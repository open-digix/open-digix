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

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import AppSelect from "./AppSelect";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";
import AppPageContent from "../../app/(workspace)/app/[appId]/[[...page]]/AppPageContent";
import type { MeMembership, MeUser } from "../../lib/tenant/types";
import { FIXTURE_ERP_A } from "../../lib/app-runtime/fixtures";
import type { PublishedAppV25 } from "../../lib/app-runtime/types";

const ERP_ID = "11111111-1111-4111-8111-111111111111";
const CRM_ID = "22222222-2222-4222-8222-222222222222";
// App thật tạo từ Builder (không phải slug ứng dụng thử erp-a/crm-a)
const FORBIDDEN_APP_ID = "33333333-3333-4333-8333-333333333333";

// Bản runtime B11 trả về cho người mua: server đã bỏ trang "Tồn kho".
const ERP_FOR_BUYER: PublishedAppV25 = {
  ...FIXTURE_ERP_A,
  pages: FIXTURE_ERP_A.pages.filter((p) => p.id === "purchase"),
};

let currentMockPath = "/apps";
const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => currentMockPath,
  redirect: vi.fn(),
}));

const { mockApiCall, MockApiError } = vi.hoisted(() => {
  class MockApiError extends Error {
    constructor(
      public status: number,
      public code: string,
      message = code,
    ) {
      super(message);
    }
  }
  return { mockApiCall: vi.fn(), MockApiError };
});

vi.mock("../../lib/api/server", () => ({
  getTenantContext: vi.fn().mockResolvedValue({
    roles: ["buyer"],
    currentTenant: { id: "tenant-1", name: "Công ty Alpha" },
  }),
  apiCall: (...args: unknown[]) => mockApiCall(...args),
  ApiError: MockApiError,
}));

const mockGetRuntimeMetaAction = vi.fn();
const mockListRuntimeAppsAction = vi.fn();
vi.mock("../../lib/app-config/actions", () => ({
  getRuntimeMetaAction: (...args: unknown[]) => mockGetRuntimeMetaAction(...args),
  listRuntimeAppsAction: (...args: unknown[]) => mockListRuntimeAppsAction(...args),
}));

vi.mock("../../lib/app-sharing/client", () => ({
  listIncomingShares: vi.fn().mockResolvedValue({ items: [] }),
}));

const mockUser: MeUser = {
  id: "u-1",
  subject: "s-1",
  email: "test@example.com",
  displayName: "Nguyen Van A",
  status: "active",
};

const mockMemberships: MeMembership[] = [
  {
    id: "mem-1",
    tenant: { id: "tenant-1", slug: "alpha", name: "Công ty Alpha", status: "active" },
    roles: ["buyer"],
    status: "active",
  },
];

describe("WEB-F07 App Framework & Navigation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentMockPath = "/apps";
    mockGetRuntimeMetaAction.mockResolvedValue({ app: ERP_FOR_BUYER });
    mockListRuntimeAppsAction.mockResolvedValue([
      { appId: ERP_ID, version: 1, schemaVersion: "2.5", name: "Vật tư và mua hàng" },
      { appId: CRM_ID, version: 1, schemaVersion: "2.5", name: "Khách hàng" },
    ]);
    mockApiCall.mockImplementation(async (path: string) => {
      if (path === "/v1/apps") return [];
      if (path === `/v1/apps/${FORBIDDEN_APP_ID}/runtime`) {
        throw new MockApiError(403, "APP_PERMISSION_REQUIRED");
      }
      throw new MockApiError(404, "NOT_FOUND");
    });
  });

  describe("Sidebar", () => {
    it("renders brand logo linking to /apps instead of /dashboard", () => {
      render(
        <Sidebar
          roles={["buyer"]}
          isOpen={true}
          onClose={vi.fn()}
        />
      );

      const brandLink = screen.getByLabelText("Về danh mục ứng dụng DigiX Lab");
      expect(brandLink).toHaveAttribute("href", "/apps");
    });

    it("renders only system group when outside /app/[appId]", () => {
      currentMockPath = "/apps";
      render(
        <Sidebar
          roles={["buyer"]}
          isOpen={true}
          onClose={vi.fn()}
        />
      );

      // Nhãn nhóm "HỆ THỐNG" đứng trên Ứng dụng/Thiết kế ứng dụng/Cài đặt.
      expect(screen.getByText("HỆ THỐNG")).toHaveClass("nav-group-label");
      expect(screen.getByText("Ứng dụng")).toBeInTheDocument();
      // Trợ lý AI nằm trong từng ứng dụng (#194), không còn mục "Trợ lý" chung (#199)
      expect(screen.queryByText("Trợ lý")).not.toBeInTheDocument();
      expect(screen.getByText("Cài đặt")).toBeInTheDocument();

      // Obsolete items must be gone
      expect(screen.queryByText("Tổng quan")).not.toBeInTheDocument();
      expect(screen.queryByText("Việc của tôi")).not.toBeInTheDocument();
      expect(screen.queryByText("Hồ sơ của tôi")).not.toBeInTheDocument();
      expect(screen.queryByText("Báo cáo")).not.toBeInTheDocument();
    });

    it("renders the app pages returned by the runtime API (B11 already filtered by role)", async () => {
      currentMockPath = `/app/${ERP_ID}/purchase`;
      render(
        <Sidebar
          roles={["buyer"]}
          isOpen={true}
          onClose={vi.fn()}
        />
      );

      await waitFor(() => {
        expect(screen.getByText("Yêu cầu mua")).toBeInTheDocument();
      });
      expect(screen.queryByText("Tồn kho")).not.toBeInTheDocument();
      expect(mockGetRuntimeMetaAction).toHaveBeenCalledWith(ERP_ID);
    });

    it("shows 'Thiết kế ứng dụng' for designer role with new stroke icon", () => {
      render(
        <Sidebar
          roles={["designer"]}
          isOpen={true}
          onClose={vi.fn()}
        />
      );

      expect(screen.getByText("Thiết kế ứng dụng")).toBeInTheDocument();
    });
  });

  describe("Topbar & AppSelect", () => {
    it("renders AppSelect dropdown with published apps", async () => {
      currentMockPath = "/app/11111111-1111-4111-8111-111111111111";
      render(<AppSelect currentTenantId="tenant-1" />);

      await waitFor(() => {
        expect(screen.getByLabelText("Chọn ứng dụng")).toBeInTheDocument();
      });

      const select = screen.getByLabelText("Chọn ứng dụng") as HTMLSelectElement;
      expect(select.value).toBe("11111111-1111-4111-8111-111111111111");
    });

    it("switches app when selecting a different app", async () => {
      currentMockPath = "/app/11111111-1111-4111-8111-111111111111";
      render(<AppSelect currentTenantId="tenant-1" />);

      await waitFor(() => {
        expect(screen.getByLabelText("Chọn ứng dụng")).toBeInTheDocument();
      });

      const select = screen.getByLabelText("Chọn ứng dụng");
      fireEvent.change(select, {
        target: { value: "22222222-2222-4222-8222-222222222222" },
      });

      expect(mockPush).toHaveBeenCalledWith(
        "/app/22222222-2222-4222-8222-222222222222"
      );
    });

    it("Topbar displays breadcrumb with tenant and app name when in app", async () => {
      currentMockPath = "/app/11111111-1111-4111-8111-111111111111";
      render(
        <Topbar
          user={mockUser}
          activeMemberships={mockMemberships}
          currentTenantId="tenant-1"
          roles={["buyer"]}
          isSidebarOpen={false}
          onToggleSidebar={vi.fn()}
        />
      );

      await waitFor(() => {
        expect(screen.getAllByText("Công ty Alpha").length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText(/Vật tư và mua hàng v1/)).toBeInTheDocument();
      });
    });
  });

  describe("Route /app/[appId] Deep Link & Permission Protection", () => {
    it("renders safe state when app does not exist", async () => {
      const pageResult = await AppPageContent({
        params: Promise.resolve({ appId: "non-existent-app-id" }),
      });

      render(pageResult);

      expect(
        screen.getByText("Không tìm thấy hoặc bạn không có quyền xem")
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "Ứng dụng này không tồn tại hoặc tài khoản của bạn chưa được cấp quyền truy cập."
        )
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "Quay lại danh mục ứng dụng" })
      ).toHaveAttribute("href", "/apps");

      // Must not leak app name or technical error
      expect(screen.queryByText("non-existent-app-id")).not.toBeInTheDocument();
    });

    it("renders safe state when user does not have permission", async () => {
      // API runtime trả 403 cho CRM A với người mua
      const pageResult = await AppPageContent({
        params: Promise.resolve({ appId: FORBIDDEN_APP_ID }),
      });

      render(pageResult);

      expect(
        screen.getByText("Không tìm thấy hoặc bạn không có quyền xem")
      ).toBeInTheDocument();
      expect(screen.queryByText("Khách hàng của đội kinh doanh")).not.toBeInTheDocument();
    });
  });
});
