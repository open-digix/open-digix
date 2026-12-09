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

import "server-only";
import { randomUUID } from "node:crypto";
import { apiCall, ApiError } from "../api/server";
import type {
  CompleteSourceInputsBody,
  PayrollAccess,
  PayrollTenantMemberOption,
  CreatePeriodInput,
  CreateRuleSetInput,
  ImportManualInputsBody,
  PayrollInputBatch,
  PayrollInputBatchDetail,
  PayrollPayslip,
  PayrollPeriod,
  PayrollPeriodDetail,
  PayrollRuleSet,
  PayrollRun,
  PayrollRunDetail,
} from "./types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function assertPayrollUuid(value: string, label: string): string {
  const trimmed = (value || "").trim().toLowerCase();
  if (!UUID_REGEX.test(trimmed)) {
    throw new ApiError(
      400,
      "INVALID_PAYROLL_INPUT",
      `Mã ${label} không hợp lệ.`,
      { path: label },
    );
  }
  return encodeURIComponent(trimmed);
}

function basePath(appId: string): string {
  return `/v1/apps/${assertPayrollUuid(appId, "appId")}/payroll`;
}

function resolveKey(key?: string): string {
  const trimmed = (key || "").trim();
  return trimmed || randomUUID();
}

export async function listRuleSets(appId: string): Promise<PayrollRuleSet[]> {
  const res = await apiCall<{ items?: PayrollRuleSet[] }>(
    `${basePath(appId)}/rule-sets`,
  );
  return Array.isArray(res?.items) ? res.items : [];
}

export async function getRuleSet(
  appId: string,
  ruleSetId: string,
): Promise<PayrollRuleSet> {
  return apiCall<PayrollRuleSet>(
    `${basePath(appId)}/rule-sets/${assertPayrollUuid(ruleSetId, "ruleSetId")}`,
  );
}

export async function validateRuleSet(
  appId: string,
  body: CreateRuleSetInput,
): Promise<{ valid: true }> {
  return apiCall<{ valid: true }>(`${basePath(appId)}/rule-sets/validate`, {
    method: "POST",
    body,
  });
}

export async function createRuleSet(
  appId: string,
  body: CreateRuleSetInput,
  idempotencyKey?: string,
): Promise<PayrollRuleSet> {
  return apiCall<PayrollRuleSet>(`${basePath(appId)}/rule-sets`, {
    method: "POST",
    headers: { "Idempotency-Key": resolveKey(idempotencyKey) },
    body,
  });
}

export async function approveRuleSet(
  appId: string,
  ruleSetId: string,
  idempotencyKey?: string,
): Promise<PayrollRuleSet> {
  return apiCall<PayrollRuleSet>(
    `${basePath(appId)}/rule-sets/${assertPayrollUuid(ruleSetId, "ruleSetId")}/actions/approve`,
    {
      method: "POST",
      headers: { "Idempotency-Key": resolveKey(idempotencyKey) },
    },
  );
}

export async function rejectRuleSet(
  appId: string,
  ruleSetId: string,
  reason: string,
  idempotencyKey?: string,
): Promise<PayrollRuleSet> {
  return apiCall<PayrollRuleSet>(
    `${basePath(appId)}/rule-sets/${assertPayrollUuid(ruleSetId, "ruleSetId")}/actions/reject`,
    {
      method: "POST",
      headers: { "Idempotency-Key": resolveKey(idempotencyKey) },
      body: { reason },
    },
  );
}

export async function listPeriods(appId: string): Promise<PayrollPeriod[]> {
  const res = await apiCall<{ items?: PayrollPeriod[] }>(
    `${basePath(appId)}/periods`,
  );
  return Array.isArray(res?.items) ? res.items : [];
}

export async function getPeriodDetail(
  appId: string,
  periodId: string,
): Promise<PayrollPeriodDetail> {
  return apiCall<PayrollPeriodDetail>(
    `${basePath(appId)}/periods/${assertPayrollUuid(periodId, "periodId")}`,
  );
}

export async function createPeriod(
  appId: string,
  body: CreatePeriodInput,
  idempotencyKey?: string,
): Promise<PayrollPeriod> {
  return apiCall<PayrollPeriod>(`${basePath(appId)}/periods`, {
    method: "POST",
    headers: { "Idempotency-Key": resolveKey(idempotencyKey) },
    body,
  });
}

