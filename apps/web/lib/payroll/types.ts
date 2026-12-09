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

export type PayrollComponentKind = "earning" | "deduction" | "info";

export interface PayrollRuleComponent {
  code: string;
  name: string;
  kind: PayrollComponentKind;
  formula: string;
  rounding: number;
}

export interface PayrollRuleSet {
  id: string;
  code: string;
  revision: number;
  name: string;
  inputs: string[];
  components: PayrollRuleComponent[];
  status: "draft" | "approved" | "rejected";
  createdByMembershipId: string;
  approvedByMembershipId: string | null;
  approvedAt: string | null;
  rejectedByMembershipId?: string | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  createdAt: string;
}

export interface CreateRuleSetInput {
  code: string;
  name: string;
  inputs: string[];
  components: PayrollRuleComponent[];
}

export interface PayrollPeriod {
  id: string;
  code: string;
  name: string;
  startDate: string;
  endDate: string;
  status: "open" | "closed";
  closedRunId: string | null;
  version: number;
  createdAt: string;
}

export interface CreatePeriodInput {
  code: string;
  name: string;
  startDate: string;
  endDate: string;
}

export interface PayrollInputBatch {
  id: string;
  periodId: string;
  sourceType: string;
  sourceRef: string | null;
  sourceRevision: string | null;
  checksum: string;
  lineCount: number;
  createdByMembershipId: string;
  createdAt: string;
}

export interface PayrollInputLinePayload {
  employeeRecordId: string;
  employeeCode: string;
  fullName: string;
  membershipId?: string | null;
  values: Record<string, string>;
}

export interface ImportManualInputsBody {
  sourceType: "manual";
  sourceRef?: string;
  lines: PayrollInputLinePayload[];
}

export interface CompleteSourceInputsBody {
  sourceBatchId: string;
  ruleSetId: string;
  supplements: {
    employeeRecordId: string;
    values: Record<string, string>;
  }[];
}

export interface PayrollInputBatchDetail extends PayrollInputBatch {
  lines: PayrollInputLinePayload[];
}

export type PayrollRunStatus =
  | "draft"
  | "submitted"
  | "approved"
  | "rejected"
  | "superseded";

export interface PayrollRun {
  id: string;
  periodId: string;
  runNo: number;
  ruleSetId: string;
  inputBatchId: string;
  inputHash: string;
  status: PayrollRunStatus;
  lineCount: number;
  blockedCount: number;
  totalGross: string;
  totalDeductions: string;
  totalNet: string;
  createdByMembershipId: string;
  submittedByMembershipId: string | null;
  submittedAt: string | null;
  decidedByMembershipId: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  version: number;
  createdAt: string;
}

export interface PayrollLineComponentValue {
  code: string;
  name: string;
  kind: PayrollComponentKind;
  amount: string | null;
}

export interface PayrollLine {
  employeeRecordId: string;
  employeeCode: string;
  fullName: string;
  membershipId: string | null;
  status: "ok" | "blocked";
  errorCode: string | null;
  components: PayrollLineComponentValue[];
  gross: string | null;
  deductions: string | null;
  net: string | null;
}

export interface PayrollRunDetail extends PayrollRun {
  lines: PayrollLine[];
}

export interface PayrollPeriodDetail extends PayrollPeriod {
  inputBatches: PayrollInputBatch[];
  runs: PayrollRun[];
}

export interface PayrollPayslip extends PayrollLine {
  periodId: string;
  periodCode: string;
  periodName: string;
  startDate: string;
  endDate: string;
  runId: string;
  runNo: number;
  approvedAt: string;
}

export type PayrollActionResult<T> =
  | {
      ok: true;
      status: number;
      data: T;
    }
  | {
      ok: false;
      status: number;
      code: string;
      message: string;
      path?: string;
      reason?: string;
    };

export interface PayrollTenantMemberOption {
  membershipId: string;
  displayName: string;
}

/** Quyền Tiền lương của người đang đăng nhập (chỉ để ẩn/hiện nút). */
export interface PayrollAccess {
  membershipId: string;
  permissions: string[];
}
