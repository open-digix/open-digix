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
import PayrollRuleSetDetail from "./PayrollRuleSetDetail";
import PayrollManualInputTab from "./PayrollManualInputTab";
import PayrollMyPayslipsTab from "./PayrollMyPayslipsTab";
import PayrollPeriodsTab from "./PayrollPeriodsTab";
import { CATALOG_FIXTURE_FEATURES } from "../../lib/app-config/__fixtures__/catalog";
import { buildDefaultPages, buildDefaultRoles } from "../../lib/app-config/default-layout";
import { resolveEndpoint } from "../../lib/app-runtime/endpoint-mapping";
import type { PayrollRunDetail } from "../../lib/payroll/types";

const mockValidateRuleSetAction = vi.fn();
const mockImportManualInputsAction = vi.fn();
const mockGetRuleSetAction = vi.fn();
const mockGetPayrollAccessAction = vi.fn();
const mockGetInputBatchAction = vi.fn();

vi.mock("../../lib/payroll/actions", () => ({
  submitPayrollRunAction: vi.fn(),
  approvePayrollRunAction: vi.fn(),
  rejectPayrollRunAction: vi.fn(),
  validateRuleSetAction: (...args: unknown[]) =>
    mockValidateRuleSetAction(...args),
  createRuleSetAction: vi.fn(),
  approveRuleSetAction: vi.fn(),
  getRuleSetAction: (...args: unknown[]) => mockGetRuleSetAction(...args),
  getPayrollAccessAction: (...args: unknown[]) =>
    mockGetPayrollAccessAction(...args),
  getInputBatchAction: (...args: unknown[]) =>
    mockGetInputBatchAction(...args),
  importManualInputsAction: (...args: unknown[]) =>
    mockImportManualInputsAction(...args),
}));

const APP_ID = "11111111-1111-4111-8111-111111111111";
const ALL_PERMISSIONS = [
  "rules.read", "rules.create", "rules.approve", "periods.read", "periods.create",
  "inputs.read", "inputs.import", "runs.read", "runs.compute", "runs.submit",
  "runs.approve", "runs.reject", "payslips.read",
].map((p) => `hr.payroll.${p}`);
const MAKER_ACCESS = {
  membershipId: "99999999-9999-4999-8999-999999999999",
  permissions: ALL_PERMISSIONS,
};

