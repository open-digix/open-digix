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

"use server";

import { ApiError } from "../api/server";
import {
  completeSourceInputs,
  approvePayrollRun,
  approveRuleSet,
  rejectRuleSet,
  computePayrollRun,
  createPeriod,
  createRuleSet,
  getInputBatch,
  getPayrollAccess,
  getPayrollRun,
  getPeriodDetail,
  getRuleSet,
  importManualInputs,
  listMyPayslips,
  listPayrollMembers,
  listPeriods,
  listRuleSets,
  rejectPayrollRun,
  submitPayrollRun,
  syncPeriodInputs,
  validateRuleSet,
} from "./client";
import { formatPayrollErrorVi } from "./format";
import type {
  CompleteSourceInputsBody,
  CreatePeriodInput,
  CreateRuleSetInput,
  ImportManualInputsBody,
  PayrollAccess,
  PayrollActionResult,
  PayrollInputBatch,
  PayrollInputBatchDetail,
  PayrollPayslip,
  PayrollPeriod,
  PayrollPeriodDetail,
  PayrollRuleSet,
  PayrollRun,
  PayrollRunDetail,
  PayrollTenantMemberOption,
} from "./types";

function extractPathReason(details: unknown): {
  path?: string;
  reason?: string;
} {
  if (!details || typeof details !== "object") return {};
  const record = details as Record<string, unknown>;
  return {
    path: typeof record.path === "string" ? record.path : undefined,
    reason: typeof record.reason === "string" ? record.reason : undefined,
  };
}

function handleError<T>(err: unknown): PayrollActionResult<T> {
  if (err instanceof ApiError) {
    const { path, reason } = extractPathReason(err.details);
    return {
      ok: false,
      status: err.status,
      code: err.code,
      path,
      reason,
      message: formatPayrollErrorVi(err.code, err.status, err.message, {
        path,
        reason,
      }),
    };
  }
  return {
    ok: false,
    status: 500,
    code: "UNEXPECTED_ERROR",
    message: "Đã có lỗi không xác định. Vui lòng thử lại.",
  };
}

export async function listRuleSetsAction(
  appId: string,
): Promise<PayrollActionResult<PayrollRuleSet[]>> {
  try {
    return { ok: true, status: 200, data: await listRuleSets(appId) };
  } catch (err) {
    return handleError(err);
  }
}

export async function getRuleSetAction(
  appId: string,
  ruleSetId: string,
): Promise<PayrollActionResult<PayrollRuleSet>> {
  try {
    return { ok: true, status: 200, data: await getRuleSet(appId, ruleSetId) };
  } catch (err) {
    return handleError(err);
  }
}

export async function validateRuleSetAction(
  appId: string,
  body: CreateRuleSetInput,
): Promise<PayrollActionResult<{ valid: true }>> {
  try {
    return { ok: true, status: 200, data: await validateRuleSet(appId, body) };
  } catch (err) {
    return handleError(err);
  }
}

export async function createRuleSetAction(
  appId: string,
  body: CreateRuleSetInput,
  idempotencyKey?: string,
): Promise<PayrollActionResult<PayrollRuleSet>> {
  try {
    return {
      ok: true,
      status: 201,
      data: await createRuleSet(appId, body, idempotencyKey),
    };
  } catch (err) {
    return handleError(err);
  }
}

export async function approveRuleSetAction(
  appId: string,
  ruleSetId: string,
  idempotencyKey?: string,
): Promise<PayrollActionResult<PayrollRuleSet>> {
  try {
    return {
      ok: true,
      status: 200,
      data: await approveRuleSet(appId, ruleSetId, idempotencyKey),
    };
  } catch (err) {
    return handleError(err);
  }
}

export async function rejectRuleSetAction(
  appId: string,
  ruleSetId: string,
  reason: string,
  idempotencyKey?: string,
): Promise<PayrollActionResult<PayrollRuleSet>> {
  try {
    return {
      ok: true,
      status: 200,
      data: await rejectRuleSet(appId, ruleSetId, reason, idempotencyKey),
    };
  } catch (err) {
    return handleError(err);
  }
}

export async function listPeriodsAction(
  appId: string,
): Promise<PayrollActionResult<PayrollPeriod[]>> {
  try {
    return { ok: true, status: 200, data: await listPeriods(appId) };
  } catch (err) {
    return handleError(err);
  }
}

export async function getPeriodDetailAction(
  appId: string,
  periodId: string,
): Promise<PayrollActionResult<PayrollPeriodDetail>> {
  try {
    return {
      ok: true,
      status: 200,
      data: await getPeriodDetail(appId, periodId),
    };
  } catch (err) {
    return handleError(err);
  }
}

