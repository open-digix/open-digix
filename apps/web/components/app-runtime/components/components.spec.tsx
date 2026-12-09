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
import MyTasksComponent from "./MyTasksComponent";
import { MockDataSource } from "@/lib/app-runtime/data-source";
import type { NormalizedComponent } from "@/lib/app-runtime/types";
import { notifyEmployeeRecordsChanged } from "@/lib/employees/records-changed";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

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

  it("does not expose workflow task UUIDs or role codes", async () => {
    const taskId = "33333333-3333-4333-8333-333333333333";
    const recordId = "44444444-4444-4444-8444-444444444444";
    const dataSource = {
      isMock: false,
      list: vi.fn().mockResolvedValue({
        items: [
          {
            taskId,
            businessRecordId: recordId,
            roleCode: "approver",
            requestStatus: "pending",
            dueAt: "2026-12-10T09:00:00.000Z",
          },
        ],
        nextCursor: null,
      }),
    } as unknown as import("@/lib/app-runtime/types").DataSource;
    const component: NormalizedComponent = {
      id: "table_tasks",
      type: "table",
      componentVersion: 1,
      featureId: "erp.purchase_requests",
      resource: "tasks",
      zone: "main",
      order: 0,
      hidden: false,
    };

    render(<TableComponent component={component} dataSource={dataSource} appId="app-1" pageId="purchase" />);

    expect(await screen.findByText("Người duyệt")).toBeInTheDocument();
    expect(screen.getAllByText("Chờ duyệt").length).toBeGreaterThan(0);
    expect(screen.queryByText(taskId)).toBeNull();
    expect(screen.queryByText(recordId)).toBeNull();
  });

  it("does not expose receipt and purchase request UUIDs", async () => {
    const receiptId = "55555555-5555-4555-8555-555555555555";
    const purchaseRequestId = "66666666-6666-4666-8666-666666666666";
    const dataSource = {
      isMock: false,
      list: vi.fn().mockResolvedValue({
        items: [{ id: receiptId, purchaseRequestId, createdAt: "2026-12-09T01:00:00.000Z" }],
        nextCursor: null,
      }),
    } as unknown as import("@/lib/app-runtime/types").DataSource;
    const component: NormalizedComponent = {
      id: "table_receipts",
      type: "table",
      componentVersion: 1,
      featureId: "erp.inventory",
      resource: "receipts",
      zone: "main",
      order: 0,
      hidden: false,
    };

    render(<TableComponent component={component} dataSource={dataSource} appId="app-1" pageId="nhap-kho" />);

    expect((await screen.findAllByText("Phiếu nhập kho")).length).toBeGreaterThan(0);
    expect(screen.getByText("Yêu cầu mua")).toBeInTheDocument();
    expect(screen.queryByText(receiptId)).toBeNull();
    expect(screen.queryByText(purchaseRequestId)).toBeNull();
  });

  it("filters technical fields from generic detail output", async () => {
    const technicalId = "77777777-7777-4777-8777-777777777777";
    const dataSource = {
      isMock: false,
      list: vi.fn().mockResolvedValue({
        items: [{ id: technicalId, status: "backend_only", name: "Bản ghi mẫu" }],
      }),
    } as unknown as import("@/lib/app-runtime/types").DataSource;

    render(
      <DetailComponent
        component={{
          id: "detail_generic",
          type: "detail",
          componentVersion: 1,
          featureId: "erp.materials",
          resource: "custom-records",
          zone: "main",
          order: 0,
          hidden: false,
        }}
        dataSource={dataSource}
      />,
    );

    expect(await screen.findByText("Bản ghi mẫu")).toBeInTheDocument();
    expect(screen.queryByText(technicalId)).toBeNull();
    expect(screen.getByText("Đang xử lý")).toBeInTheDocument();
  });

  it("uses a human task title instead of an id fragment", async () => {
    const taskId = "88888888-8888-4888-8888-888888888888";
    const dataSource = {
      isMock: false,
      list: vi.fn().mockResolvedValue({
        items: [{ id: taskId, status: "backend_only" }],
      }),
    } as unknown as import("@/lib/app-runtime/types").DataSource;

    render(
      <MyTasksComponent
        component={{
          id: "my_tasks",
          type: "my_tasks",
          componentVersion: 1,
          featureId: "erp.purchase_requests",
          resource: "tasks",
          zone: "main",
          order: 0,
          hidden: false,
        }}
        dataSource={dataSource}
        readOnlyPreview
      />,
    );

    expect(await screen.findByText("Công việc cần xử lý")).toBeInTheDocument();
    expect(screen.getByText(/Trạng thái:/)).toHaveTextContent("Đang xử lý");
    expect(screen.queryByText(taskId.slice(0, 8))).toBeNull();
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

  it("ActionComponent hiển thị nhãn tiếng Việt cho link_account thay vì mã kỹ thuật", () => {
    const dataSource = {
      isMock: false,
      list: vi.fn(),
    } as unknown as import("@/lib/app-runtime/types").DataSource;
    const comp: NormalizedComponent = {
      id: "emp_link_action",
      type: "action",
      componentVersion: 1,
      featureId: "hr.employees",
      resource: "employees",
      action: "link_account",
      zone: "main",
      order: 0,
      hidden: false,
    };

    render(<ActionComponent component={comp} dataSource={dataSource} />);
    expect(screen.getByText("Liên kết tài khoản")).toBeInTheDocument();
    expect(screen.queryByText(/link_account/i)).toBeNull();
  });
});
