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

import { canPayroll } from "./access";
import { payrollHref } from "./navigation";
import type {
  PayrollAccess,
  PayrollInputBatch,
  PayrollPayslip,
  PayrollPeriod,
  PayrollPeriodDetail,
  PayrollRuleSet,
  PayrollRun,
} from "./types";

function comparePeriodsDesc(a: PayrollPeriod, b: PayrollPeriod): number {
  const byStart = (b.startDate ?? "").localeCompare(a.startDate ?? "");
  if (byStart !== 0) return byStart;
  const byCreated = (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
  if (byCreated !== 0) return byCreated;
  return (b.code ?? "").localeCompare(a.code ?? "");
}

/**
 * Chọn kỳ lương mặc định cho trang Tổng quan:
 * ưu tiên preferredPeriodId nếu hợp lệ, sau đó kỳ đang mở mới nhất,
 * và cuối cùng là kỳ mới nhất nếu mọi kỳ đã chốt.
 */
export function selectDefaultPayrollPeriod(
  periods: PayrollPeriod[],
  preferredPeriodId?: string | null,
): PayrollPeriod | null {
  if (periods.length === 0) return null;
  if (preferredPeriodId) {
    const found = periods.find((p) => p.id === preferredPeriodId);
    if (found) return found;
  }
  const sorted = [...periods].sort(comparePeriodsDesc);
  return sorted.find((p) => p.status === "open") ?? sorted[0] ?? null;
}

export interface PayrollOverviewSummary {
  canViewRules: boolean;
  canViewPeriods: boolean;
  canViewInputs: boolean;
  canViewRuns: boolean;
  canViewPayslips: boolean;
  hasAnyCard: boolean;
  rules: {
    approvedCount: number;
    draftCount: number;
    rejectedCount: number;
    activeRuleSet: PayrollRuleSet | null;
    href: string;
  };
  period: {
    selected: PayrollPeriod | null;
    otherCount: number;
    href: string;
  };
  inputs: {
    batchCount: number;
    totalLines: number;
    latestBatch: PayrollInputBatch | null;
    href: string;
  };
  runs: {
    latestRun: PayrollRun | null;
    href: string;
    detailHref: string | null;
  };
  payslips: {
    latest: PayrollPayslip | null;
    totalCount: number;
    href: string;
  };
}

export function buildPayrollOverviewSummary(options: {
  appId: string;
  access: PayrollAccess | null;
  ruleSets: PayrollRuleSet[];
  periods: PayrollPeriod[];
  selectedPeriodId: string | null;
  periodDetail: PayrollPeriodDetail | null;
  payslips: PayrollPayslip[];
}): PayrollOverviewSummary {
  const {
    appId,
    access,
    ruleSets,
    periods,
    selectedPeriodId,
    periodDetail,
    payslips,
  } = options;

  const canViewRules = canPayroll(access, "rules.read");
  const canViewPeriods = canPayroll(access, "periods.read");
  const canViewInputs = canPayroll(access, "inputs.import");
  const canViewRuns = canPayroll(access, "runs.read");
  const canViewPayslips = canPayroll(access, "payslips.read");

  const approvedRules = ruleSets.filter((r) => r.status === "approved");
  const draftRules = ruleSets.filter((r) => r.status === "draft");
  const rejectedRules = ruleSets.filter((r) => r.status === "rejected");
  const activeRuleSet =
    [...approvedRules].sort((a, b) => b.revision - a.revision)[0] ?? null;

  const selectedPeriod =
    selectDefaultPayrollPeriod(periods, selectedPeriodId) ?? null;
  const effectivePeriodId = selectedPeriod?.id ?? selectedPeriodId ?? null;

  const batches =
    periodDetail && periodDetail.id === effectivePeriodId
      ? periodDetail.inputBatches
      : [];
  const latestBatch =
    [...batches].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ??
    null;
  const totalLines = batches.reduce((acc, b) => acc + b.lineCount, 0);

  const runs =
    periodDetail && periodDetail.id === effectivePeriodId
      ? periodDetail.runs
      : [];
  const latestRun = [...runs].sort((a, b) => b.runNo - a.runNo)[0] ?? null;

  const latestPayslip =
    [...payslips].sort((a, b) => b.approvedAt.localeCompare(a.approvedAt))[0] ??
    null;

  return {
    canViewRules,
    canViewPeriods,
    canViewInputs,
    canViewRuns,
    canViewPayslips,
    hasAnyCard:
      canViewRules ||
      canViewPeriods ||
      canViewInputs ||
      canViewRuns ||
      canViewPayslips,
    rules: {
      approvedCount: approvedRules.length,
      draftCount: draftRules.length,
      rejectedCount: rejectedRules.length,
      activeRuleSet,
      href: payrollHref(appId, "rule_sets"),
    },
    period: {
      selected: selectedPeriod,
      otherCount: selectedPeriod ? Math.max(0, periods.length - 1) : 0,
      href: payrollHref(appId, "periods", effectivePeriodId),
    },
    inputs: {
      batchCount: batches.length,
      totalLines,
      latestBatch,
      href: payrollHref(appId, "manual_input", effectivePeriodId),
    },
    runs: {
      latestRun,
      href: canViewPeriods
        ? payrollHref(appId, "periods", effectivePeriodId)
        : payrollHref(appId, "run_detail"),
      detailHref: latestRun
        ? payrollHref(appId, "run_detail", effectivePeriodId, latestRun.id)
        : null,
    },
    payslips: {
      latest: latestPayslip,
      totalCount: payslips.length,
      href: payrollHref(appId, "my_payslips", effectivePeriodId),
    },
  };
}