describe("Payroll UI components (MVP)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders accessible table skeletons for payroll loading states", () => {
    const noop = async () => {};
    const periods = render(<PayrollPeriodsTab
      appId={APP_ID} periods={[]} selectedPeriodId={null} periodDetail={null}
      loadingPeriods loadingDetail={false} onSelectPeriod={noop} onRefreshPeriods={noop} onRefreshDetail={noop}
      onOpenManualInput={noop} onOpenRunDetail={noop} approvedRuleSets={[]}
    />);
    expect(screen.getByTestId("workspace-loading-skeleton")).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByText("Đang tải danh sách kỳ lương...")).toBeNull();
    periods.unmount();

    render(<PayrollPeriodsTab
      appId={APP_ID} periods={[]} selectedPeriodId="period-a" periodDetail={null}
      loadingPeriods={false} loadingDetail onSelectPeriod={noop} onRefreshPeriods={noop} onRefreshDetail={noop}
      onOpenManualInput={noop} onOpenRunDetail={noop} approvedRuleSets={[]}
    />);
    expect(screen.getByTestId("workspace-loading-skeleton")).toHaveAttribute("aria-busy", "true");
  });

  it("replaces rule, run, and payslip loading text with skeletons", () => {
    const noop = async () => {};
    const rules = render(<PayrollRuleSetsTab appId={APP_ID} ruleSets={[]} loading onRefresh={noop} />);
    expect(screen.getByTestId("workspace-loading-skeleton")).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByText("Đang tải danh sách bộ quy tắc...")).toBeNull();
    rules.unmount();

    const run = render(<PayrollRunDetailTab appId={APP_ID} runDetail={null} loading periodRuns={[]}
      onRefreshRun={noop} onRefreshPeriod={noop} />);
    expect(screen.getByTestId("workspace-loading-skeleton")).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByText("Đang tải chi tiết lần tính...")).toBeNull();
    run.unmount();

    render(<PayrollMyPayslipsTab payslips={[]} loading error={null} onReload={noop} />);
    expect(screen.getByTestId("workspace-loading-skeleton")).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByText("Đang tải phiếu lương của bạn...")).toBeNull();
  });

  it("bang tinh voi dong bi chan khong hien 0 va khoa nut Gui duyet", async () => {
    mockGetInputBatchAction.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        id: "44444444-4444-4444-8444-444444444444",
        periodId: "33333333-3333-4333-8333-333333333333",
        sourceType: "manual",
        sourceRef: "csv",
        sourceRevision: null,
        checksum: "a".repeat(64),
        lineCount: 2,
        createdByMembershipId: "m-1",
        createdAt: "2026-12-06T00:00:00Z",
        lines: [
          {
            employeeRecordId: "e-1",
            employeeCode: "NV01",
            fullName: "Nguyen Van A MẪU THỬ",
            membershipId: null,
            values: { base_salary: "15000000", work_days: "22", standard_days: "22" },
          },
          {
            employeeRecordId: "e-2",
            employeeCode: "NV02",
            fullName: "Tran Thi B MẪU THỬ",
            membershipId: null,
            values: { base_salary: "12000000", standard_days: "22" },
          },
        ],
      },
    });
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
        access={MAKER_ACCESS}
        appId={APP_ID}
        runDetail={runDetail}
        loading={false}
        periodRuns={[runDetail]}
        ruleSets={[
          {
            id: "33333333-3333-4333-8333-333333333333",
            code: "LUONG",
            revision: 1,
            name: "Bảng lương chuẩn",
            inputs: ["base_salary", "work_days", "standard_days"],
            components: [],
            status: "approved",
            createdByMembershipId: "m-1",
            approvedByMembershipId: "m-2",
            approvedAt: "2026-12-06T00:00:00Z",
            createdAt: "2026-12-06T00:00:00Z",
          },
        ]}
        onRefreshRun={async () => {}}
        onRefreshPeriod={async () => {}}
      />,
    );

    expect(screen.getByTestId("payroll-demo-notice")).toHaveTextContent(
      "Bản tính nháp theo quy tắc demo — chưa gồm thuế, bảo hiểm, chưa chi trả",
    );

    const blockedRow = screen.getByTestId("payroll-line-NV02");
    expect(
      await within(blockedRow).findByText(/Thiếu Ngày công thực tế/),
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
        access={MAKER_ACCESS}
        appId={APP_ID}
        ruleSets={[]}
        loading={false}
        onRefresh={async () => {}}
      />,
    );

    // Không còn ô nhập mã kỹ thuật thủ công.
    expect(screen.queryByTestId("ruleset-code-input")).toBeNull();

    // Chưa nhập tên bộ quy tắc: chặn ngay ở trình duyệt, không gọi API.
    fireEvent.click(screen.getByTestId("btn-validate-ruleset"));
    expect(screen.getByTestId("ruleset-feedback")).toHaveTextContent(
      "Hãy nhập tên bộ quy tắc.",
    );
    expect(mockValidateRuleSetAction).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("ruleset-name-input"), {
      target: { value: "Bảng Lương Chuẩn" },
    });

    // Chưa đặt tên khoản: chặn ngay ở trình duyệt, không gọi API.
    fireEvent.click(screen.getByTestId("btn-validate-ruleset"));
    expect(screen.getByTestId("ruleset-feedback")).toHaveTextContent(
      "Khoản lương thứ 1 chưa có tên.",
    );
    expect(mockValidateRuleSetAction).not.toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText("Ví dụ: Lương theo công"), {
      target: { value: "Lương theo công" },
    });
    // Mẫu mặc định "Tính theo ngày công" từ Lương cơ bản, xem trước bằng chữ.
    expect(screen.getByTestId("ruleset-component-preview-0")).toHaveTextContent(
      "Lương theo công = Lương cơ bản × Ngày công thực tế ÷ Ngày công chuẩn",
    );

    // Chỉ có 1 khoản thì không hiện nút Xóa.
    expect(screen.queryByLabelText("Xóa khoản lương 1")).toBeNull();

    // Khoản thứ 2: tạm ứng không quá 1.000.000, tính từ khoản 1.
    fireEvent.click(screen.getByTestId("btn-add-component"));
    expect(screen.getByLabelText("Xóa khoản lương 1")).toBeInTheDocument();
    expect(screen.getByLabelText("Xóa khoản lương 2")).toBeInTheDocument();
    const second = within(screen.getByTestId("ruleset-component-1"));
    fireEvent.change(second.getByPlaceholderText("Ví dụ: Lương theo công"), {
      target: { value: "Tạm ứng" },
    });
    fireEvent.change(second.getByLabelText("Cách tính khoản 2"), {
      target: { value: "cap" },
    });
    fireEvent.change(second.getByLabelText("Căn cứ tính khoản 2"), {
      target: { value: "Lương theo công" },
    });
    fireEvent.change(second.getByLabelText("Mức tối đa khoản 2"), {
      target: { value: "1000000" },
    });
    expect(screen.getByTestId("ruleset-component-preview-1")).toHaveTextContent(
      "Tạm ứng = Lương theo công, nhưng không quá 1.000.000",
    );

    fireEvent.click(screen.getByTestId("btn-validate-ruleset"));
    await waitFor(() => {
      expect(screen.getByTestId("ruleset-feedback")).toHaveTextContent(
        "Công thức dùng tên chưa được khai báo.",
      );
    });
    expect(mockValidateRuleSetAction).toHaveBeenCalledWith(
      APP_ID,
      expect.objectContaining({
        code: "BANG-LUONG-CHUAN",
        name: "Bảng Lương Chuẩn",
        inputs: ["base_salary", "work_days", "standard_days"],
        components: [
          expect.objectContaining({
            code: "luong_theo_cong",
            formula: "base_salary * work_days / standard_days",
          }),
          expect.objectContaining({
            code: "tam_ung",
            formula: "min(luong_theo_cong, 1000000)",
          }),
        ],
      }),
    );
    expect(screen.queryByText(/base_salary/)).toBeNull();
  });

  it("nut Tao phien ban moi nap lai bo cu va giu nguyen code khi luu", async () => {
    mockValidateRuleSetAction.mockResolvedValue({
      ok: true,
      status: 200,
      data: { valid: true },
    });

    render(
      <PayrollRuleSetsTab
        access={MAKER_ACCESS}
        appId={APP_ID}
        ruleSets={[
          {
            id: "rs-1",
            code: "LUONG-MAU-THU",
            revision: 1,
            name: "Bảng lương chuẩn",
            inputs: ["base_salary", "work_days", "standard_days"],
            components: [
              {
                code: "luong_theo_cong",
                name: "Lương theo ngày công",
                kind: "earning",
                formula: "base_salary * work_days / standard_days",
                rounding: 0,
              },
            ],
            status: "approved",
            createdByMembershipId: "m-other",
            approvedByMembershipId: "m-app",
            approvedAt: "2026-12-06T00:00:00Z",
            createdAt: "2026-12-06T00:00:00Z",
          },
        ]}
        loading={false}
        onRefresh={async () => {}}
      />,
    );

    fireEvent.click(screen.getByTestId("btn-new-version-rs-1"));
    expect(screen.getByTestId("ruleset-version-banner")).toHaveTextContent(
      "phiên bản 2",
    );
    expect(
      (screen.getByTestId("ruleset-name-input") as HTMLInputElement).value,
    ).toBe("Bảng lương chuẩn");

    // Bang ben ngoai dung 5 cot va co link Xem chi tiet toi trang rieng.
    const headers = screen.getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers).toEqual([
      "Tên bộ quy tắc",
      "Phiên bản",
      "Trạng thái",
      "Chi tiết",
      "Thao tác",
    ]);
    expect(screen.getByTestId("link-ruleset-detail-rs-1").getAttribute("href")).toBe(
      `/app/${APP_ID}/tien-luong/bo-quy-tac/rs-1`,
    );

    fireEvent.click(screen.getByTestId("btn-validate-ruleset"));
    await waitFor(() => {
      expect(mockValidateRuleSetAction).toHaveBeenCalledWith(
        APP_ID,
        expect.objectContaining({
          code: "LUONG-MAU-THU",
          name: "Bảng lương chuẩn",
        }),
      );
    });
  });

  it("trang chi tiet bo quy tac hien day du dau vao va cong thuc bang tieng Viet", async () => {
    mockGetPayrollAccessAction.mockResolvedValue({
      ok: true,
      status: 200,
      data: MAKER_ACCESS,
    });
    mockGetRuleSetAction.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        id: "rs-1",
        code: "LUONG-MAU-THU",
        revision: 1,
        name: "Bảng Lương Chuẩn",
        inputs: ["base_salary", "work_days", "standard_days"],
        components: [
          {
            code: "luong_theo_cong",
            name: "Lương Theo Ngày Công",
            kind: "earning",
            formula: "base_salary * work_days / standard_days",
            rounding: 0,
          },
        ],
        status: "draft",
        createdByMembershipId: "m-other",
        approvedByMembershipId: null,
        approvedAt: null,
        createdAt: "2026-12-07T10:00:00Z",
      },
    });

    render(<PayrollRuleSetDetail appId={APP_ID} ruleSetId="rs-1" />);

    expect(await screen.findByText("Bảng Lương Chuẩn")).toBeInTheDocument();
    expect(screen.getByText("Lương cơ bản")).toBeInTheDocument();
    expect(screen.getByText("Ngày công thực tế")).toBeInTheDocument();
    expect(
      screen.getByText("Lương cơ bản × Ngày công thực tế ÷ Ngày công chuẩn"),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId("btn-back-to-rulesets").getAttribute("href"),
    ).toBe(`/app/${APP_ID}/tien-luong?tab=rule_sets`);
    expect(screen.getByTestId("btn-approve-ruleset-detail")).toBeInTheDocument();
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
    expect(pages.map((p) => p.id)).toEqual(["tong-quan", "quy-tac-luong", "ky-luong", "phieu-luong"]);
    for (const page of pages.slice(1)) {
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

  it("chỉ hiện nút theo quyền và không cho tự duyệt", () => {
    const ruleSet = {
      id: "r-1",
      code: "LUONG",
      revision: 1,
      name: "Quy tắc MẪU THỬ",
      inputs: ["base_salary"],
      components: [
        { code: "pay", name: "Lương", kind: "earning" as const, formula: "base_salary", rounding: 0 },
      ],
      status: "draft" as const,
      createdByMembershipId: MAKER_ACCESS.membershipId,
      approvedByMembershipId: null,
      approvedAt: null,
      createdAt: "2026-12-01T00:00:00.000Z",
    };
    // Người tạo có quyền duyệt nhưng không thấy nút Duyệt bản của mình.
    const { unmount } = render(
      <PayrollRuleSetsTab appId={APP_ID} ruleSets={[ruleSet]} loading={false} onRefresh={async () => {}} access={MAKER_ACCESS} />,
    );
    expect(screen.queryByTestId("btn-approve-ruleset-LUONG")).toBeNull();
    expect(screen.getByText("Chờ người khác duyệt")).toBeInTheDocument();
    unmount();

    // Nhân viên chỉ có quyền xem phiếu: không thấy nút Duyệt, không thấy form tạo.
    render(
      <PayrollRuleSetsTab
        appId={APP_ID}
        ruleSets={[ruleSet]}
        loading={false}
        onRefresh={async () => {}}
        access={{ membershipId: "x", permissions: ["hr.payroll.rules.read"] }}
      />,
    );
    expect(screen.queryByTestId("btn-approve-ruleset-LUONG")).toBeNull();
    expect(screen.queryByTestId("btn-create-ruleset")).toBeNull();
  });

  it("Xem phiếu mở và đóng chi tiết phiếu lương", () => {
    render(
      <PayrollMyPayslipsTab
        loading={false}
        error={null}
        onReload={async () => {}}
        payslips={[
          {
            periodId: "p-1",
            periodCode: "2026-12",
            periodName: "Kỳ lương tháng 12/2026",
            startDate: "2026-12-01",
            endDate: "2026-12-31",
            runId: "run-1",
            runNo: 2,
            approvedAt: "2026-12-05T10:00:00.000Z",
            employeeRecordId: "e-1",
            employeeCode: "NV01",
            fullName: "Nguyễn Văn A (MẪU THỬ)",
            membershipId: "m-1",
            status: "ok",
            errorCode: null,
            components: [
              { code: "luong", name: "Lương theo công", kind: "earning", amount: "15000000" },
            ],
            gross: "15000000.0000",
            deductions: "100000.0000",
            net: "14900000.0000",
          },
        ]}
      />,
    );
    expect(screen.queryByTestId("payslip-detail")).toBeNull();
    fireEvent.click(screen.getByTestId("btn-view-payslip-run-1"));
    expect(screen.getByTestId("payslip-detail")).toHaveTextContent("Lương theo công");
    expect(screen.getByTestId("btn-view-payslip-run-1")).toHaveTextContent("Đóng phiếu");
    fireEvent.click(screen.getByTestId("btn-view-payslip-run-1"));
    expect(screen.queryByTestId("payslip-detail")).toBeNull();
  });

  it("format ma ky NĂM-THÁNG va chan thang ngoai 01..12", () => {
    render(
      <PayrollPeriodsTab
        access={MAKER_ACCESS}
        appId={APP_ID}
        periods={[]}
        selectedPeriodId={null}
        periodDetail={null}
        loadingPeriods={false}
        loadingDetail={false}
        approvedRuleSets={[]}
        onSelectPeriod={() => {}}
        onRefreshPeriods={async () => {}}
        onRefreshDetail={async () => {}}
        onOpenManualInput={() => {}}
        onOpenRunDetail={() => {}}
      />,
    );

    fireEvent.click(screen.getByTestId("btn-toggle-create-period"));
    const codeInput = screen.getByPlaceholderText("2026-12") as HTMLInputElement;
    const nameInput = screen.getByPlaceholderText(
      "Ví dụ: Kỳ lương tháng 12/2026",
    ) as HTMLInputElement;

    fireEvent.change(codeInput, { target: { value: "202611" } });
    expect(codeInput.value).toBe("2026-11");
    expect(nameInput.value).toBe("");

    // Chặn tháng > 12 và < 1.
    fireEvent.change(codeInput, { target: { value: "202613" } });
    expect(codeInput.value).toBe("2026-11");
    expect(screen.getByText("Tháng phải từ 01 đến 12.")).toBeInTheDocument();

    fireEvent.change(codeInput, { target: { value: "202600" } });
    expect(codeInput.value).toBe("2026-11");
    expect(screen.getByText("Tháng phải từ 01 đến 12.")).toBeInTheDocument();
  });
});
