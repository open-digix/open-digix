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
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { AppRole, DataSource } from "@/lib/app-runtime/types";
import RecordDetailView from "./RecordDetailView";
import { listEmployeeApproversAction, listEmployeeRolesAction } from "@/lib/employees/actions";
import { resetTenantMemberPasswordAction } from "@/lib/tenant-members/actions";
import { subscribeEmployeeRecordsChanged } from "@/lib/employees/records-changed";

vi.mock("@/lib/tenant-members/actions", () => ({
  resetTenantMemberPasswordAction: vi.fn(),
}));

vi.mock("@/lib/employees/actions", () => ({
  listEmployeeRolesAction: vi.fn().mockResolvedValue({ ok: true, roles: [{ code: "hr_employee", name: "Nhân viên" }] }),
  listEmployeeApproversAction: vi.fn().mockResolvedValue({ ok: true, memberships: [] }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

describe("Employee detail", () => {
  it("xóa mềm chỉ khi có quyền, lý do và phiên bản; thông báo bảng cập nhật", async () => {
    const appId = "22222222-2222-4222-8222-222222222222";
    const employee = { id: "11111111-1111-4111-8111-111111111111", employeeCode: "EMP-001", fullName: "Nguyễn A", lockVersion: 3 };
    const runAction = vi.fn().mockResolvedValue({ success: true, data: employee });
    const dataSource = { get: vi.fn().mockResolvedValue(employee), runAction, list: vi.fn() } as unknown as DataSource;
    const props = { appId, pageId: "employees", recordId: employee.id, resource: "employees", featureId: "hr.employees", dataSource };
    const noPermission = render(<RecordDetailView {...props} currentRole={{ id: "employee", permissions: [] }} />);
    await screen.findByText("EMP-001");
    expect(screen.queryByTestId("employee-delete-panel")).toBeNull();
    noPermission.unmount();

    const onChange = vi.fn();
    const unsubscribe = subscribeEmployeeRecordsChanged(onChange);
    try {
      render(<RecordDetailView {...props} currentRole={{ id: "hr_manager", permissions: ["hr.employees.employees.delete"] }} />);
      const panel = await screen.findByTestId("employee-delete-panel");
      fireEvent.click(within(panel).getByRole("button", { name: "Xóa nhân viên" }));
      fireEvent.click(within(panel).getByRole("button", { name: "Xác nhận xóa" }));
      expect(await within(panel).findByRole("alert")).toHaveTextContent("Vui lòng nhập lý do");
      expect(runAction.mock.calls.filter((call) => call[1] === "soft_delete")).toHaveLength(0);
      fireEvent.change(within(panel).getByLabelText("Lý do xóa *"), { target: { value: "Đã nghỉ việc" } });
      fireEvent.click(within(panel).getByRole("button", { name: "Xác nhận xóa" }));
      await waitFor(() => expect(runAction).toHaveBeenCalledWith(
        "employees", "soft_delete",
        { id: employee.id, reason: "Đã nghỉ việc", expectedVersion: 3 },
        expect.objectContaining({ expectedVersion: 3, featureId: "hr.employees", idempotencyKey: expect.any(String) }),
      ));
      await waitFor(() => expect(onChange).toHaveBeenCalled());
    } finally {
      unsubscribe();
    }
  });

  it("giu muc mat khau tam sau khi tai lai va cap lai mat khau theo luong quan tri", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    const membershipId = "44444444-4444-4444-8444-444444444444";
    const employee = { id: "11111111-1111-4111-8111-111111111111", employeeCode: "EMP-001", fullName: "Nguyễn A", accountMembershipId: membershipId, employmentStatus: "active", lockVersion: 1 };
    const dataSource = { get: vi.fn().mockResolvedValue(employee), runAction: vi.fn().mockResolvedValue({ success: true, data: {} }), list: vi.fn() } as unknown as DataSource;
    vi.mocked(resetTenantMemberPasswordAction).mockResolvedValueOnce({ ok: true, data: { membershipId, temporaryPassword: "New-Temp-123!" } });
    const props = { appId: "22222222-2222-4222-8222-222222222222", pageId: "employees", recordId: employee.id, resource: "employees", featureId: "hr.employees", dataSource, userRoles: ["tenant_admin"] };
    const first = render(<RecordDetailView {...props} />);
    const panel = await screen.findByTestId("employee-account-password-panel");
    expect(panel).toHaveTextContent("Không thể xem lại mật khẩu tạm đã cấp trước đó.");
    expect(screen.getByTestId("record-hpdi-d")).toHaveTextContent("Đang làm việc");
    expect(screen.getByTestId("record-hpdi-d")).not.toHaveTextContent("active");
    first.unmount();
    render(<RecordDetailView {...props} />);
    await screen.findByTestId("employee-account-password-panel");
    fireEvent.click(screen.getByRole("button", { name: "Cấp lại mật khẩu tạm" }));
    expect(resetTenantMemberPasswordAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận" }));
    expect(await screen.findByText("New-Temp-123!")).toBeInTheDocument();
    expect(resetTenantMemberPasswordAction).toHaveBeenCalledWith(membershipId);
    fireEvent.click(screen.getByTestId("btn-copy-employee-credentials"));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith("Mật khẩu tạm: New-Temp-123!"),
    );
  });
  it("chon nguoi duyet bang ten va email, giu nguyen lien ket tai khoan", async () => {
    vi.mocked(listEmployeeApproversAction).mockResolvedValueOnce({ ok: true, memberships: [{ membershipId: "33333333-3333-4333-8333-333333333333", name: "Trần Quản Lý", email: "manager@example.com" }] });
    const employee = { id: "11111111-1111-4111-8111-111111111111", employeeCode: "EMP-001", fullName: "Nguyễn A", accountMembershipId: "44444444-4444-4444-8444-444444444444", approverMembershipId: null, effectiveFrom: "2026-12-01T00:00:00.000Z", lockVersion: 1 };
    const runAction = vi.fn().mockResolvedValue({ success: true, data: employee });
    render(<RecordDetailView appId="22222222-2222-4222-8222-222222222222" pageId="employees" recordId={employee.id} resource="employees" featureId="hr.employees" dataSource={{ get: vi.fn().mockResolvedValue(employee), runAction, list: vi.fn() } as unknown as DataSource} currentRole={{ id: "hr_manager", permissions: ["hr.employees.employees.update"] }} />);
    const panel = await screen.findByTestId("employee-edit-panel");
    fireEvent.click(panel.querySelector("button") as HTMLButtonElement);
    const select = await screen.findByLabelText("Người duyệt");
    expect(select).toContainHTML("Trần Quản Lý · manager@example.com");
    expect(panel.querySelector('input[name="accountMembershipId"]')).toBeNull();
    expect(panel.querySelector('input[value="44444444-4444-4444-8444-444444444444"]')).toBeNull();
    expect(panel).not.toHaveTextContent("Membership tài khoản");
    fireEvent.change(select, { target: { value: "33333333-3333-4333-8333-333333333333" } });
    fireEvent.submit(panel.querySelector("form") as HTMLFormElement);
    await waitFor(() => expect(runAction).toHaveBeenCalledWith("employees", "update", expect.objectContaining({ approverMembershipId: "33333333-3333-4333-8333-333333333333" }), expect.anything()));
    expect(runAction.mock.calls.find((call) => call[1] === "update")?.[2]).not.toHaveProperty("accountMembershipId");
  });

  it("gắn tài khoản có sẵn bằng tên/email, gửi đúng thành viên và phiên bản", async () => {
    const memberId = "55555555-5555-4555-8555-555555555555";
    vi.mocked(listEmployeeApproversAction).mockResolvedValueOnce({
      ok: true,
      memberships: [{ membershipId: memberId, name: "Nhân viên MẪU THỬ", email: "nv.mauthu@example.com" }],
    });
    const employee = { id: "11111111-1111-4111-8111-111111111111", employeeCode: "EMP-001", fullName: "Nguyễn A", accountMembershipId: null, lockVersion: 4 };
    const linked = { ...employee, accountMembershipId: memberId, lockVersion: 5 };
    const get = vi.fn().mockResolvedValueOnce(employee).mockResolvedValue(linked);
    const runAction = vi.fn().mockResolvedValue({ success: true, data: linked });
    render(
      <RecordDetailView
        appId="22222222-2222-4222-8222-222222222222" pageId="employees" recordId={employee.id}
        resource="employees" featureId="hr.employees"
        dataSource={{ get, runAction, list: vi.fn() } as unknown as DataSource}
        currentRole={{ id: "hr_manager", permissions: ["hr.employees.employees.link_account", "hr.employees.employees.update"] }}
      />,
    );
    // Không cần Quản trị doanh nghiệp: chỉ thấy nút gắn, không thấy nút tạo tài khoản mới.
    fireEvent.click(await screen.findByTestId("btn-link-existing-account"));
    expect(screen.queryByRole("button", { name: "Tạo tài khoản" })).toBeNull();
    const panel = await screen.findByTestId("employee-link-panel");
    const submit = within(panel).getByRole("button", { name: "Gắn tài khoản" });
    expect(submit).toBeDisabled();
    const select = within(panel).getByLabelText("Thành viên *");
    expect(select).toContainHTML("Nhân viên MẪU THỬ · nv.mauthu@example.com");
    fireEvent.change(select, { target: { value: memberId } });
    fireEvent.submit(panel.querySelector("form") as HTMLFormElement);
    await waitFor(() => expect(runAction).toHaveBeenCalledWith(
      "employees", "link-account",
      { id: employee.id, membershipId: memberId, expectedVersion: 4 },
      expect.objectContaining({ expectedVersion: 4, featureId: "hr.employees", idempotencyKey: expect.any(String) }),
    ));
    expect(await screen.findByText("Đã gắn tài khoản có sẵn vào hồ sơ nhân viên.")).toBeInTheDocument();
  });

  it("báo lỗi tiếng Việt khi thành viên đã gắn với nhân viên khác", async () => {
    vi.mocked(listEmployeeApproversAction).mockResolvedValueOnce({
      ok: true,
      memberships: [{ membershipId: "55555555-5555-4555-8555-555555555555", name: "Nhân viên MẪU THỬ", email: null }],
    });
    const employee = { id: "11111111-1111-4111-8111-111111111111", employeeCode: "EMP-001", fullName: "Nguyễn A", accountMembershipId: null, lockVersion: 1 };
    const runAction = vi.fn((_: string, action: string) => Promise.resolve(
      action === "link-account"
        ? { success: false, status: 409, code: "MEMBERSHIP_ALREADY_LINKED", message: "English" }
        : { success: true, data: {} },
    ));
    render(
      <RecordDetailView
        appId="22222222-2222-4222-8222-222222222222" pageId="employees" recordId={employee.id}
        resource="employees" featureId="hr.employees"
        dataSource={{ get: vi.fn().mockResolvedValue(employee), runAction, list: vi.fn() } as unknown as DataSource}
        currentRole={{ id: "hr_manager", permissions: ["hr.employees.employees.link_account", "hr.employees.employees.update"] }}
      />,
    );
    fireEvent.click(await screen.findByTestId("btn-link-existing-account"));
    const panel = await screen.findByTestId("employee-link-panel");
    fireEvent.change(within(panel).getByLabelText("Thành viên *"), { target: { value: "55555555-5555-4555-8555-555555555555" } });
    fireEvent.submit(panel.querySelector("form") as HTMLFormElement);
    expect(await screen.findByText("Thành viên này đã liên kết với nhân viên khác.")).toBeInTheDocument();
    expect(screen.queryByText("English")).toBeNull();
  });

  it("hien thi loi tieng Viet khi khong tai duoc role", async () => {
    vi.mocked(listEmployeeRolesAction).mockResolvedValueOnce({ ok: false, roles: [], error: "Không thể tải danh sách vai trò của ứng dụng." });
    const employee = { id: "11111111-1111-4111-8111-111111111111", employeeCode: "EMP-001", fullName: "Nguyễn A", accountMembershipId: null, workEmail: "a@example.com", lockVersion: 1 };
    render(<RecordDetailView appId="22222222-2222-4222-8222-222222222222" pageId="employees" recordId={employee.id} resource="employees" featureId="hr.employees" dataSource={{ get: vi.fn().mockResolvedValue(employee), runAction: vi.fn().mockResolvedValue({ success: true, data: {} }), list: vi.fn() } as unknown as DataSource} userRoles={["tenant_admin"]} />);
    await screen.findByTestId("employee-provision-panel");
    fireEvent.click(screen.getByRole("button", { name: "Tạo tài khoản" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Không thể tải danh sách vai trò của ứng dụng.");
    expect(screen.getByRole("button", { name: "Tạo và liên kết" })).toBeDisabled();
  });

  it.each([
    ["APP_ROLE_NOT_FOUND", "Vai trò không hợp lệ trong ứng dụng này."],
    ["FORBIDDEN", "Bạn không có quyền thực hiện thao tác này."],
  ])("hien thi loi %s khi cap tai khoan", async (code, message) => {
    const employee = { id: "11111111-1111-4111-8111-111111111111", employeeCode: "EMP-001", fullName: "Nguyễn A", accountMembershipId: null, workEmail: "a@example.com", lockVersion: 1 };
    const runAction = vi.fn((_: string, action: string) => Promise.resolve(action === "history" ? { success: true, data: {} } : { success: false, status: code === "FORBIDDEN" ? 403 : 400, code, message: "English server error" }));
    render(<RecordDetailView appId="22222222-2222-4222-8222-222222222222" pageId="employees" recordId={employee.id} resource="employees" featureId="hr.employees" dataSource={{ get: vi.fn().mockResolvedValue(employee), runAction, list: vi.fn() } as unknown as DataSource} userRoles={["tenant_admin"]} />);
    await screen.findByTestId("employee-provision-panel");
    fireEvent.click(screen.getByRole("button", { name: "Tạo tài khoản" }));
    fireEvent.change(await screen.findByLabelText("Vai trò ứng dụng *"), { target: { value: "hr_employee" } });
    fireEvent.submit(screen.getByTestId("employee-provision-panel").querySelector("form") as HTMLFormElement);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText("English server error")).not.toBeInTheDocument();
  });
  it("hien thi thong tin nghiep vu va an UUID vao chi tiet ky thuat", async () => {
    const employee = {
      id: "11111111-1111-4111-8111-111111111111",
      tenantId: "22222222-2222-4222-8222-222222222222",
      applicationId: "33333333-3333-4333-8333-333333333333",
      applicationVersionId: "44444444-4444-4444-8444-444444444444",
      employeeCode: "EMP-001",
      fullName: "Nguyen Van A",
      workEmail: "a@example.com",
      workPhone: "0900000000",
      departmentRef: "HR",
      positionRef: "Manager",
      employmentStatus: "active",
      effectiveFrom: "2026-12-01T00:00:00.000Z",
      effectiveTo: null,
      lockVersion: 1,
    };
    const dataSource = {
      isMock: false,
      get: vi.fn().mockResolvedValue(employee),
      list: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
      submit: vi.fn(),
      runAction: vi.fn().mockResolvedValue({ success: true, data: {} }),
    } as unknown as DataSource;

    render(
      <RecordDetailView
        appId={employee.applicationId}
        pageId="employees"
        recordId={employee.id}
        resource="employees"
        featureId="hr.employees"
        dataSource={dataSource}
      />,
    );

    expect((await screen.findAllByText("Nguyen Van A")).length).toBeGreaterThan(0);
    expect(screen.getByText("EMP-001")).toBeInTheDocument();
    const technicalDetails = screen.getByTestId("employee-technical-details");
    expect(technicalDetails).not.toHaveAttribute("open");
    const mainInfo = screen.getByTestId("record-hpdi-d");
    expect(mainInfo).not.toHaveTextContent(employee.tenantId);
    expect(mainInfo).not.toHaveTextContent(employee.applicationId);
  });

  it("cho phep cap nhat nhan vien voi lock version", async () => {
    const employee = {
      id: "11111111-1111-4111-8111-111111111111",
      employeeCode: "EMP-001",
      fullName: "Nguyen Van A",
      workEmail: "a@example.com",
      workPhone: "0900000000",
      departmentRef: "HR",
      positionRef: "Manager",
      accountMembershipId: null,
      approverMembershipId: null,
      employmentStatus: "active",
      effectiveFrom: "2026-12-01T00:00:00.000Z",
      effectiveTo: null,
      lockVersion: 3,
    };
    const runAction = vi.fn((resourceName: string, actionName: string) =>
      actionName === "history"
        ? Promise.resolve({ success: true, data: {} })
        : Promise.resolve({
            success: true,
            data: { ...employee, fullName: "Nguyen Van B", lockVersion: 4 },
          }),
    );
    const dataSource = {
      isMock: false,
      get: vi.fn().mockResolvedValue(employee),
      list: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
      submit: vi.fn(),
      runAction,
    } as unknown as DataSource;
    const role: AppRole = {
      id: "hr_manager",
      permissions: [
        "hr.employees.employees.read",
        "hr.employees.employees.update",
      ],
    };

    render(
      <RecordDetailView
        appId="22222222-2222-4222-8222-222222222222"
        pageId="employees"
        recordId={employee.id}
        resource="employees"
        featureId="hr.employees"
        dataSource={dataSource}
        currentRole={role}
      />
    );

    const panel = await screen.findByTestId("employee-edit-panel");
    runAction.mockClear();
    fireEvent.click(panel.querySelector("button") as HTMLButtonElement);
    fireEvent.change(await screen.findByDisplayValue("Nguyen Van A"), {
      target: { value: "Nguyen Van B" },
    });
    fireEvent.submit(panel.querySelector("form") as HTMLFormElement);

    await waitFor(() => expect(runAction.mock.calls.filter((call) => call[1] === "update")).toHaveLength(1));
    expect(runAction).toHaveBeenCalledWith(
      "employees",
      "update",
      expect.objectContaining({
        id: employee.id,
        fullName: "Nguyen Van B",
        expectedVersion: 3,
      }),
      expect.objectContaining({
        featureId: "hr.employees",
        expectedVersion: 3,
      })
    );
  });

  it("cho phep quan tri vien tao tai khoan va nhan mat khau tam mot lan", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    vi.mocked(listEmployeeRolesAction).mockResolvedValueOnce({ ok: true, roles: [
      { code: "designer", name: "Designer", isSystem: true },
      { code: "publisher", name: "Publisher", isSystem: true },
      { code: "approver", name: "approver", isSystem: false },
      { code: "buyer", name: "buyer", isSystem: false },
      { code: "hr_manager", name: "hr_manager", isSystem: false },
      { code: "payroll_maker", name: "payroll_maker", isSystem: false },
      { code: "sales", name: "sales", isSystem: false },
      { code: "warehouse", name: "warehouse", isSystem: false },
      { code: "hr_employee", name: "hr_employee", isSystem: false },
    ] });
    const employee = {
      id: "11111111-1111-4111-8111-111111111111",
      employeeCode: "EMP-001",
      fullName: "Nguyen Van A",
      workEmail: "a@example.com",
      accountMembershipId: null,
      lockVersion: 2,
      employmentStatus: "active",
      effectiveFrom: "2026-12-01T00:00:00.000Z",
      effectiveTo: null,
    };
    const runAction = vi.fn((resourceName: string, actionName: string) =>
      actionName === "history"
        ? Promise.resolve({ success: true, data: {} })
        : Promise.resolve({
            success: true,
            data: {
              ...employee,
              username: "emp-001",
              temporaryPassword: "Temp-12345!",
            },
          }),
    );
    const dataSource = {
      isMock: false,
      get: vi.fn().mockResolvedValue(employee),
      list: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
      submit: vi.fn(),
      runAction,
    } as unknown as DataSource;
    const role: AppRole = {
      id: "hr_manager",
      permissions: [
        "hr.employees.employees.read",
        "hr.employees.employees.link_account",
      ],
    };

    render(
      <RecordDetailView
        appId="22222222-2222-4222-8222-222222222222"
        pageId="employees"
        recordId={employee.id}
        resource="employees"
        featureId="hr.employees"
        dataSource={dataSource}
        currentRole={role}
        userRoles={["tenant_admin"]}
      />,
    );

    const panel = await screen.findByTestId("employee-provision-panel");
    fireEvent.click(screen.getByRole("button", { name: "Tạo tài khoản" }));
    expect(await screen.findByRole("option", { name: "Nhân viên" })).toHaveValue("hr_employee");
    for (const [name, code] of [["Thiết kế", "designer"], ["Xuất bản", "publisher"], ["Người duyệt", "approver"], ["Người mua hàng", "buyer"], ["Quản lý nhân sự", "hr_manager"], ["Người lập lương", "payroll_maker"], ["Nhân viên kinh doanh", "sales"], ["Thủ kho", "warehouse"]]) {
      expect(screen.getByRole("option", { name })).toHaveValue(code);
    }
    fireEvent.change(await screen.findByLabelText("Vai trò ứng dụng *"), {
      target: { value: "hr_employee" },
    });
    fireEvent.submit(panel.querySelector("form") as HTMLFormElement);

    await waitFor(() =>
      expect(runAction).toHaveBeenCalledWith(
        "employees",
        "provision-account",
        expect.objectContaining({
          id: employee.id,
          username: "emp-001",
          roleCode: "hr_employee",
          expectedVersion: 2,
        }),
        expect.objectContaining({ featureId: "hr.employees", expectedVersion: 2 }),
      ),
    );
    expect(await screen.findByTestId("employee-provisioned-credentials")).toHaveTextContent(
      "Temp-12345!",
    );
    fireEvent.click(screen.getByTestId("btn-copy-employee-credentials"));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        "Tên đăng nhập: emp-001\nMật khẩu tạm: Temp-12345!",
      ),
    );
    expect(screen.getByTestId("btn-copy-employee-credentials")).toHaveTextContent(
      "Đã sao chép",
    );
  });

  it("hien thi luong cap tai khoan cho tenant admin khi runtime khong tra app role", async () => {
    const employee = {
      id: "11111111-1111-4111-8111-111111111111",
      employeeCode: "EMP-002",
      fullName: "Nguyen Van B",
      accountMembershipId: null,
      lockVersion: 1,
    };
    const dataSource = {
      isMock: false,
      get: vi.fn().mockResolvedValue(employee),
      list: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
      submit: vi.fn(),
      runAction: vi.fn().mockResolvedValue({ success: true, data: {} }),
    } as unknown as DataSource;

    render(
      <RecordDetailView
        appId="22222222-2222-4222-8222-222222222222"
        pageId="employees"
        recordId={employee.id}
        resource="employees"
        featureId="hr.employees"
        dataSource={dataSource}
        userRoles={["tenant_admin"]}
      />,
    );

    expect(await screen.findByTestId("employee-provision-panel")).toBeInTheDocument();
  });
});
