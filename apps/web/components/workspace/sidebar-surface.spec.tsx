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

import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import Sidebar from "./Sidebar";
import { SurfaceProvider } from "./SurfaceProvider";

const mockUsePathname = vi.fn();
const mockGetRuntimeMetaAction = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("../../lib/app-config/actions", () => ({
  getRuntimeMetaAction: (...args: unknown[]) =>
    mockGetRuntimeMetaAction(...args),
}));

const APP_ID = "7b7b4d22-941a-4f13-a13e-2a5d28c4fa97";

const BASE_APP = {
  schemaVersion: "2.5" as const,
  tenantId: "01f19ae4-a31e-4fa4-a807-5ceda90fad71",
  appId: APP_ID,
  version: 1,
  name: "ERP A Demo",
  features: [{ id: "erp.materials", version: 1 }],
  pages: [
    {
      id: "purchase",
      label: "Yêu cầu mua",
      path: "purchase",
      layout: "single" as const,
      menuOrder: 0,
      components: [],
    },
  ],
};

describe("Sidebar theo be mat (WEB-SPLIT01)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("web cha (control) khong co muc Tro ly va van co Ung dung, Thiet ke, Cai dat", () => {
    mockUsePathname.mockReturnValue("/apps");

    render(
      <SurfaceProvider
        config={{
          surface: "control",
          controlUrl: "http://localhost:3000",
          appUrl: "http://localhost:3002",
        }}
      >
        <Sidebar roles={["tenant_admin"]} isOpen={true} onClose={() => {}} />
      </SurfaceProvider>,
    );

    expect(screen.getByText("HỆ THỐNG")).toHaveClass("nav-group-label");
    expect(screen.getByText("Ứng dụng")).toBeInTheDocument();
    expect(screen.getByText("Thiết kế ứng dụng")).toBeInTheDocument();
    expect(screen.getByText("Cài đặt")).toBeInTheDocument();
    expect(screen.queryByText("Trợ lý")).not.toBeInTheDocument();
    expect(screen.queryByText("Trợ lý AI")).not.toBeInTheDocument();
  });

  it("web con (app) hien Tro ly AI khi vai tro co ai.ask va co Ve trang quan ly", async () => {
    mockUsePathname.mockReturnValue(`/app/${APP_ID}/purchase`);
    mockGetRuntimeMetaAction.mockResolvedValue({
      app: {
        ...BASE_APP,
        roles: [
          {
            id: "buyer",
            permissions: ["erp.materials.materials.read", "ai.ask"],
          },
        ],
      },
    });

    render(
      <SurfaceProvider
        config={{
          surface: "app",
          controlUrl: "http://localhost:3000",
          appUrl: "http://localhost:3002",
        }}
      >
        <Sidebar roles={["buyer"]} isOpen={true} onClose={() => {}} />
      </SurfaceProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Yêu cầu mua")).toBeInTheDocument();
    });

    expect(screen.getByRole("link", { name: "Trợ lý AI" })).toHaveAttribute(
      "href",
      `/app/${APP_ID}/tro-ly`,
    );

    const backLink = screen.getByText("Về trang quản lý").closest("a");
    expect(backLink).toHaveAttribute("href", "http://localhost:3000/apps");
    // HỆ THỐNG nằm ngoài vùng cuộn, trong dock ghim đáy sidebar.
    expect(backLink?.closest(".side-dock")).not.toBeNull();
    expect(backLink?.closest(".side-nav")).toBeNull();
    expect(screen.queryByText("HỆ THỐNG")).not.toBeInTheDocument();
    expect(screen.queryByText("Thiết kế ứng dụng")).not.toBeInTheDocument();
  });

  it("web con (app) an Tro ly AI khi thieu ai.ask nhung van co Ve trang quan ly", async () => {
    mockUsePathname.mockReturnValue(`/app/${APP_ID}/purchase`);
    mockGetRuntimeMetaAction.mockResolvedValue({
      app: {
        ...BASE_APP,
        roles: [{ id: "buyer", permissions: ["erp.materials.materials.read"] }],
      },
    });

    render(
      <SurfaceProvider
        config={{
          surface: "app",
          controlUrl: "http://localhost:3000",
          appUrl: "http://localhost:3002",
        }}
      >
        <Sidebar roles={["buyer"]} isOpen={true} onClose={() => {}} />
      </SurfaceProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Yêu cầu mua")).toBeInTheDocument();
    });

    expect(screen.queryByText("Trợ lý AI")).not.toBeInTheDocument();
    expect(screen.getByText("Về trang quản lý")).toBeInTheDocument();
  });
  it("web con (app) van hien Tro ly AI khi runtime chua tra roles (B11 hien tai)", async () => {
    mockUsePathname.mockReturnValue(`/app/${APP_ID}/purchase`);
    mockGetRuntimeMetaAction.mockResolvedValue({ app: { ...BASE_APP } });

    render(
      <SurfaceProvider
        config={{
          surface: "app",
          controlUrl: "http://localhost:3000",
          appUrl: "http://localhost:3002",
        }}
      >
        <Sidebar roles={["buyer"]} isOpen={true} onClose={() => {}} />
      </SurfaceProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Yêu cầu mua")).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: "Trợ lý AI" })).toHaveAttribute(
      "href",
      `/app/${APP_ID}/tro-ly`,
    );
  });

  it("groups attendance resource pages under the Chấm công entry", async () => {
    mockUsePathname.mockReturnValue(`/app/${APP_ID}/cham-cong`);
    mockGetRuntimeMetaAction.mockResolvedValue({
      app: {
        ...BASE_APP,
        features: [{ id: "hr.attendance", version: 1 }],
        effectivePermissions: ["hr.attendance.requests.approve"],
        pages: [
          ...BASE_APP.pages,
          {
            id: "shifts",
            label: "Ca làm việc",
            path: "shifts",
            layout: "single" as const,
            menuOrder: 1,
            components: [
              {
                id: "shifts-table",
                type: "table",
                featureId: "hr.attendance",
                resource: "shifts",
              },
            ],
          },
          {
            id: "requests",
            label: "Đơn chấm công",
            path: "requests",
            layout: "single" as const,
            menuOrder: 2,
            components: [
              {
                id: "requests-table",
                type: "table",
                featureId: "hr.attendance",
                resource: "requests",
              },
            ],
          },
        ],
      },
    });

    render(
      <SurfaceProvider
        config={{
          surface: "app",
          controlUrl: "http://localhost:3000",
          appUrl: "http://localhost:3002",
        }}
      >
        <Sidebar roles={["admin"]} isOpen={true} onClose={() => {}} />
      </SurfaceProvider>,
    );

    const attendanceLink = await screen.findByRole("link", {
      name: "Chấm công",
    });
    expect(attendanceLink).toHaveAttribute("href", `/app/${APP_ID}/cham-cong`);
    expect(attendanceLink).toHaveAttribute("aria-current", "page");
    expect(attendanceLink).not.toHaveClass("has-active-child");
    expect(screen.getByRole("link", { name: "Ca làm việc" })).toHaveAttribute(
      "href",
       `/app/${APP_ID}/cham-cong/shifts`,
    );
    expect(screen.getByRole("link", { name: "Đơn chấm công" })).toHaveAttribute(
      "href",
       `/app/${APP_ID}/cham-cong/requests`,
    );
    expect(
      screen
        .getByLabelText("Các trang Chấm công")
        .querySelector('a[href$="/shifts"]'),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Việc cần duyệt" }))
      .toHaveAttribute("href", `/app/${APP_ID}/cham-cong/approvals`);
  });

  it.each(["shifts", "approvals"])(
    "highlights Chấm công as a parent, not another selected page, on %s",
    async (view) => {
      mockUsePathname.mockReturnValue(`/app/${APP_ID}/cham-cong/${view}`);
      mockGetRuntimeMetaAction.mockResolvedValue({
        app: {
          ...BASE_APP,
          features: [{ id: "hr.attendance", version: 1 }],
          effectivePermissions: ["hr.attendance.requests.approve"],
          pages: [
            ...BASE_APP.pages,
            {
              ...BASE_APP.pages[0],
              id: "shifts",
              label: "Ca làm việc",
              path: "shifts",
              components: [{ id: "shifts-table", type: "table", featureId: "hr.attendance", resource: "shifts" }],
            },
          ],
        },
      });

      render(
        <SurfaceProvider config={{
          surface: "app", controlUrl: "http://localhost:3000", appUrl: "http://localhost:3002",
        }}>
          <Sidebar roles={["admin"]} isOpen={true} onClose={() => {}} />
        </SurfaceProvider>,
      );

      const parent = await screen.findByRole("link", { name: "Chấm công" });
      expect(parent).toHaveClass("has-active-child");
      expect(parent).not.toHaveClass("active");
      expect(parent).not.toHaveAttribute("aria-current");
      const child = screen.getByRole("link", {
        name: view === "shifts" ? "Ca làm việc" : "Việc cần duyệt",
      });
      expect(child).toHaveClass("active");
      expect(child).toHaveAttribute("aria-current", "page");
    },
  );

  it("hiện Lịch ca / Lịch của tôi dưới Chấm công khi server bật cờ lịch ca", async () => {
    mockUsePathname.mockReturnValue(`/app/${APP_ID}/cham-cong/lich-ca`);
    const app = {
      ...BASE_APP,
      features: [{ id: "hr.attendance", version: 1 }],
      effectivePermissions: ["hr.attendance.assignments.read_team", "hr.attendance.assignments.read_self"],
    };
    mockGetRuntimeMetaAction.mockResolvedValue({ app, attendanceEnabled: true, attendanceScheduleEnabled: true });
    const view = render(
      <SurfaceProvider config={{
        surface: "app", controlUrl: "http://localhost:3000", appUrl: "http://localhost:3002",
      }}>
        <Sidebar roles={["admin"]} isOpen={true} onClose={() => {}} />
      </SurfaceProvider>,
    );
    const schedule = await screen.findByRole("link", { name: "Lịch ca" });
    expect(schedule).toHaveAttribute("href", `/app/${APP_ID}/cham-cong/lich-ca`);
    expect(schedule).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Lịch của tôi" }))
      .toHaveAttribute("href", `/app/${APP_ID}/cham-cong/lich-cua-toi`);
    expect(screen.getByRole("link", { name: "Chấm công" })).toHaveClass("has-active-child");
    view.unmount();

    mockGetRuntimeMetaAction.mockResolvedValue({ app, attendanceEnabled: true, attendanceScheduleEnabled: false });
    render(
      <SurfaceProvider config={{
        surface: "app", controlUrl: "http://localhost:3000", appUrl: "http://localhost:3002",
      }}>
        <Sidebar roles={["admin"]} isOpen={true} onClose={() => {}} />
      </SurfaceProvider>,
    );
    await screen.findByRole("link", { name: "Chấm công" });
    expect(screen.queryByRole("link", { name: "Lịch ca" })).not.toBeInTheDocument();
  });

  it("groups HR pages and removes duplicate generic payroll links", async () => {
    mockUsePathname.mockReturnValue(`/app/${APP_ID}/tien-luong`);
    mockGetRuntimeMetaAction.mockResolvedValue({
      app: {
        ...BASE_APP,
        features: [
          { id: "hr.employees", version: 1 },
          { id: "hr.payroll", version: 1 },
        ],
        pages: [
          { ...BASE_APP.pages[0], id: "overview", label: "Tổng quan",
            path: "overview", components: [
              { id: "overview-table", type: "table", featureId: "hr.employees", resource: "employees" },
            ] },
          { ...BASE_APP.pages[0], id: "employees", label: "Hồ sơ nhân viên",
            path: "nhan-su", components: [
              { id: "employees-table", type: "table", featureId: "hr.employees", resource: "employees" },
            ] },
          { ...BASE_APP.pages[0], id: "periods", label: "Kỳ lương",
            path: "ky-luong", components: [
              { id: "periods-table", type: "table", featureId: "hr.payroll", resource: "periods" },
            ] },
        ],
      },
    });
    render(
      <SurfaceProvider config={{
        surface: "app", controlUrl: "http://localhost:3000", appUrl: "http://localhost:3002",
      }}>
        <Sidebar roles={["employee"]} isOpen={true} onClose={() => {}} />
      </SurfaceProvider>,
    );

    expect(await screen.findByRole("link", { name: "Tổng quan" }))
      .toHaveAttribute("href", `/app/${APP_ID}/overview`);
    const appName = screen.getByTestId("sidebar-app-name");
    const overview = screen.getByRole("link", { name: "Tổng quan" });
    const hrLabel = screen.getByText("NHÂN SỰ");
    expect(
      appName.compareDocumentPosition(overview) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      overview.compareDocumentPosition(hrLabel) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Tổng quan" })).toHaveLength(1);
    expect(screen.queryByRole("link", { name: "Tổng quan nhân sự" })).toBeNull();
    expect(screen.getByRole("link", { name: "Hồ sơ nhân viên" }))
      .toHaveAttribute("href", `/app/${APP_ID}/nhan-su`);
    expect(screen.getByRole("link", { name: "Tiền lương" }))
      .toHaveAttribute("href", `/app/${APP_ID}/tien-luong`);
    expect(screen.queryByRole("link", { name: "Kỳ lương" })).toBeNull();
  });

  it("giu tab Ho so nhan vien active khi mo chi tiet ho so", async () => {
    mockUsePathname.mockReturnValue(`/app/${APP_ID}/nhan-su/emp-123`);
    mockGetRuntimeMetaAction.mockResolvedValue({
      app: {
        ...BASE_APP,
        features: [{ id: "hr.employees", version: 1 }],
        pages: [
          {
            ...BASE_APP.pages[0],
            id: "employees",
            label: "Hồ sơ nhân viên",
            path: "nhan-su",
            components: [
              {
                id: "employees-table",
                type: "table",
                featureId: "hr.employees",
                resource: "employees",
              },
            ],
          },
        ],
      },
    });

    render(
      <SurfaceProvider
        config={{
          surface: "app",
          controlUrl: "http://localhost:3000",
          appUrl: "http://localhost:3002",
        }}
      >
        <Sidebar roles={["employee"]} isOpen={true} onClose={() => {}} />
      </SurfaceProvider>,
    );

    const link = await screen.findByRole("link", { name: "Hồ sơ nhân viên" });
    expect(link).toHaveClass("active");
    expect(link).toHaveAttribute("aria-current", "page");
  });

  it("giu tab trang nghiep vu active khi mo chi tiet ban ghi", async () => {
    mockUsePathname.mockReturnValue(`/app/${APP_ID}/purchase/rec-123`);
    mockGetRuntimeMetaAction.mockResolvedValue({ app: BASE_APP });

    render(
      <SurfaceProvider
        config={{
          surface: "app",
          controlUrl: "http://localhost:3000",
          appUrl: "http://localhost:3002",
        }}
      >
        <Sidebar roles={["buyer"]} isOpen={true} onClose={() => {}} />
      </SurfaceProvider>,
    );

    const link = await screen.findByRole("link", { name: "Yêu cầu mua" });
    expect(link).toHaveClass("active");
    expect(link).toHaveAttribute("aria-current", "page");
  });

  it("slides the selected icon box to the next navigation item", () => {
    const bounds = vi.spyOn(Element.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: Element) {
        const href = this.closest("a")?.getAttribute("href");
        const top = href === "/settings" ? 240 : href === "/apps" ? 120 : 0;
        return {
          left: href ? 24 : 0,
          top,
          width: href ? 18 : 0,
          height: href ? 18 : 0,
        } as DOMRect;
      });
    try {
      mockUsePathname.mockReturnValue("/apps");
      const renderSidebar = () => (
        <SurfaceProvider config={{
          surface: "control", controlUrl: "http://localhost:3000", appUrl: "http://localhost:3002",
        }}>
          <Sidebar roles={[]} isOpen={true} onClose={() => {}} />
        </SurfaceProvider>
      );
      const view = render(renderSidebar());
      const indicator = view.container.querySelector(".nav-active-indicator");
      expect(indicator).toHaveStyle({ transform: "translate(16px, 112px)" });

      mockUsePathname.mockReturnValue("/settings");
      view.rerender(renderSidebar());
      expect(screen.getByRole("link", { name: "Cài đặt" }))
        .toHaveAttribute("aria-current", "page");
      expect(view.container.querySelector(".nav-active-indicator"))
        .toHaveStyle({ transform: "translate(16px, 232px)" });
      expect(view.container.querySelectorAll(".nav-active-indicator")).toHaveLength(1);
    } finally {
      bounds.mockRestore();
    }
  });
});
