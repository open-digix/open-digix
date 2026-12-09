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

import { describe, expect, it } from "vitest";
import {
  buildPayrollOverviewSummary,
  selectDefaultPayrollPeriod,
} from "./overview";
import type {
  PayrollPayslip,
  PayrollPeriod,
  PayrollPeriodDetail,
  PayrollRuleSet,
} from "./types";

const PERIOD_CLOSED: PayrollPeriod = {
  id: "p-11",
  code: "2026-11",
  name: "Kỳ 11/2026 MẪU THỬ",
  startDate: "2026-11-01",
  endDate: "2026-11-30",
  status: "closed",
  closedRunId: "r-11",
  version: 2,
  createdAt: "2026-11-01T00:00:00Z",
};

const PERIOD_OPEN_OLD: PayrollPeriod = {
  id: "p-10",
  code: "2026-10",
  name: "Kỳ 10/2026 MẪU THỬ",
  startDate: "2026-10-01",
  endDate: "2026-10-31",
  status: "open",
  closedRunId: null,
  version: 1,
  createdAt: "2026-10-01T00:00:00Z",
};

const PERIOD_OPEN_NEW: PayrollPeriod = {
  id: "p-12",
  code: "2026-12",
  name: "Kỳ 12/2026 MẪU THỬ",
  startDate: "2026-12-01",
  endDate: "2026-12-31",
  status: "open",
  closedRunId: null,
  version: 1,
  createdAt: "2026-12-01T00:00:00Z",
};

const RULE_SETS: PayrollRuleSet[] = [
  {
    id: "rs-1",
    code: "STD",
    revision: 1,
    name: "Bảng lương chuẩn MẪU THỬ",
    inputs: ["working_days"],
    components: [],
    status: "approved",
    createdByMembershipId: "m1",
    approvedByMembershipId: "m2",
    approvedAt: "2026-11-01T00:00:00Z",
    createdAt: "2026-11-01T00:00:00Z",
  },
  {
    id: "rs-2",
    code: "DRAFT",
    revision: 1,
    name: "Bảng lương nháp MẪU THỬ",
    inputs: [],
    components: [],
    status: "draft",
    createdByMembershipId: "m1",
    approvedByMembershipId: null,
    approvedAt: null,
    createdAt: "2026-12-01T00:00:00Z",
  },
  {
    id: "rs-3",
    code: "REJ",
    revision: 1,
    name: "Bảng lương từ chối MẪU THỬ",
    inputs: [],
    components: [],
    status: "rejected",
    createdByMembershipId: "m1",
    approvedByMembershipId: null,
    approvedAt: null,
    createdAt: "2026-12-02T00:00:00Z",
  },
];

const DETAIL: PayrollPeriodDetail = {
  ...PERIOD_OPEN_NEW,
  inputBatches: [
    {
      id: "b-1",
      periodId: "p-12",
      sourceType: "manual",
      sourceRef: null,
      sourceRevision: null,
      checksum: "c1",
      lineCount: 5,
      createdByMembershipId: "m1",
      createdAt: "2026-12-02T00:00:00Z",
    },
  ],
  runs: [
    {
      id: "r-2",
      periodId: "p-12",
      runNo: 2,
      ruleSetId: "rs-1",
      inputBatchId: "b-1",
      inputHash: "h1",
      status: "submitted",
      lineCount: 5,
      blockedCount: 1,
      totalGross: "50000000",
      totalDeductions: "2000000",
      totalNet: "48000000",
      createdByMembershipId: "m1",
      submittedByMembershipId: "m1",
      submittedAt: "2026-12-02T01:00:00Z",
      decidedByMembershipId: null,
      decidedAt: null,
      decisionReason: null,
      version: 1,
      createdAt: "2026-12-02T00:30:00Z",
    },
  ],
};

const PAYSLIPS: PayrollPayslip[] = [
  {
    employeeRecordId: "e-1",
    employeeCode: "NV01",
    fullName: "Nhân viên MẪU THỬ",
    membershipId: "m3",
    status: "ok",
    errorCode: null,
    components: [],
    gross: "15000000",
    deductions: "1000000",
    net: "14000000",
    periodId: "p-11",
    periodCode: "2026-11",
    periodName: "Kỳ 11/2026 MẪU THỬ",
    startDate: "2026-11-01",
    endDate: "2026-11-30",
    runId: "r-11",
    runNo: 1,
    approvedAt: "2026-11-30T10:00:00Z",
  },
];