export async function importManualInputs(
  appId: string,
  periodId: string,
  body: ImportManualInputsBody,
  idempotencyKey?: string,
): Promise<PayrollInputBatch> {
  return apiCall<PayrollInputBatch>(
    `${basePath(appId)}/periods/${assertPayrollUuid(periodId, "periodId")}/inputs`,
    {
      method: "POST",
      headers: { "Idempotency-Key": resolveKey(idempotencyKey) },
      body,
    },
  );
}

export async function syncPeriodInputs(
  appId: string,
  periodId: string,
  idempotencyKey?: string,
): Promise<PayrollInputBatch> {
  return apiCall<PayrollInputBatch>(
    `${basePath(appId)}/periods/${assertPayrollUuid(periodId, "periodId")}/inputs/sync`,
    {
      method: "POST",
      headers: { "Idempotency-Key": resolveKey(idempotencyKey) },
    },
  );
}

export async function completeSourceInputs(
  appId: string,
  periodId: string,
  body: CompleteSourceInputsBody,
  idempotencyKey?: string,
): Promise<PayrollInputBatch> {
  return apiCall<PayrollInputBatch>(
    `${basePath(appId)}/periods/${assertPayrollUuid(periodId, "periodId")}/inputs/complete`,
    {
      method: "POST",
      headers: { "Idempotency-Key": resolveKey(idempotencyKey) },
      body,
    },
  );
}

export async function getInputBatch(
  appId: string,
  periodId: string,
  batchId: string,
): Promise<PayrollInputBatchDetail> {
  return apiCall<PayrollInputBatchDetail>(
    `${basePath(appId)}/periods/${assertPayrollUuid(periodId, "periodId")}/inputs/${assertPayrollUuid(batchId, "batchId")}`,
  );
}

export async function computePayrollRun(
  appId: string,
  periodId: string,
  body: { ruleSetId: string; inputBatchId: string },
  idempotencyKey?: string,
): Promise<PayrollRun> {
  return apiCall<PayrollRun>(
    `${basePath(appId)}/periods/${assertPayrollUuid(periodId, "periodId")}/runs`,
    {
      method: "POST",
      headers: { "Idempotency-Key": resolveKey(idempotencyKey) },
      body,
    },
  );
}

export async function getPayrollRun(
  appId: string,
  runId: string,
): Promise<PayrollRunDetail> {
  return apiCall<PayrollRunDetail>(
    `${basePath(appId)}/runs/${assertPayrollUuid(runId, "runId")}`,
  );
}

export async function submitPayrollRun(
  appId: string,
  runId: string,
  expectedVersion: number,
  idempotencyKey?: string,
): Promise<PayrollRun> {
  return apiCall<PayrollRun>(
    `${basePath(appId)}/runs/${assertPayrollUuid(runId, "runId")}/actions/submit`,
    {
      method: "POST",
      headers: { "Idempotency-Key": resolveKey(idempotencyKey) },
      body: { expectedVersion },
    },
  );
}

export async function approvePayrollRun(
  appId: string,
  runId: string,
  expectedVersion: number,
  idempotencyKey?: string,
): Promise<PayrollRun> {
  return apiCall<PayrollRun>(
    `${basePath(appId)}/runs/${assertPayrollUuid(runId, "runId")}/actions/approve`,
    {
      method: "POST",
      headers: { "Idempotency-Key": resolveKey(idempotencyKey) },
      body: { expectedVersion },
    },
  );
}

export async function rejectPayrollRun(
  appId: string,
  runId: string,
  expectedVersion: number,
  reason: string,
  idempotencyKey?: string,
): Promise<PayrollRun> {
  return apiCall<PayrollRun>(
    `${basePath(appId)}/runs/${assertPayrollUuid(runId, "runId")}/actions/reject`,
    {
      method: "POST",
      headers: { "Idempotency-Key": resolveKey(idempotencyKey) },
      body: { expectedVersion, reason },
    },
  );
}

export async function listMyPayslips(appId: string): Promise<PayrollPayslip[]> {
  const res = await apiCall<{ items?: PayrollPayslip[] }>(
    `${basePath(appId)}/payslips/me`,
  );
  return Array.isArray(res?.items) ? res.items : [];
}

export async function getPayrollAccess(appId: string): Promise<PayrollAccess> {
  const res = await apiCall<PayrollAccess>(`${basePath(appId)}/access`);
  return {
    membershipId: res?.membershipId ?? "",
    permissions: Array.isArray(res?.permissions) ? res.permissions : [],
  };
}

export async function listPayrollMembers(
  appId: string,
): Promise<PayrollTenantMemberOption[]> {
  const res = await apiCall<{ items?: PayrollTenantMemberOption[] }>(
    `${basePath(appId)}/members`,
  );
  return Array.isArray(res?.items) ? res.items : [];
}
