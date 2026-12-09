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

import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PayrollPeriodsTab from "./PayrollPeriodsTab";
import type {
  PayrollPeriodDetail,
  PayrollRuleSet,
} from "../../lib/payroll/types";

const mocks = vi.hoisted(() => ({
  sync: vi.fn(),
  getBatch: vi.fn(),
  compute: vi.fn(),
  complete: vi.fn(),
}));
vi.mock("../../lib/payroll/actions", () => ({
  syncPeriodInputsAction: mocks.sync,
  computePayrollRunAction: mocks.compute,
  getInputBatchAction: mocks.getBatch,
  completeSourceInputsAction: mocks.complete,
  createPeriodAction: vi.fn(),
}));

const period: PayrollPeriodDetail = {
  id: "11111111-1111-4111-8111-111111111111",
  code: "2026-12",
  name: "Tháng 12",
  startDate: "2026-12-01",
  endDate: "2026-12-31",
  status: "open",
  closedRunId: null,
  version: 1,
  createdAt: "2026-12-01T00:00:00Z",
  inputBatches: [],
  runs: [],
};

describe("Payroll source button", () => {
  it("shows loading, reports source errors and leaves manual entry available", async () => {
    let finish: (value: unknown) => void = () => {};
    mocks.sync.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const manual = vi.fn();
    const user = userEvent.setup();
    render(
      <PayrollPeriodsTab
        appId="22222222-2222-4222-8222-222222222222"
        periods={[period]}
        selectedPeriodId={period.id}
        periodDetail={period}
        loadingPeriods={false}
        loadingDetail={false}
        approvedRuleSets={[]}
        onSelectPeriod={vi.fn()}
        onRefreshPeriods={vi.fn().mockResolvedValue(undefined)}
        onRefreshDetail={vi.fn().mockResolvedValue(undefined)}
        onOpenManualInput={manual}
        onOpenRunDetail={vi.fn()}
        access={{
          membershipId: "member-1",
          permissions: ["hr.payroll.inputs.import"],
        }}
      />,
    );
    await user.click(screen.getByTestId("btn-sync-sources"));
    expect(mocks.sync).toHaveBeenCalledWith(
      "22222222-2222-4222-8222-222222222222",
      period.id,
      expect.any(String),
    );
    expect(screen.getByTestId("btn-sync-sources")).toHaveTextContent(
      "Đang lấy dữ liệu",
    );
    expect(screen.getByTestId("btn-sync-sources")).toBeDisabled();
    finish({
      ok: false,
      status: 409,
      code: "PAYROLL_SOURCE_BLOCKED",
      message: "Kỳ công chưa được xác nhận cho kỳ lương này.",
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Kỳ công chưa được xác nhận",
    );
    await waitFor(() =>
      expect(screen.getByTestId("btn-sync-sources")).toBeEnabled(),
    );
    await user.click(screen.getByTestId("btn-open-manual-input"));
    expect(manual).toHaveBeenCalledWith(period.id);
  });

  it("chooses the rule compatible with the selected snapshot and blocks mismatched rules", async () => {
    const user = userEvent.setup();
    const snapshotId = "33333333-3333-4333-8333-333333333333";
    const manualId = "44444444-4444-4444-8444-444444444444";
    const periodWithBatches: PayrollPeriodDetail = {
      ...period,
      inputBatches: [
        {
          id: snapshotId,
          periodId: period.id,
          sourceType: "attendance_snapshot",
          sourceRef: "demo",
          sourceRevision: "1",
          checksum: "a",
          lineCount: 2,
          createdByMembershipId: "member-1",
          createdAt: "2026-12-02T00:00:00Z",
        },
        {
          id: manualId,
          periodId: period.id,
          sourceType: "manual",
          sourceRef: "demo",
          sourceRevision: null,
          checksum: "b",
          lineCount: 2,
          createdByMembershipId: "member-1",
          createdAt: "2026-12-01T00:00:00Z",
        },
      ],
    };
    const baseRule = {
      revision: 1,
      status: "approved" as const,
      components: [] as PayrollRuleSet["components"],
      createdByMembershipId: "member-1",
      approvedByMembershipId: "member-2",
      approvedAt: "2026-12-01T00:00:00Z",
      createdAt: "2026-12-01T00:00:00Z",
    };
    const rules: PayrollRuleSet[] = [
      {
        ...baseRule,
        id: "standard",
        code: "LUONG-CHUAN",
        name: "Lương chuẩn",
        inputs: ["base_salary", "work_days", "standard_days"],
      },
      {
        ...baseRule,
        id: "minutes",
        code: "LUONG-PHUT",
        name: "MẪU THỬ theo phút",
        inputs: ["observed_minutes"],
      },
    ];
    mocks.getBatch.mockImplementation(
      async (_appId: string, _periodId: string, batchId: string) => ({
        ok: true,
        status: 200,
        data: {
          lines: [
            {
              values:
                batchId === snapshotId
                  ? { observed_minutes: "10080" }
                  : {
                      base_salary: "12000000",
                      work_days: "21",
                      standard_days: "21",
                    },
            },
            {
              values:
                batchId === snapshotId
                  ? { observed_minutes: "10080" }
                  : {
                      base_salary: "15000000",
                      work_days: "21",
                      standard_days: "21",
                    },
            },
          ],
        },
      }),
    );
    mocks.compute.mockResolvedValue({
      ok: true,
      status: 201,
      data: { id: "run-1", runNo: 1 },
    });
    const openRun = vi.fn();
    render(
      <PayrollPeriodsTab
        appId="22222222-2222-4222-8222-222222222222"
        periods={[periodWithBatches]}
        selectedPeriodId={period.id}
        periodDetail={periodWithBatches}
        loadingPeriods={false}
        loadingDetail={false}
        approvedRuleSets={rules}
        onSelectPeriod={vi.fn()}
        onRefreshPeriods={vi.fn().mockResolvedValue(undefined)}
        onRefreshDetail={vi.fn().mockResolvedValue(undefined)}
        onOpenManualInput={vi.fn()}
        onOpenRunDetail={openRun}
        access={{
          membershipId: "member-1",
          permissions: ["hr.payroll.runs.compute"],
        }}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("select-compute-ruleset")).toHaveValue(
        "minutes",
      ),
    );
    await user.selectOptions(
      screen.getByTestId("select-compute-ruleset"),
      "standard",
    );
    expect(screen.getByTestId("btn-compute-payroll")).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("base_salary");
    await user.selectOptions(
      screen.getByTestId("select-compute-ruleset"),
      "minutes",
    );
    await user.click(screen.getByTestId("btn-compute-payroll"));
    await waitFor(() =>
      expect(mocks.compute).toHaveBeenCalledWith(
        "22222222-2222-4222-8222-222222222222",
        period.id,
        { ruleSetId: "minutes", inputBatchId: snapshotId },
        expect.any(String),
      ),
    );
    await waitFor(() => expect(openRun).toHaveBeenCalledWith("run-1"));
  });
});

