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
import {
  formatPayrollErrorVi,
  formatVndAmount,
  parseApiInputPath,
  parsePayrollCsv,
} from "./format";

const mockApiCall = vi.fn();

vi.mock("../api/server", () => ({
  apiCall: (...args: unknown[]) => mockApiCall(...args),
  ApiError: class MockApiError extends Error {
    status: number;
    code: string;
    details?: unknown;
    constructor(status: number, code: string, message: string, details?: unknown) {
      super(message);
      this.status = status;
      this.code = code;
      this.details = details;
    }
  },
}));

import {
  approvePayrollRun,
  computePayrollRun,
  createPeriod,
  createRuleSet,
  importManualInputs,
  listMyPayslips,
  listPeriods,
  listRuleSets,
  rejectPayrollRun,
  submitPayrollRun,
  syncPeriodInputs,
  validateRuleSet,
} from "./client";

const APP_ID = "11111111-1111-4111-8111-111111111111";
const PERIOD_ID = "22222222-2222-4222-8222-222222222222";
const RULE_ID = "33333333-3333-4333-8333-333333333333";
const BATCH_ID = "44444444-4444-4444-8444-444444444444";
const RUN_ID = "55555555-5555-4555-8555-555555555555";

describe("payroll client API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("goi dung duong dan GET rule-sets, periods, payslips/me", async () => {
    mockApiCall.mockResolvedValue({ items: [] });

    await listRuleSets(APP_ID);
    expect(mockApiCall).toHaveBeenCalledWith(`/v1/apps/${APP_ID}/payroll/rule-sets`);

    await listPeriods(APP_ID);
    expect(mockApiCall).toHaveBeenCalledWith(`/v1/apps/${APP_ID}/payroll/periods`);

    await listMyPayslips(APP_ID);
    expect(mockApiCall).toHaveBeenCalledWith(`/v1/apps/${APP_ID}/payroll/payslips/me`);
  });

  it("gui Idempotency-Key cho moi lenh ghi payroll", async () => {
    mockApiCall.mockResolvedValue({ id: PERIOD_ID });

    await createRuleSet(
      APP_ID,
      {
        code: "LUONG-MAU-THU",
        name: "Quy tac MẪU THỬ",
        inputs: ["base_salary"],
        components: [
          {
            code: "base",
            name: "Lương cơ bản",
            kind: "earning",
            formula: "base_salary",
            rounding: 0,
          },
        ],
      },
      "idem-rs-1",
    );
    expect(mockApiCall).toHaveBeenCalledWith(
      `/v1/apps/${APP_ID}/payroll/rule-sets`,
      expect.objectContaining({
        method: "POST",
        headers: { "Idempotency-Key": "idem-rs-1" },
      }),
    );

    await validateRuleSet(APP_ID, {
      code: "LUONG-MAU-THU",
      name: "Quy tac MẪU THỬ",
      inputs: ["base_salary"],
      components: [
        {
          code: "base",
          name: "Lương cơ bản",
          kind: "earning",
          formula: "base_salary",
          rounding: 0,
        },
      ],
    });
    expect(mockApiCall).toHaveBeenCalledWith(
      `/v1/apps/${APP_ID}/payroll/rule-sets/validate`,
      expect.objectContaining({ method: "POST" }),
    );

    await createPeriod(
      APP_ID,
      {
        code: "2026-12",
        name: "Kỳ MẪU THỬ 2026-12",
        startDate: "2026-12-01",
        endDate: "2026-12-31",
      },
      "idem-p-1",
    );
    expect(mockApiCall).toHaveBeenCalledWith(
      `/v1/apps/${APP_ID}/payroll/periods`,
      expect.objectContaining({
        method: "POST",
        headers: { "Idempotency-Key": "idem-p-1" },
      }),
    );

    await importManualInputs(
      APP_ID,
      PERIOD_ID,
      {
        sourceType: "manual",
        lines: [
          {
            employeeRecordId: "66666666-6666-4666-8666-666666666666",
            employeeCode: "NV01",
            fullName: "Nguyen Van A MẪU THỬ",
            values: { base_salary: "15000000" },
          },
        ],
      },
      "idem-in-1",
    );
    expect(mockApiCall).toHaveBeenCalledWith(
      `/v1/apps/${APP_ID}/payroll/periods/${PERIOD_ID}/inputs`,
      expect.objectContaining({
        method: "POST",
        headers: { "Idempotency-Key": "idem-in-1" },
      }),
    );

    await syncPeriodInputs(APP_ID, PERIOD_ID, "idem-sync-1");
    expect(mockApiCall).toHaveBeenCalledWith(
      `/v1/apps/${APP_ID}/payroll/periods/${PERIOD_ID}/inputs/sync`,
      expect.objectContaining({
        method: "POST",
        headers: { "Idempotency-Key": "idem-sync-1" },
      }),
    );

    await computePayrollRun(
      APP_ID,
      PERIOD_ID,
      { ruleSetId: RULE_ID, inputBatchId: BATCH_ID },
      "idem-run-1",
    );
    expect(mockApiCall).toHaveBeenCalledWith(
      `/v1/apps/${APP_ID}/payroll/periods/${PERIOD_ID}/runs`,
      expect.objectContaining({
        method: "POST",
        headers: { "Idempotency-Key": "idem-run-1" },
        body: { ruleSetId: RULE_ID, inputBatchId: BATCH_ID },
      }),
    );

    await submitPayrollRun(APP_ID, RUN_ID, 1, "idem-sub-1");
    await approvePayrollRun(APP_ID, RUN_ID, 2, "idem-app-1");
    await rejectPayrollRun(APP_ID, RUN_ID, 2, "Sai cong MẪU THỬ", "idem-rej-1");
    expect(mockApiCall).toHaveBeenCalledWith(
      `/v1/apps/${APP_ID}/payroll/runs/${RUN_ID}/actions/reject`,
      expect.objectContaining({
        method: "POST",
        headers: { "Idempotency-Key": "idem-rej-1" },
        body: { expectedVersion: 2, reason: "Sai cong MẪU THỬ" },
      }),
    );
  });
});

