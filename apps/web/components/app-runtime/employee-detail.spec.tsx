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
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { AppRole, DataSource } from "@/lib/app-runtime/types";
import RecordDetailView from "./RecordDetailView";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

describe("Employee detail", () => {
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
    fireEvent.change(screen.getByDisplayValue("Nguyen Van A"), {
      target: { value: "Nguyen Van B" },
    });
    fireEvent.submit(panel.querySelector("form") as HTMLFormElement);

    await waitFor(() => expect(runAction).toHaveBeenCalledTimes(1));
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
      />,
    );

    const panel = await screen.findByTestId("employee-provision-panel");
    fireEvent.click(screen.getByRole("button", { name: "Tạo tài khoản" }));
    fireEvent.change(screen.getByLabelText("Mã vai trò ứng dụng *"), {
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
