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
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import AppRenderer from "./AppRenderer";
import { MockDataSource } from "@/lib/app-runtime/data-source";
import { FIXTURE_ERP_A, FIXTURE_CRM_A } from "@/lib/app-runtime/fixtures";

const routerPush = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush }),
  useSearchParams: () => new URLSearchParams(),
}));

describe("AppRenderer", () => {
  const dataSource = new MockDataSource();

  it("khong hien ma vai tro runtime noi bo", () => {
    render(<AppRenderer app={FIXTURE_ERP_A} roleId="runtime-effective-access" dataSource={dataSource} />);
    expect(screen.queryByText(/runtime-effective-access/)).toBeNull();
  });

  it("render tên ứng dụng, danh sách tab trang và banner MẪU THỬ", () => {
    render(
      <AppRenderer
        app={FIXTURE_ERP_A}
        roleId="buyer"
        dataSource={dataSource}
      />,
    );

    expect(screen.getByText("Vật tư và mua hàng")).toBeDefined();
    expect(screen.getByTestId("mock-preview-banner")).toBeDefined();
    expect(screen.getByText("Yêu cầu mua")).toBeDefined();
    expect(screen.queryByText("Tồn kho")).toBeNull();
  });

  it("dùng header trang chuẩn cho runtime application", () => {
    render(
      <AppRenderer
        app={FIXTURE_ERP_A}
        roleId="buyer"
        dataSource={dataSource}
      />,
    );

    const header = screen.getByRole("banner");
    expect(header.className).toContain("page-header");
    expect(header.className).toContain("app-runtime-header");
    expect(screen.getByRole("heading", { level: 1, name: FIXTURE_ERP_A.name })).toBeDefined();
    expect(screen.getByText("ỨNG DỤNG")).toBeDefined();
  });

  it("chuyển trang khi bấm vào tab khác", () => {
    render(
      <AppRenderer
        app={FIXTURE_ERP_A}
        roleId="warehouse"
        dataSource={dataSource}
      />,
    );

    const stockTab = screen.getByRole("tab", { name: "Tồn kho" });
    fireEvent.click(stockTab);

    expect(stockTab.getAttribute("aria-current")).toBe("page");
  });

  it("ẩn các component không có quyền theo roleId (ví dụ buyer không thấy nút approve)", () => {
    const { queryByTestId } = render(
      <AppRenderer
        app={FIXTURE_ERP_A}
        roleId="buyer"
        dataSource={dataSource}
      />,
    );
    fireEvent.click(screen.getByText("Yêu cầu mua"));

    // buyer không có quyền erp.purchase_requests.approve
    expect(queryByTestId("action-approve_request")).toBeNull();

    // buyer có quyền erp.purchase_requests.create
    expect(queryByTestId("form-purchase_form")).not.toBeNull();
  });

  it("approver thấy nút approve nhưng không thấy form tạo mới", () => {
    const { queryByTestId } = render(
      <AppRenderer
        app={FIXTURE_ERP_A}
        roleId="approver"
        dataSource={dataSource}
      />,
    );
    fireEvent.click(screen.getByText("Yêu cầu mua"));

    // approver có quyền erp.purchase_requests.approve
    expect(queryByTestId("action-approve_request")).not.toBeNull();

    // approver không có quyền erp.purchase_requests.create
    expect(queryByTestId("form-purchase_form")).toBeNull();
  });

  it("keeps the attendance module out of the peer page tabs", () => {
    const app = {
      ...FIXTURE_ERP_A,
      features: [
        ...FIXTURE_ERP_A.features,
        { id: "hr.attendance", version: 1 },
      ],
      roles: [
        ...FIXTURE_ERP_A.roles,
        {
          id: "employee",
          permissions: ["hr.attendance.events.record_self"],
        },
      ],
    };
    render(<AppRenderer app={app} roleId="employee" dataSource={dataSource} />);
    expect(screen.queryByTestId("tab-attendance")).toBeNull();
  });

  it("opens the HR overview tab directly, without visiting the legacy overview route", () => {
    const app = {
      ...FIXTURE_ERP_A,
      features: [...FIXTURE_ERP_A.features, { id: "hr.employees", version: 1 }],
      pages: [
        // Trang Tổng quan cũ không có dữ liệu ERP/CRM -> thay bằng Tổng quan nhân sự.
        { ...FIXTURE_ERP_A.pages[0], id: "overview", path: "tong-quan", label: "Tổng quan", components: [] },
        { ...FIXTURE_ERP_A.pages[0], id: "employees", path: "nhan-su", label: "Hồ sơ nhân viên" },
      ],
    };
    render(
      <AppRenderer app={app} dataSource={dataSource} activePageId="employees" skipClientRoleFilter />,
    );

    fireEvent.click(screen.getByRole("tab", { name: "Tổng quan" }));

    expect(routerPush).toHaveBeenCalledWith(`/app/${app.appId}/tong-quan`);
  });

  it("keeps an ERP/CRM overview of a mixed HR app on its own route", () => {
    routerPush.mockClear();
    const app = {
      ...FIXTURE_ERP_A,
      features: [...FIXTURE_ERP_A.features, { id: "hr.employees", version: 1 }],
      pages: [
        { ...FIXTURE_ERP_A.pages[0], id: "overview", path: "tong-quan", label: "Tổng quan" },
        { ...FIXTURE_ERP_A.pages[0], id: "employees", path: "nhan-su", label: "Hồ sơ nhân viên" },
      ],
    };
    render(
      <AppRenderer app={app} dataSource={dataSource} activePageId="employees" skipClientRoleFilter />,
    );

    fireEvent.click(screen.getByRole("tab", { name: "Tổng quan" }));

    expect(routerPush).toHaveBeenCalledWith(`/app/${app.appId}/tong-quan`);
  });

  it("keeps non-HR overview tabs on their published route", () => {
    routerPush.mockClear();
    const app = {
      ...FIXTURE_ERP_A,
      pages: [
        { ...FIXTURE_ERP_A.pages[0], id: "overview", path: "tong-quan", label: "Tổng quan" },
        { ...FIXTURE_ERP_A.pages[0], id: "other", path: "khac", label: "Khác" },
      ],
    };
    render(
      <AppRenderer app={app} dataSource={dataSource} activePageId="other" skipClientRoleFilter />,
    );

    fireEvent.click(screen.getByRole("tab", { name: "Tổng quan" }));

    expect(routerPush).toHaveBeenCalledWith(`/app/${app.appId}/tong-quan`);
  });

  it("dùng cờ Chấm công truyền từ server cho Tổng quan, không tự đọc env ở client (tránh lỗi hydration)", () => {
    const app = {
      ...FIXTURE_ERP_A,
      features: [{ id: "hr.attendance", version: 1 }],
      pages: [
        { ...FIXTURE_ERP_A.pages[0], id: "tong-quan", path: "tong-quan", label: "Tổng quan", layout: "hpdi_overview", components: [] },
      ],
      roles: [{ id: "manager", permissions: ["hr.attendance.requests.approve"] }],
    } as typeof FIXTURE_ERP_A;
    const addons = { H: <div>Việc nhân sự MẪU THỬ</div> };
    // process.env.ATTENDANCE_ENABLED không có trong test (giống trình duyệt): vẫn phải theo prop.
    const on = render(
      <AppRenderer app={app} roleId="manager" dataSource={dataSource} activePageId="tong-quan" overviewZoneAddons={addons} attendanceEnabled />,
    );
    expect(screen.getByText("Việc nhân sự MẪU THỬ")).toBeInTheDocument();
    on.unmount();
    render(
      <AppRenderer app={app} roleId="manager" dataSource={dataSource} activePageId="tong-quan" overviewZoneAddons={addons} attendanceEnabled={false} />,
    );
    expect(screen.queryByText("Việc nhân sự MẪU THỬ")).toBeNull();
  });

  it("render ở viewport 375px thu gọn container và gán data-viewport=375", () => {
    render(
      <AppRenderer
        app={FIXTURE_CRM_A}
        roleId="sales"
        dataSource={dataSource}
        viewport="375"
      />,
    );

    const root = screen.getByTestId("app-renderer-root");
    expect(root.getAttribute("data-viewport")).toBe("375");
    expect(root.className).toContain("max-w-[375px]");
  });
});