describe("payroll CSV parser & formatters", () => {
  it("phan tich CSV hop le, sinh UUID va bao loi dung o sai dinh dang so", () => {
    let seq = 0;
    const csv = [
      "employeeCode,fullName,base_salary,work_days,standard_days",
      "NV01,Tran Van A MẪU THỬ,15000000,22,22",
      "NV02,Le Thi B MẪU THỬ,12000000,abc,22",
    ].join("\n");

    const parsed = parsePayrollCsv(
      csv,
      ["base_salary", "work_days", "standard_days"],
      () => `00000000-0000-4000-8000-00000000000${++seq}`,
    );

    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0].employeeRecordId).toBe(
      "00000000-0000-4000-8000-000000000001",
    );
    expect(parsed.rows[0].values).toEqual({
      base_salary: "15000000",
      work_days: "22",
      standard_days: "22",
    });
    expect(parsed.errors).toHaveLength(1);
    expect(parsed.errors[0]).toMatchObject({
      rowIndex: 1,
      field: "values.work_days",
    });
  });

  it("dinh dang tien Viet va khong bao gio hien 0 cho gia tri null", () => {
    expect(formatVndAmount("15000000.0000")).toBe("15.000.000 đ");
    expect(formatVndAmount(null)).toBe("—");
    expect(formatVndAmount(undefined)).toBe("—");
    expect(parseApiInputPath("lines[1].values.work_days")).toEqual({
      rowIndex: 1,
      field: "values.work_days",
    });
    expect(formatPayrollErrorVi("PAYROLL_SOURCE_BLOCKED", 409, undefined, { reason: "not_granted" })).toContain("Chưa cấp quyền nguồn");
    expect(formatPayrollErrorVi("PAYROLL_SOURCE_BLOCKED", 409, undefined, { reason: "not_closed" })).toContain("Kỳ công chưa được xác nhận");
    expect(formatPayrollErrorVi("PAYROLL_SOURCE_BLOCKED", 409, undefined, { reason: "not_connected" })).toContain("chưa được cấu hình");
    expect(formatPayrollErrorVi("PAYROLL_SOURCE_EMPTY", 409)).toContain("không có dữ liệu");
    expect(formatPayrollErrorVi("PAYROLL_SELF_APPROVAL", 403)).toBe(
      "Bạn đã lập hoặc gửi lần tính này nên không thể tự duyệt",
    );
  });
});
