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
}));
vi.mock("../../lib/payroll/actions", () => ({
  syncPeriodInputsAction: mocks.sync,
  computePayrollRunAction: mocks.compute,
  getInputBatchAction: mocks.getBatch,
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
