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
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import FormComponent from "./FormComponent";
import TableComponent from "./TableComponent";
import ActionComponent from "./ActionComponent";
import MetricComponent from "./MetricComponent";
import DetailComponent from "./DetailComponent";
import { MockDataSource } from "@/lib/app-runtime/data-source";
import type { NormalizedComponent } from "@/lib/app-runtime/types";
import { notifyEmployeeRecordsChanged } from "@/lib/employees/records-changed";

describe("components", () => {
  it("refreshes only the matching employee list after a successful import", async () => {
    const list = vi.fn()
      .mockResolvedValueOnce({ items: [{ id: "old", employeeCode: "NV-OLD", fullName: "Old" }], nextCursor: null })
      .mockResolvedValueOnce({ items: [{ id: "new", employeeCode: "NV-NEW", fullName: "New" }], nextCursor: null });
    const dataSource = { isMock: false, list } as unknown as import("@/lib/app-runtime/types").DataSource;
    const component: NormalizedComponent = {
      id: "table_import_refresh", type: "table", componentVersion: 1,
      featureId: "hr.employees", resource: "employees", zone: "main", order: 0, hidden: false,
    };
    render(<TableComponent component={component} dataSource={dataSource} appId="app-1" pageId="nhan-su" />);
    expect((await screen.findAllByText("NV-OLD")).length).toBeGreaterThan(0);
    fireEvent.change(screen.getByPlaceholderText("Tìm kiếm..."), { target: { value: "NV-NEW" } });
    act(() => notifyEmployeeRecordsChanged({ appId: "app-2", created: 1 }));
    expect(list).toHaveBeenCalledTimes(1);
    act(() => notifyEmployeeRecordsChanged({ appId: "app-1", created: 1 }));
    expect((await screen.findAllByText("NV-NEW")).length).toBeGreaterThan(0);
    expect(list).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status")).toHaveTextContent(/B\u1ed9 l\u1ecdc hi\u1ec7n t\u1ea1i c\u00f3 th\u1ec3 \u1ea9n/);
  });

  it("refreshes the employee list after a non-create change, including removal", async () => {
    const list = vi.fn()
      .mockResolvedValueOnce({ items: [{ id: "old", employeeCode: "NV-OLD", fullName: "Old" }] })
      .mockResolvedValueOnce({ items: [] });
    const component: NormalizedComponent = {
      id: "table_employee_changed", type: "table", componentVersion: 1,
      featureId: "hr.employees", resource: "employees", zone: "main", order: 0, hidden: false,
    };
    render(<TableComponent component={component} dataSource={{ list } as unknown as import("@/lib/app-runtime/types").DataSource} appId="app-1" />);
    expect((await screen.findAllByText("NV-OLD")).length).toBeGreaterThan(0);
    act(() => notifyEmployeeRecordsChanged({ appId: "app-1" }));
    await waitFor(() => expect(screen.queryByText("NV-OLD")).toBeNull());
    expect(list).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status")).toHaveTextContent("Danh sách nhân viên đã cập nhật.");
  });

  it("renders employee business columns without exposing the UUID", async () => {
    const employeeId = "11111111-1111-4111-8111-111111111111";
    const dataSource = {
      isMock: false,
      list: vi.fn().mockResolvedValue({
        items: [
          {
            id: employeeId,
            employeeCode: "NV-001",
            fullName: "Nguyen Van A",
            workEmail: "a@example.com",
            workPhone: "0900000000",
            departmentRef: "HR",
            employmentStatus: "active",
          },
        ],
        nextCursor: null,
      }),
      get: vi.fn(),
      submit: vi.fn(),
      runAction: vi.fn(),
    } as unknown as import("@/lib/app-runtime/types").DataSource;
    const component: NormalizedComponent = {
      id: "table_employees",
      type: "table",
      componentVersion: 1,
      featureId: "hr.employees",
      resource: "employees",
      zone: "main",
      order: 0,
      hidden: false,
    };

    render(
      <TableComponent
        component={component}
        dataSource={dataSource}
        appId="app-1"
        pageId="nhan-su"
      />,
    );

    expect((await screen.findAllByText("NV-001")).length).toBeGreaterThan(0);
    expect(screen.getByText("Mã nhân viên")).toBeInTheDocument();
    expect(screen.getByText("Họ và tên")).toBeInTheDocument();
    expect(screen.getByText("Email công việc")).toBeInTheDocument();
    expect(screen.queryByText(employeeId)).toBeNull();
  });

  it("recognizes an older employee resource alias from the returned contract", async () => {
    const employeeId = "22222222-2222-4222-8222-222222222222";
    const dataSource = {
      isMock: false,
      list: vi.fn().mockResolvedValue({
        items: [
          {
            id: employeeId,
            employeeCode: "NV-002",
            fullName: "Tran Thi B",
            workEmail: "b@example.com",
          },
        ],
        nextCursor: null,
      }),
      get: vi.fn(),
      submit: vi.fn(),
      runAction: vi.fn(),
    } as unknown as import("@/lib/app-runtime/types").DataSource;
    const component: NormalizedComponent = {
      id: "table_employee_alias",
      type: "table",
      componentVersion: 1,
      featureId: "hr.employee_records",
      resource: "employee-records",
      zone: "main",
      order: 0,
      hidden: false,
    };

    render(
      <TableComponent
        component={component}
        dataSource={dataSource}
        appId="app-1"
        pageId="nhan-su"
      />,
    );

    expect((await screen.findAllByText("NV-002")).length).toBeGreaterThan(0);
    expect(screen.getByText("Mã nhân viên")).toBeInTheDocument();
    expect(screen.queryByText(employeeId)).toBeNull();
  });

  it("FormComponent submit dữ liệu và hiển thị thông báo thành công", async () => {
    const dataSource = new MockDataSource();
    const comp: NormalizedComponent = {
      id: "form_1",
      type: "form",
      componentVersion: 1,
      featureId: "erp.purchase_requests",
      resource: "requests",
      action: "create",
      zone: "main",
      order: 0,
      hidden: false,
    };

    render(<FormComponent component={comp} dataSource={dataSource} />);

    // Đợi tải danh mục vật tư
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Lưu bản nháp" })).toBeDefined();
    });

    const submitBtn = screen.getByRole("button", { name: "Lưu bản nháp" });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeDefined();
      expect(screen.getByText(/thành công/i)).toBeDefined();
    });
  });

  it("FormComponent tạo nhân viên gửi đủ payload theo contract Employee", async () => {
    const dataSource = new MockDataSource();
    const submitSpy = vi
      .spyOn(dataSource, "submit")
      .mockResolvedValue({ success: true, message: "Đã lưu hồ sơ." });
    const comp: NormalizedComponent = {
      id: "form_employee",
      type: "form",
      componentVersion: 1,
      featureId: "hr.employees",
      resource: "employees",
      action: "create",
      zone: "main",
      order: 0,
      hidden: false,
    };

    render(<FormComponent component={comp} dataSource={dataSource} />);

    const codeInput = await screen.findByLabelText("Mã nhân viên *");
    fireEvent.change(codeInput, { target: { value: "NV-001" } });
    fireEvent.change(screen.getByLabelText("Họ và tên *"), {
      target: { value: "Nguyễn Văn A" },
    });
    fireEvent.change(screen.getByLabelText("Phòng ban"), {
      target: { value: "Kế toán" },
    });
    fireEvent.change(screen.getByLabelText("Hiệu lực từ *"), {
      target: { value: "2026-12-06T09:00" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Lưu dữ liệu" }));

    await waitFor(() => expect(submitSpy).toHaveBeenCalledOnce());
    expect(submitSpy).toHaveBeenCalledWith(
      "employees",
      "create",
      expect.objectContaining({
        employeeCode: "NV-001",
        fullName: "Nguyễn Văn A",
        departmentRef: "Kế toán",
        employmentStatus: "active",
        effectiveFrom: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
        effectiveTo: null,
      }),
      expect.objectContaining({ featureId: "hr.employees" }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Đã tạo hồ sơ nhân viên.");
  });

  it("hien thi loi trung ma nhan vien bang tieng Viet", async () => {
    const dataSource = new MockDataSource();
    const submitSpy = vi.spyOn(dataSource, "submit")
      .mockResolvedValueOnce({ success: false, status: 409, code: "EMPLOYEE_CODE_TAKEN", message: "duplicate key value violates unique constraint" })
      .mockResolvedValueOnce({ success: true, message: "Đã lưu" });
    const comp: NormalizedComponent = { id: "form_employee", type: "form", componentVersion: 1, featureId: "hr.employees", resource: "employees", action: "create", zone: "main", order: 0, hidden: false };
    render(<FormComponent component={comp} dataSource={dataSource} />);
    fireEvent.change(screen.getByLabelText("Mã nhân viên *"), { target: { value: "NV-001" } });
    fireEvent.change(screen.getByLabelText("Họ và tên *"), { target: { value: "Nguyễn Văn A" } });
    fireEvent.change(screen.getByLabelText("Hiệu lực từ *"), { target: { value: "2026-12-06T09:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu dữ liệu" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Mã nhân viên đã tồn tại trong ứng dụng này.");
    expect(screen.getByRole("alert")).not.toHaveTextContent("duplicate key");
    fireEvent.change(screen.getByLabelText("Mã nhân viên *"), { target: { value: "NV-002" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu dữ liệu" }));
    await waitFor(() => expect(submitSpy).toHaveBeenCalledTimes(2));
    expect(submitSpy.mock.calls[0][3]?.idempotencyKey).not.toBe(submitSpy.mock.calls[1][3]?.idempotencyKey);
  });

  it("hien thi loi trung SKU va dung key moi sau khi sua ma", async () => {
    const dataSource = new MockDataSource();
    const submitSpy = vi.spyOn(dataSource, "submit")
      .mockResolvedValueOnce({ success: false, status: 409, code: "MATERIAL_SKU_TAKEN", message: "duplicate key value violates unique constraint" })
      .mockResolvedValueOnce({ success: true, message: "Đã lưu" });
    const comp: NormalizedComponent = { id: "form_material", type: "form", componentVersion: 1, featureId: "erp.materials", resource: "materials", action: "create", zone: "main", order: 0, hidden: false };
    render(<FormComponent component={comp} dataSource={dataSource} />);
    fireEvent.change(screen.getByLabelText("Mã SKU vật tư *"), { target: { value: "VT-001" } });
    fireEvent.change(screen.getByLabelText("Tên vật tư *"), { target: { value: "Vật tư A" } });
    fireEvent.change(screen.getByLabelText("Đơn vị tính *"), { target: { value: "cái" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu dữ liệu" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Mã SKU đã tồn tại trong ứng dụng này.");
    expect(screen.getByRole("alert")).not.toHaveTextContent("duplicate key");
    fireEvent.change(screen.getByLabelText("Mã SKU vật tư *"), { target: { value: "VT-002" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu dữ liệu" }));
    await waitFor(() => expect(submitSpy).toHaveBeenCalledTimes(2));
    expect(submitSpy.mock.calls[0][3]?.idempotencyKey).not.toBe(submitSpy.mock.calls[1][3]?.idempotencyKey);
  });

  it("TableComponent hỗ trợ nút Tải thêm qua cursor mà không hiển thị tổng số", async () => {
    const dataSource = new MockDataSource();
    const comp: NormalizedComponent = {
      id: "table_1",
      type: "table",
      componentVersion: 1,
      featureId: "erp.materials",
      resource: "materials",
      zone: "main",
      order: 0,
      hidden: false,
    };

    render(<TableComponent component={comp} dataSource={dataSource} />);

    // Kiểm tra không có text "trang x / tổng y" hay tổng số bản ghi
    await waitFor(() => {
      expect(screen.getAllByText(/THEP-H150/)[0]).toBeDefined();
    });

    expect(screen.queryByText(/\/ tổng/i)).toBeNull();
  });

  it("ActionComponent mở ConfirmDialog và gọi runAction khi xác nhận", async () => {
    const dataSource = new MockDataSource();
    const comp: NormalizedComponent = {
      id: "action_1",
      type: "action",
      componentVersion: 1,
      featureId: "erp.purchase_requests",
      resource: "requests",
      action: "approve",
      zone: "side",
      order: 0,
      hidden: false,
    };

    render(<ActionComponent component={comp} dataSource={dataSource} />);

    const triggerBtn = screen.getByRole("button", { name: "Phê duyệt ngay" });
    fireEvent.click(triggerBtn);

    // ConfirmDialog phải mở ra
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeDefined();

    const confirmBtn = screen.getByRole("button", { name: "Xác nhận thực hiện" });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      const statusEl = screen.getByRole("status");
      expect(statusEl).toBeDefined();
      expect(statusEl.textContent).toContain("phê duyệt");
    });
  });

  it("ActionComponent voi du lieu that: huong dan mo ban ghi, khong co nut chay rong", () => {
    const dataSource = Object.assign(new MockDataSource(), { isMock: false });
    const comp: NormalizedComponent = {
      id: "action_2",
      type: "action",
      componentVersion: 1,
      featureId: "erp.purchase_requests",
      resource: "requests",
      action: "submit",
      zone: "main",
      order: 0,
      hidden: false,
    };
    render(<ActionComponent component={comp} dataSource={dataSource} />);
    expect(screen.getByText("Gửi duyệt")).toBeDefined();
    expect(screen.getByText(/Bấm vào một yêu cầu mua trong bảng/)).toBeDefined();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("MetricComponent hiển thị chỉ số tài nguyên", async () => {
    const dataSource = new MockDataSource();
    const comp: NormalizedComponent = {
      id: "metric_1",
      type: "metric",
      componentVersion: 1,
      featureId: "erp.materials",
      resource: "materials",
      zone: "main",
      order: 0,
      hidden: false,
    };

    render(<MetricComponent component={comp} dataSource={dataSource} />);

    await waitFor(() => {
      expect(screen.getByText("6")).toBeDefined(); // materials có 6 items
    });
  });

  it("DetailComponent hiển thị thông tin chi tiết bản ghi", async () => {
    const dataSource = new MockDataSource();
    const comp: NormalizedComponent = {
      id: "detail_1",
      type: "detail",
      componentVersion: 1,
      featureId: "erp.materials",
      resource: "materials",
      zone: "main",
      order: 0,
      hidden: false,
    };

    render(<DetailComponent component={comp} dataSource={dataSource} />);

    await waitFor(() => {
      expect(screen.getByText("THEP-H150")).toBeDefined();
    });
  });
});