export async function createPeriodAction(
  appId: string,
  body: CreatePeriodInput,
  idempotencyKey?: string,
): Promise<PayrollActionResult<PayrollPeriod>> {
  try {
    return {
      ok: true,
      status: 201,
      data: await createPeriod(appId, body, idempotencyKey),
    };
  } catch (err) {
    return handleError(err);
  }
}

export async function importManualInputsAction(
  appId: string,
  periodId: string,
  body: ImportManualInputsBody,
  idempotencyKey?: string,
): Promise<PayrollActionResult<PayrollInputBatch>> {
  try {
    return {
      ok: true,
      status: 201,
      data: await importManualInputs(appId, periodId, body, idempotencyKey),
    };
  } catch (err) {
    return handleError(err);
  }
}

export async function syncPeriodInputsAction(
  appId: string,
  periodId: string,
  idempotencyKey?: string,
): Promise<PayrollActionResult<PayrollInputBatch>> {
  try {
    return {
      ok: true,
      status: 201,
      data: await syncPeriodInputs(appId, periodId, idempotencyKey),
    };
  } catch (err) {
    return handleError(err);
  }
}

export async function completeSourceInputsAction(
  appId: string,
  periodId: string,
  body: CompleteSourceInputsBody,
  idempotencyKey?: string,
): Promise<PayrollActionResult<PayrollInputBatch>> {
  try {
    return {
      ok: true,
      status: 201,
      data: await completeSourceInputs(appId, periodId, body, idempotencyKey),
    };
  } catch (err) {
    return handleError(err);
  }
}

export async function getInputBatchAction(
  appId: string,
  periodId: string,
  batchId: string,
): Promise<PayrollActionResult<PayrollInputBatchDetail>> {
  try {
    return {
      ok: true,
      status: 200,
      data: await getInputBatch(appId, periodId, batchId),
    };
  } catch (err) {
    return handleError(err);
  }
}

export async function computePayrollRunAction(
  appId: string,
  periodId: string,
  body: { ruleSetId: string; inputBatchId: string },
  idempotencyKey?: string,
): Promise<PayrollActionResult<PayrollRun>> {
  try {
    return {
      ok: true,
      status: 201,
      data: await computePayrollRun(appId, periodId, body, idempotencyKey),
    };
  } catch (err) {
    return handleError(err);
  }
}

export async function getPayrollRunAction(
  appId: string,
  runId: string,
): Promise<PayrollActionResult<PayrollRunDetail>> {
  try {
    return { ok: true, status: 200, data: await getPayrollRun(appId, runId) };
  } catch (err) {
    return handleError(err);
  }
}

export async function submitPayrollRunAction(
  appId: string,
  runId: string,
  expectedVersion: number,
  idempotencyKey?: string,
): Promise<PayrollActionResult<PayrollRun>> {
  try {
    return {
      ok: true,
      status: 200,
      data: await submitPayrollRun(
        appId,
        runId,
        expectedVersion,
        idempotencyKey,
      ),
    };
  } catch (err) {
    return handleError(err);
  }
}

export async function approvePayrollRunAction(
  appId: string,
  runId: string,
  expectedVersion: number,
  idempotencyKey?: string,
): Promise<PayrollActionResult<PayrollRun>> {
  try {
    return {
      ok: true,
      status: 200,
      data: await approvePayrollRun(
        appId,
        runId,
        expectedVersion,
        idempotencyKey,
      ),
    };
  } catch (err) {
    return handleError(err);
  }
}

export async function rejectPayrollRunAction(
  appId: string,
  runId: string,
  expectedVersion: number,
  reason: string,
  idempotencyKey?: string,
): Promise<PayrollActionResult<PayrollRun>> {
  try {
    return {
      ok: true,
      status: 200,
      data: await rejectPayrollRun(
        appId,
        runId,
        expectedVersion,
        reason,
        idempotencyKey,
      ),
    };
  } catch (err) {
    return handleError(err);
  }
}

export async function listMyPayslipsAction(
  appId: string,
): Promise<PayrollActionResult<PayrollPayslip[]>> {
  try {
    return { ok: true, status: 200, data: await listMyPayslips(appId) };
  } catch (err) {
    return handleError(err);
  }
}

export async function listPayrollTenantMembersAction(
  appId: string,
): Promise<PayrollTenantMemberOption[]> {
  try {
    return await listPayrollMembers(appId);
  } catch {
    // Không có quyền nhập đầu vào thì không cần danh sách thành viên.
    return [];
  }
}

export async function getPayrollAccessAction(
  appId: string,
): Promise<PayrollActionResult<PayrollAccess>> {
  try {
    return { ok: true, status: 200, data: await getPayrollAccess(appId) };
  } catch (err) {
    return handleError(err);
  }
}
