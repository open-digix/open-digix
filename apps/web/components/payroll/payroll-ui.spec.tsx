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

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import PayrollRunDetailTab from "./PayrollRunDetailTab";
import PayrollRuleSetsTab from "./PayrollRuleSetsTab";
import PayrollManualInputTab from "./PayrollManualInputTab";
import { CATALOG_FIXTURE_FEATURES } from "../../lib/app-config/__fixtures__/catalog";
import { buildDefaultPages, buildDefaultRoles } from "../../lib/app-config/default-layout";
import { resolveEndpoint } from "../../lib/app-runtime/endpoint-mapping";
import type { PayrollRunDetail } from "../../lib/payroll/types";

const mockValidateRuleSetAction = vi.fn();
const mockImportManualInputsAction = vi.fn();

vi.mock("../../lib/payroll/actions", () => ({
  submitPayrollRunAction: vi.fn(),
  approvePayrollRunAction: vi.fn(),
  rejectPayrollRunAction: vi.fn(),
  validateRuleSetAction: (...args: unknown[]) =>
    mockValidateRuleSetAction(...args),
  createRuleSetAction: vi.fn(),
  approveRuleSetAction: vi.fn(),
  importManualInputsAction: (...args: unknown[]) =>
    mockImportManualInputsAction(...args),
}));

const APP_ID = "11111111-1111-4111-8111-111111111111";