describe("payroll overview helpers", () => {
  it("selects newest open period by default and falls back to newest closed period", () => {
    expect(
      selectDefaultPayrollPeriod([PERIOD_OPEN_OLD, PERIOD_CLOSED, PERIOD_OPEN_NEW])?.id,
    ).toBe("p-12");
    expect(selectDefaultPayrollPeriod([PERIOD_CLOSED])?.id).toBe("p-11");
    expect(
      selectDefaultPayrollPeriod([PERIOD_OPEN_OLD, PERIOD_OPEN_NEW], "p-10")?.id,
    ).toBe("p-10");
    expect(selectDefaultPayrollPeriod([])).toBeNull();
  });

  it("summarizes all 5 cards and routes with full permissions", () => {
    const summary = buildPayrollOverviewSummary({
      appId: "app-a",
      access: {
        membershipId: "m1",
        permissions: [
          "hr.payroll.rules.read",
          "hr.payroll.periods.read",
          "hr.payroll.inputs.import",
          "hr.payroll.runs.read",
          "hr.payroll.payslips.read",
        ],
      },
      ruleSets: RULE_SETS,
      periods: [PERIOD_CLOSED, PERIOD_OPEN_NEW],
      selectedPeriodId: null,
      periodDetail: DETAIL,
      payslips: PAYSLIPS,
    });

    expect(summary.hasAnyCard).toBe(true);
    expect(summary.rules).toMatchObject({
      approvedCount: 1,
      draftCount: 1,
      rejectedCount: 1,
      href: "/app/app-a/tien-luong/bo-quy-tac",
    });
    expect(summary.rules.activeRuleSet?.name).toBe("Bảng lương chuẩn MẪU THỬ");
    expect(summary.period).toMatchObject({
      otherCount: 1,
      href: "/app/app-a/tien-luong/ky-luong?period=p-12",
    });
    expect(summary.inputs).toMatchObject({
      batchCount: 1,
      totalLines: 5,
      href: "/app/app-a/tien-luong/nhap-thu-cong?period=p-12",
    });
    expect(summary.runs).toMatchObject({
      href: "/app/app-a/tien-luong/ky-luong?period=p-12",
      detailHref:
        "/app/app-a/tien-luong/ky-luong?tab=run_detail&period=p-12&run=r-2",
    });
    expect(summary.payslips).toMatchObject({
      totalCount: 1,
      href: "/app/app-a/tien-luong/phieu-cua-toi?period=p-12",
    });
  });

  it("filters cards strictly by role (payslip-only vs approver vs none)", () => {
    const payslipOnly = buildPayrollOverviewSummary({
      appId: "app-a",
      access: { membershipId: "m3", permissions: ["hr.payroll.payslips.read"] },
      ruleSets: RULE_SETS,
      periods: [],
      selectedPeriodId: null,
      periodDetail: null,
      payslips: PAYSLIPS,
    });
    expect(payslipOnly.hasAnyCard).toBe(true);
    expect(payslipOnly.canViewPayslips).toBe(true);
    expect(payslipOnly.canViewRules).toBe(false);
    expect(payslipOnly.canViewPeriods).toBe(false);
    expect(payslipOnly.canViewInputs).toBe(false);
    expect(payslipOnly.canViewRuns).toBe(false);

    const approverOnly = buildPayrollOverviewSummary({
      appId: "app-a",
      access: {
        membershipId: "m2",
        permissions: ["hr.payroll.rules.read", "hr.payroll.runs.read", "hr.payroll.runs.approve"],
      },
      ruleSets: RULE_SETS,
      periods: [],
      selectedPeriodId: null,
      periodDetail: null,
      payslips: [],
    });
    expect(approverOnly.canViewRules).toBe(true);
    expect(approverOnly.canViewRuns).toBe(true);
    expect(approverOnly.canViewPeriods).toBe(false);
    expect(approverOnly.runs.href).toBe(
      "/app/app-a/tien-luong/ky-luong?tab=run_detail",
    );

    const noPerm = buildPayrollOverviewSummary({
      appId: "app-a",
      access: { membershipId: "m4", permissions: [] },
      ruleSets: [],
      periods: [],
      selectedPeriodId: null,
      periodDetail: null,
      payslips: [],
    });
    expect(noPerm.hasAnyCard).toBe(false);
  });
});