it("fills missing rule inputs without submitting changes to attendance values", async () => {
  const sourceId = "33333333-3333-4333-8333-333333333333";
  const completedId = "44444444-4444-4444-8444-444444444444";
  const employeeId = "55555555-5555-4555-8555-555555555555";
  const rule: PayrollRuleSet = {
    id: "66666666-6666-4666-8666-666666666666", code: "STANDARD",
    name: "Lương chuẩn", revision: 1, status: "approved",
    inputs: ["base_salary", "work_days", "standard_days"],
    components: [], createdByMembershipId: "member-1",
    approvedByMembershipId: "member-2", approvedAt: "2026-12-01T00:00:00Z",
    createdAt: "2026-12-01T00:00:00Z",
  };
  const sourceBatch = {
    id: sourceId, periodId: period.id, sourceType: "attendance_snapshot",
    sourceRef: "attendance:app:snapshot:snap", sourceRevision: "1",
    checksum: "a", lineCount: 1, createdByMembershipId: "member-1",
    createdAt: "2026-12-02T00:00:00Z",
  };
  const detail = { ...period, inputBatches: [sourceBatch] };
  mocks.getBatch.mockResolvedValue({
    ok: true, data: { ...sourceBatch, lines: [{
      employeeRecordId: employeeId, employeeCode: "NV01",
      fullName: "Nhân viên A", membershipId: null,
      values: { observed_minutes: "2400", observed_shift_days: "5" },
    }] },
  });
  mocks.complete.mockResolvedValue({ ok: true, data: { id: completedId } });
  const user = userEvent.setup();
  const refresh = vi.fn().mockResolvedValue(undefined);
  render(<PayrollPeriodsTab appId="22222222-2222-4222-8222-222222222222"
    periods={[period]} selectedPeriodId={period.id} periodDetail={detail}
    loadingPeriods={false} loadingDetail={false} approvedRuleSets={[rule]}
    onSelectPeriod={vi.fn()} onRefreshPeriods={vi.fn()} onRefreshDetail={refresh}
    onOpenManualInput={vi.fn()} onOpenRunDetail={vi.fn()}
    access={{ membershipId: "member-1", permissions: [
      "hr.payroll.inputs.import", "hr.payroll.runs.compute",
    ] }} />);
  await screen.findByText(/Lô đầu vào thiếu base_salary/);
  await user.click(screen.getByRole("button", { name: "Bổ sung dữ liệu từ bảng công" }));
  const form = await screen.findByRole("form", { name: "Bổ sung dữ liệu từ bảng công" });
  expect(form).toHaveTextContent("2400");
  await user.type(screen.getByLabelText(/base_salary/), "12000000");
  expect(screen.getByLabelText(/base_salary/)).toHaveValue("12.000.000");
  expect(screen.getByText(/không lấy tổng phút chấm công chia 8/)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Dùng 5 ngày có ca ghi nhận" }));
  expect(screen.getByLabelText(/work_days/)).toHaveValue("5");
  expect(screen.getByLabelText(/standard_days/)).toHaveValue("");
  await user.type(screen.getByLabelText(/standard_days/), "22");
  await user.click(screen.getByRole("button", { name: "Lưu lô đã bổ sung" }));
  await waitFor(() => expect(mocks.complete).toHaveBeenCalledWith(
    "22222222-2222-4222-8222-222222222222", period.id,
    { sourceBatchId: sourceId, ruleSetId: rule.id, supplements: [{
      employeeRecordId: employeeId, values: {
        base_salary: "12000000", work_days: "5", standard_days: "22",
      },
    }] }, expect.any(String),
  ));
  expect(refresh).toHaveBeenCalled();
});

it("offers optional salary shortcuts and sends unformatted decimal strings", async () => {
  const sourceId = "33333333-3333-4333-8333-333333333333";
  const employeeId = "55555555-5555-4555-8555-555555555555";
  const rule: PayrollRuleSet = {
    id: "66666666-6666-4666-8666-666666666666", code: "STANDARD",
    name: "Lương chuẩn", revision: 1, status: "approved",
    inputs: ["base_salary", "work_days", "standard_days", "allowance"],
    components: [], createdByMembershipId: "member-1",
    approvedByMembershipId: "member-2", approvedAt: "2026-12-01T00:00:00Z",
    createdAt: "2026-12-01T00:00:00Z",
  };
  const sourceBatch = {
    id: sourceId, periodId: period.id, sourceType: "attendance_snapshot",
    sourceRef: "attendance:app:snapshot:snap", sourceRevision: "1",
    checksum: "a", lineCount: 1, createdByMembershipId: "member-1",
    createdAt: "2026-12-02T00:00:00Z",
  };
  mocks.getBatch.mockResolvedValue({
    ok: true, data: { ...sourceBatch, lines: [{
      employeeRecordId: employeeId, employeeCode: "NV01",
      fullName: "Nhân viên A", membershipId: null,
      values: { observed_minutes: "2400" },
    }] },
  });
  mocks.complete.mockResolvedValue({ ok: true, data: { id: "new-batch" } });
  const user = userEvent.setup();
  render(<PayrollPeriodsTab appId="22222222-2222-4222-8222-222222222222"
    periods={[period]} selectedPeriodId={period.id}
    periodDetail={{ ...period, inputBatches: [sourceBatch] }}
    loadingPeriods={false} loadingDetail={false} approvedRuleSets={[rule]}
    onSelectPeriod={vi.fn()} onRefreshPeriods={vi.fn()}
    onRefreshDetail={vi.fn().mockResolvedValue(undefined)}
    onOpenManualInput={vi.fn()} onOpenRunDetail={vi.fn()}
    access={{ membershipId: "member-1", permissions: [
      "hr.payroll.inputs.import", "hr.payroll.runs.compute",
    ] }} />);
  await screen.findByText(/Lô đầu vào thiếu base_salary/);
  await user.click(screen.getByRole("button", { name: "Bổ sung dữ liệu từ bảng công" }));
  await screen.findByRole("form", { name: "Bổ sung dữ liệu từ bảng công" });
  await user.click(screen.getByRole("button", { name: "12 triệu" }));
  expect(screen.getByLabelText(/base_salary/)).toHaveValue("12.000.000");
  await user.type(screen.getByLabelText(/allowance/), "1250000");
  expect(screen.getByLabelText(/allowance/)).toHaveValue("1.250.000");
  await user.clear(screen.getByLabelText(/base_salary/));
  await user.type(screen.getByLabelText(/base_salary/), "15.500.000");
  expect(screen.getByLabelText(/base_salary/)).toHaveValue("15.500.000");
  await user.type(screen.getByLabelText(/work_days/), "5");
  await user.type(screen.getByLabelText(/standard_days/), "22");
  await user.click(screen.getByRole("button", { name: "Lưu lô đã bổ sung" }));
  await waitFor(() => expect(mocks.complete).toHaveBeenCalledWith(
    expect.any(String), period.id,
    { sourceBatchId: sourceId, ruleSetId: rule.id, supplements: [{
      employeeRecordId: employeeId, values: {
        base_salary: "15500000", work_days: "5",
        standard_days: "22", allowance: "1250000",
      },
    }] }, expect.any(String),
  ));
});