describe("Payroll UI components (MVP)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("bang tinh voi dong bi chan khong hien 0 va khoa nut Gui duyet", () => {
    const runDetail: PayrollRunDetail = {
      id: "55555555-5555-4555-8555-555555555555",
      periodId: "22222222-2222-4222-8222-222222222222",
      runNo: 1,
      ruleSetId: "33333333-3333-4333-8333-333333333333",
      inputBatchId: "44444444-4444-4444-8444-444444444444",
      inputHash: "abc123",
      status: "draft",
      lineCount: 2,
      blockedCount: 1,
      totalGross: "15000000.0000",
      totalDeductions: "1000000.0000",
      totalNet: "14000000.0000",
      createdByMembershipId: "m-1",
      submittedByMembershipId: null,
      submittedAt: null,
      decidedByMembershipId: null,
      decidedAt: null,
      decisionReason: null,
      version: 1,
      createdAt: "2026-12-05T10:00:00Z",
      lines: [
        {
          employeeRecordId: "e-1",
          employeeCode: "NV01",
          fullName: "Nguyen Van A MẪU THỬ",
          membershipId: null,
          status: "ok",
          errorCode: null,
          components: [
            {
              code: "salary_by_days",
              name: "Lương theo công",
              kind: "earning",
              amount: "15000000",
            },
          ],
          gross: "15000000",
          deductions: "1000000",
          net: "14000000",
        },
        {
          employeeRecordId: "e-2",
          employeeCode: "NV02",
          fullName: "Tran Thi B MẪU THỬ",
          membershipId: null,
          status: "blocked",
          errorCode: "MISSING_INPUT",
          components: [],
          gross: null,
          deductions: null,
          net: null,
        },
      ],
    };

    render(
      <PayrollRunDetailTab
        appId={APP_ID}
        runDetail={runDetail}
        loading={false}
        periodRuns={[runDetail]}
        onRefreshRun={async () => {}}
        onRefreshPeriod={async () => {}}
      />,
    );

    expect(screen.getByTestId("payroll-demo-notice")).toHaveTextContent(
      "Bản tính nháp theo quy tắc demo — chưa gồm thuế, bảo hiểm, chưa chi trả",
    );

    const blockedRow = screen.getByTestId("payroll-line-NV02");
    expect(within(blockedRow).getByText(/Bị chặn/)).toBeInTheDocument();
    expect(
      within(blockedRow).getByText(/Thiếu dữ liệu đầu vào/),
    ).toBeInTheDocument();
    expect(within(blockedRow).queryByText("0 đ")).not.toBeInTheDocument();
    expect(within(blockedRow).queryByText("0")).not.toBeInTheDocument();

    const submitBtn = screen.getByTestId("btn-submit-run");
    expect(submitBtn).toBeDisabled();
    expect(screen.getByTestId("blocked-submit-explanation")).toBeInTheDocument();
  });

  it("form bo quy tac goi /rule-sets/validate va hien loi reason", async () => {
    mockValidateRuleSetAction.mockResolvedValue({
      ok: false,
      status: 400,
      code: "INVALID_PAYROLL_FORMULA",
      reason: "UNKNOWN_IDENTIFIER",
      message: "Công thức dùng tên chưa được khai báo.",
    });

    render(
      <PayrollRuleSetsTab
        appId={APP_ID}
        ruleSets={[]}
        loading={false}
        onRefresh={async () => {}}
      />,
    );

    // Tên trong công thức chưa khai báo: chặn ngay ở trình duyệt, không gọi API.
    fireEvent.change(screen.getByPlaceholderText("Lương theo công"), {
      target: { value: "Lương theo công" },
    });
    const formula = screen.getByPlaceholderText(/\[Lương cơ bản\]/);
    fireEvent.change(formula, { target: { value: "[Thưởng tết] * 2" } });
    fireEvent.click(screen.getByTestId("btn-validate-ruleset"));
    expect(screen.getByTestId("ruleset-feedback")).toHaveTextContent(
      'Thành phần "Lương theo công": Công thức có "Thưởng tết" chưa được khai báo.',
    );
    expect(mockValidateRuleSetAction).not.toHaveBeenCalled();

    // Viết bằng tên → gửi API bằng mã; lỗi máy chủ hiện tiếng Việt.
    fireEvent.change(formula, {
      target: { value: "[Lương cơ bản] × [Ngày công thực tế] ÷ [Ngày công chuẩn]" },
    });
    fireEvent.click(screen.getByTestId("btn-validate-ruleset"));
    await waitFor(() => {
      expect(screen.getByTestId("ruleset-feedback")).toHaveTextContent(
        "Công thức dùng tên chưa được khai báo.",
      );
    });
    expect(mockValidateRuleSetAction).toHaveBeenCalledWith(
      APP_ID,
      expect.objectContaining({
        inputs: ["base_salary", "work_days", "standard_days"],
        components: [
          expect.objectContaining({
            code: "luong_theo_cong",
            name: "Lương theo công",
            formula: "base_salary * work_days / standard_days",
          }),
        ],
      }),
    );
    expect(screen.queryByText(/base_salary/)).toBeNull();
  });

  it("nhap thu cong dan CSV nap duoc bang va goi importManualInputsAction", async () => {
    mockImportManualInputsAction.mockResolvedValue({
      ok: true,
      status: 201,
      data: { id: "b-1", lineCount: 1 },
    });

    render(
      <PayrollManualInputTab
        appId={APP_ID}
        periods={[
          {
            id: "22222222-2222-4222-8222-222222222222",
            code: "2026-12",
            name: "Kỳ MẪU THỬ 2026-12",
            startDate: "2026-12-01",
            endDate: "2026-12-31",
            status: "open",
            closedRunId: null,
            version: 1,
            createdAt: "2026-12-05T10:00:00Z",
          },
        ]}
        selectedPeriodId="22222222-2222-4222-8222-222222222222"
        ruleSets={[]}
        tenantMembers={[]}
        onImported={async () => {}}
      />,
    );

    fireEvent.change(screen.getByTestId("csv-paste-textarea"), {
      target: {
        value:
          "employeeCode,fullName,base_salary,work_days,standard_days\nNV01,Nguyen Van A MẪU THỬ,15000000,22,22",
      },
    });
    fireEvent.click(screen.getByTestId("btn-parse-csv"));
    expect(screen.getByDisplayValue("NV01")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Nguyen Van A MẪU THỬ")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("btn-submit-manual-inputs"));
    await waitFor(() => {
      expect(mockImportManualInputsAction).toHaveBeenCalledTimes(1);
    });
  });

  it("buildDefaultRoles tu tao du 3 vai tro khi bat hr.payroll", () => {
    const payrollFeature = CATALOG_FIXTURE_FEATURES.find(
      (f) => f.id === "hr.payroll",
    )!;
    const roles = buildDefaultRoles([payrollFeature]);
    expect(roles.map((r) => r.id)).toEqual([
      "payroll_maker",
      "payroll_approver",
      "employee",
    ]);
    const maker = roles.find((r) => r.id === "payroll_maker")!;
    expect(maker.permissions).toContain("hr.payroll.rules.create");
    expect(maker.permissions).toContain("hr.payroll.runs.submit");

    const approver = roles.find((r) => r.id === "payroll_approver")!;
    expect(approver.permissions).toContain("hr.payroll.rules.approve");
    expect(approver.permissions).toContain("hr.payroll.runs.approve");

    const employee = roles.find((r) => r.id === "employee")!;
    expect(employee.permissions).toContain("hr.payroll.payslips.read");
    expect(
      employee.permissions.filter((p) => p.startsWith("hr.payroll.")),
    ).toEqual(["hr.payroll.payslips.read"]);
  });

  it("trang mac dinh cua hr.payroll chi co bang xem co endpoint runtime", () => {
    const payrollFeature = CATALOG_FIXTURE_FEATURES.find(
      (f) => f.id === "hr.payroll",
    )!;
    const roles = buildDefaultRoles([payrollFeature]);
    const pages = buildDefaultPages([payrollFeature], roles);
    expect(pages.map((p) => p.id)).toEqual(["quy-tac-luong", "ky-luong", "phieu-luong"]);
    for (const page of pages) {
      expect(page.components.map((c) => c.type)).toEqual(["table"]);
      for (const c of page.components) {
        expect(() =>
          resolveEndpoint({
            appId: "11111111-1111-4111-8111-111111111111",
            featureId: c.featureId,
            resource: c.resource,
            operation: "list",
          }),
        ).not.toThrow();
      }
    }
    const payslips = pages.find((p) => p.id === "phieu-luong")!;
    expect(payslips.visibleToRoles).toContain("employee");
  });
});
