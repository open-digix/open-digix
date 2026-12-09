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

import { BadRequestException } from '@nestjs/common';
import {
  isDecimalString,
  PayrollFormulaError,
  validateRuleDefinition,
  type ComponentKind,
  type PayrollComponent,
} from './payroll-formula';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CODE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const KINDS: readonly ComponentKind[] = ['earning', 'deduction', 'info'];
export const MAX_INPUT_LINES = 1000;

export function invalid(path: string, message?: string): never {
  throw new BadRequestException({
    error: {
      code: 'INVALID_PAYROLL_INPUT',
      path,
      message: message ?? `Invalid ${path}.`,
    },
  });
}

export function uuid(value: unknown, path: string): string {
  if (typeof value !== 'string' || !UUID.test(value)) invalid(path);
  return value.toLowerCase();
}

function object(value: unknown, path = 'body'): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    invalid(path);
  return value as Record<string, unknown>;
}

function exact(
  value: Record<string, unknown>,
  keys: readonly string[],
  path = 'body',
): void {
  if (Object.keys(value).some((key) => !keys.includes(key))) invalid(path);
}

function text(value: unknown, path: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    invalid(path);
  return value.trim();
}

function code(value: unknown, path: string): string {
  const result = text(value, path, 64);
  if (!CODE.test(result)) invalid(path);
  return result;
}

function isoDate(value: unknown, path: string): string {
  if (typeof value !== 'string' || !DATE.test(value)) invalid(path);
  const parsed = new Date(`${value}T00:00:00Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  )
    invalid(path);
  return value;
}

function version(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 1)
    invalid('expectedVersion');
  return value as number;
}

export interface RuleSetInput {
  readonly code: string;
  readonly name: string;
  readonly inputs: string[];
  readonly components: PayrollComponent[];
}

export function ruleSetInput(raw: unknown): RuleSetInput {
  const body = object(raw);
  exact(body, ['code', 'name', 'inputs', 'components']);
  if (!Array.isArray(body.inputs) || body.inputs.length > 50) invalid('inputs');
  if (
    !Array.isArray(body.components) ||
    body.components.length === 0 ||
    body.components.length > 50
  )
    invalid('components');
  const inputs = (body.inputs as unknown[]).map((item, index) =>
    text(item, `inputs[${index}]`, 64),
  );
  const components = (body.components as unknown[]).map((item, index) => {
    const path = `components[${index}]`;
    const value = object(item, path);
    exact(value, ['code', 'name', 'kind', 'formula', 'rounding'], path);
    if (!KINDS.includes(value.kind as ComponentKind)) invalid(`${path}.kind`);
    const rounding = value.rounding ?? 0;
    if (
      !Number.isInteger(rounding) ||
      (rounding as number) < 0 ||
      (rounding as number) > 4
    )
      invalid(`${path}.rounding`);
    return {
      code: text(value.code, `${path}.code`, 64),
      name: text(value.name, `${path}.name`, 160),
      kind: value.kind as ComponentKind,
      formula: text(value.formula, `${path}.formula`, 500),
      rounding: rounding as number,
    };
  });
  try {
    validateRuleDefinition({ inputs, components });
  } catch (error) {
    if (error instanceof PayrollFormulaError)
      throw new BadRequestException({
        error: {
          code: 'INVALID_PAYROLL_FORMULA',
          reason: error.code,
          message: error.message,
        },
      });
    throw error;
  }
  return {
    code: code(body.code, 'code'),
    name: text(body.name, 'name', 160),
    inputs,
    components,
  };
}

export interface PeriodInput {
  readonly code: string;
  readonly name: string;
  readonly startDate: string;
  readonly endDate: string;
}

export function periodInput(raw: unknown): PeriodInput {
  const body = object(raw);
  exact(body, ['code', 'name', 'startDate', 'endDate']);
  const result = {
    code: code(body.code, 'code'),
    name: text(body.name, 'name', 160),
    startDate: isoDate(body.startDate, 'startDate'),
    endDate: isoDate(body.endDate, 'endDate'),
  };
  if (result.endDate < result.startDate) invalid('endDate');
  return result;
}

export interface InputLine {
  readonly employeeRecordId: string;
  readonly employeeCode: string;
  readonly fullName: string;
  readonly membershipId: string | null;
  readonly values: Record<string, string>;
}

export interface InputBatchInput {
  readonly sourceType: 'manual';
  readonly sourceRef: string | null;
  readonly lines: InputLine[];
}

/**
 * Manual input batch. Employee/Attendance sources arrive through the source
 * port after integration, not through this endpoint.
 */
export function inputBatchInput(raw: unknown): InputBatchInput {
  const body = object(raw);
  exact(body, ['sourceType', 'sourceRef', 'lines']);
  if (body.sourceType !== 'manual')
    invalid('sourceType', "Only 'manual' batches can be posted directly.");
  if (
    !Array.isArray(body.lines) ||
    body.lines.length === 0 ||
    body.lines.length > MAX_INPUT_LINES
  )
    invalid('lines');
  const seen = new Set<string>();
  const lines = (body.lines as unknown[]).map((item, index) => {
    const path = `lines[${index}]`;
    const line = object(item, path);
    exact(
      line,
      [
        'employeeRecordId',
        'employeeCode',
        'fullName',
        'membershipId',
        'values',
      ],
      path,
    );
    const employeeRecordId = uuid(
      line.employeeRecordId,
      `${path}.employeeRecordId`,
    );
    if (seen.has(employeeRecordId))
      invalid(`${path}.employeeRecordId`, 'Duplicate employee.');
    seen.add(employeeRecordId);
    const values = object(line.values, `${path}.values`);
    const keys = Object.keys(values);
    if (keys.length > 50) invalid(`${path}.values`);
    for (const key of keys) {
      if (!/^[a-z][a-z0-9_]{0,63}$/.test(key) || !isDecimalString(values[key]))
        invalid(`${path}.values.${key}`, 'Values must be decimal strings.');
    }
    return {
      employeeRecordId,
      employeeCode: text(line.employeeCode, `${path}.employeeCode`, 64),
      fullName: text(line.fullName, `${path}.fullName`, 160),
      membershipId:
        line.membershipId === undefined || line.membershipId === null
          ? null
          : uuid(line.membershipId, `${path}.membershipId`),
      values: values as Record<string, string>,
    };
  });
  const sourceRef =
    body.sourceRef === undefined || body.sourceRef === null
      ? null
      : text(body.sourceRef, 'sourceRef', 200);
  if (sourceRef?.startsWith('completed-from:'))
    invalid(
      'sourceRef',
      'This source reference is reserved for completed attendance batches.',
    );
  return {
    sourceType: 'manual',
    sourceRef,
    lines,
  };
}

export interface CompleteSourceInput {
  readonly sourceBatchId: string;
  readonly ruleSetId: string;
  readonly supplements: {
    employeeRecordId: string;
    values: Record<string, string>;
  }[];
}

export function completeSourceInput(raw: unknown): CompleteSourceInput {
  const body = object(raw);
  exact(body, ['sourceBatchId', 'ruleSetId', 'supplements']);
  if (
    !Array.isArray(body.supplements) ||
    body.supplements.length === 0 ||
    body.supplements.length > MAX_INPUT_LINES
  )
    invalid('supplements');
  const seen = new Set<string>();
  const supplements = body.supplements.map((item: unknown, index: number) => {
    const path = `supplements[${index}]`;
    const entry = object(item, path);
    exact(entry, ['employeeRecordId', 'values'], path);
    const employeeRecordId = uuid(
      entry.employeeRecordId,
      `${path}.employeeRecordId`,
    );
    if (seen.has(employeeRecordId))
      invalid(`${path}.employeeRecordId`, 'Duplicate employee.');
    seen.add(employeeRecordId);
    const values = object(entry.values, `${path}.values`);
    if (Object.keys(values).length > 50) invalid(`${path}.values`);
    for (const [key, value] of Object.entries(values)) {
      if (!/^[a-z][a-z0-9_]{0,63}$/.test(key) || !isDecimalString(value))
        invalid(`${path}.values.${key}`, 'Values must be decimal strings.');
    }
    return { employeeRecordId, values: values as Record<string, string> };
  });
  return {
    sourceBatchId: uuid(body.sourceBatchId, 'sourceBatchId'),
    ruleSetId: uuid(body.ruleSetId, 'ruleSetId'),
    supplements,
  };
}

export function computeInput(raw: unknown): {
  ruleSetId: string;
  inputBatchId: string;
} {
  const body = object(raw);
  exact(body, ['ruleSetId', 'inputBatchId']);
  return {
    ruleSetId: uuid(body.ruleSetId, 'ruleSetId'),
    inputBatchId: uuid(body.inputBatchId, 'inputBatchId'),
  };
}

export function versionInput(raw: unknown): { expectedVersion: number } {
  const body = object(raw);
  exact(body, ['expectedVersion']);
  return { expectedVersion: version(body.expectedVersion) };
}

export function rejectInput(raw: unknown): {
  expectedVersion: number;
  reason: string;
} {
  const body = object(raw);
  exact(body, ['expectedVersion', 'reason']);
  return {
    expectedVersion: version(body.expectedVersion),
    reason: text(body.reason, 'reason', 500),
  };
}

export function writeKey(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 255)
    invalid('Idempotency-Key');
  return raw;
}
