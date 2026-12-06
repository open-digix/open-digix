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

import {
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { parseEmployeeCursor } from './employees.cursor';
import type { EmployeeListCursor, EmployeeStatus } from './employees.types';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMPLOYEE_STATUSES: readonly EmployeeStatus[] = [
  'active',
  'on_leave',
  'suspended',
  'terminated',
];

interface InputIssue {
  readonly path: string;
  readonly message: string;
}

export interface CreateEmployeeBody {
  readonly employeeCode: string;
  readonly fullName: string;
  readonly workEmail: string | null;
  readonly workPhone: string | null;
  readonly departmentRef: string | null;
  readonly positionRef: string | null;
  readonly accountMembershipId: string | null;
  readonly approverMembershipId: string | null;
  readonly employmentStatus: EmployeeStatus;
  readonly effectiveFrom: string;
  readonly effectiveTo: string | null;
}

export interface UpdateEmployeeBody extends CreateEmployeeBody {
  readonly expectedVersion: number;
}

export interface LinkEmployeeAccountBody {
  readonly membershipId: string;
  readonly expectedVersion: number;
}

export interface ProvisionEmployeeAccountBody {
  readonly username: string;
  readonly roleCode: string;
  readonly expectedVersion: number;
  readonly email?: string;
  readonly firstName?: string;
  readonly lastName?: string;
}

export interface ListEmployeesQuery {
  readonly limit: number;
  readonly cursor?: EmployeeListCursor;
  readonly status?: EmployeeStatus;
}

export function parseEmployeeId(value: string): string {
  const normalized = value.trim().toLowerCase();
  if (!UUID_PATTERN.test(normalized)) {
    throw new BadRequestException({
      error: {
        code: 'INVALID_EMPLOYEE_ID',
        message: 'employeeId must be a valid UUID.',
      },
    });
  }
  return normalized;
}

export function parseCreateEmployeeBody(body: unknown): CreateEmployeeBody {
  return parseEmployeeBody(body, false);
}

export function parseUpdateEmployeeBody(body: unknown): UpdateEmployeeBody {
  const value = asRecord(body);
  const parsed = parseEmployeeBody(value, true);
  const expectedVersion = value.expectedVersion;
  const issues: InputIssue[] = [];
  if (
    typeof expectedVersion !== 'number' ||
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 1
  ) {
    issues.push({
      path: '/expectedVersion',
      message: 'expectedVersion must be a positive integer.',
    });
  }
  if (issues.length > 0) throw invalidInput(issues);
  return { ...parsed, expectedVersion: expectedVersion as number };
}

export function parseLinkEmployeeAccountBody(
  body: unknown,
): LinkEmployeeAccountBody {
  const value = asRecord(body);
  const issues: InputIssue[] = [];
  for (const key of Object.keys(value)) {
    if (!['membershipId', 'expectedVersion'].includes(key)) {
      issues.push({ path: `/${key}`, message: 'Property is not allowed.' });
    }
  }
  const membershipId = optionalUuid(value, 'membershipId', issues);
  if (!membershipId) {
    issues.push({
      path: '/membershipId',
      message: 'membershipId must be a valid UUID.',
    });
  }
  const expectedVersion = value.expectedVersion;
  if (
    typeof expectedVersion !== 'number' ||
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 1
  ) {
    issues.push({
      path: '/expectedVersion',
      message: 'expectedVersion must be a positive integer.',
    });
  }
  if (issues.length > 0) throw invalidInput(issues);
  return {
    membershipId: membershipId!,
    expectedVersion: expectedVersion as number,
  };
}

export function parseProvisionEmployeeAccountBody(
  body: unknown,
): ProvisionEmployeeAccountBody {
  const value = asRecord(body);
  const issues: InputIssue[] = [];
  const allowed = new Set([
    'username',
    'roleCode',
    'expectedVersion',
    'email',
    'firstName',
    'lastName',
  ]);
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      issues.push({ path: `/${key}`, message: 'Property is not allowed.' });
    }
  }

  const username = requiredProvisionString(
    value,
    'username',
    64,
    issues,
  )?.toLowerCase();
  if (username && !/^[a-z][a-z0-9._-]{2,63}$/.test(username)) {
    issues.push({
      path: '/username',
      message:
        'username must start with a lowercase letter and contain 3-64 lowercase letters, digits, dots, underscores or hyphens.',
    });
  }
  const roleCode = requiredProvisionString(
    value,
    'roleCode',
    64,
    issues,
  )?.toLowerCase();
  if (roleCode && !/^[a-z][a-z0-9_-]{1,63}$/.test(roleCode)) {
    issues.push({
      path: '/roleCode',
      message: 'roleCode must be a valid application role code.',
    });
  }
  const expectedVersion = value.expectedVersion;
  if (
    typeof expectedVersion !== 'number' ||
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 1
  ) {
    issues.push({
      path: '/expectedVersion',
      message: 'expectedVersion must be a positive integer.',
    });
  }

  const email = optionalProvisionString(value, 'email', 320, issues);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    issues.push({
      path: '/email',
      message: 'email must be a valid email address.',
    });
  }
  const firstName = optionalProvisionString(value, 'firstName', 80, issues);
  const lastName = optionalProvisionString(value, 'lastName', 80, issues);
  if (
    firstName !== undefined &&
    lastName !== undefined &&
    `${lastName} ${firstName}`.length > 160
  ) {
    issues.push({
      path: '/',
      message:
        'firstName and lastName combined must contain at most 160 characters.',
    });
  }
  if (issues.length > 0) throw invalidInput(issues);
  return {
    username: username!.toLowerCase(),
    roleCode: roleCode!.toLowerCase(),
    expectedVersion: expectedVersion as number,
    ...(email !== undefined ? { email: email.toLowerCase() } : {}),
    ...(firstName !== undefined ? { firstName } : {}),
    ...(lastName !== undefined ? { lastName } : {}),
  };
}

export function parseListEmployeesQuery(
  query: Record<string, unknown>,
): ListEmployeesQuery {
  const rawLimit = query.limit;
  const cursor = parseEmployeeCursor(
    typeof query.cursor === 'string' ? query.cursor : undefined,
  );
  const limit =
    rawLimit === undefined || rawLimit === '' ? 20 : Number(rawLimit);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new UnprocessableEntityException({
      error: {
        code: 'INVALID_LIMIT',
        message: 'limit must be an integer between 1 and 100.',
      },
    });
  }
  const status = query.status === undefined ? undefined : query.status;
  if (status !== undefined && !isEmployeeStatus(status)) {
    throw invalidInput([
      { path: '/status', message: 'status is not supported.' },
    ]);
  }
  return {
    limit,
    ...(cursor ? { cursor } : {}),
    ...(status ? { status } : {}),
  };
}

function parseEmployeeBody(
  body: unknown,
  includeExpectedVersion: boolean,
): Omit<UpdateEmployeeBody, 'expectedVersion'> {
  const value = asRecord(body);
  const allowed = new Set([
    'employeeCode',
    'fullName',
    'workEmail',
    'workPhone',
    'departmentRef',
    'positionRef',
    'accountMembershipId',
    'approverMembershipId',
    'employmentStatus',
    'effectiveFrom',
    'effectiveTo',
    ...(includeExpectedVersion ? ['expectedVersion'] : []),
  ]);
  const issues: InputIssue[] = [];
  for (const key of Object.keys(value)) {
    if (!allowed.has(key))
      issues.push({ path: `/${key}`, message: 'Property is not allowed.' });
  }

  const employeeCode = requiredString(value, 'employeeCode', 64, issues);
  const fullName = requiredString(value, 'fullName', 160, issues);
  const workEmail = optionalNullableString(value, 'workEmail', 320, issues);
  const workPhone = optionalNullableString(value, 'workPhone', 32, issues);
  const departmentRef = optionalNullableString(
    value,
    'departmentRef',
    120,
    issues,
  );
  const positionRef = optionalNullableString(value, 'positionRef', 120, issues);
  const accountMembershipId = optionalUuid(
    value,
    'accountMembershipId',
    issues,
  );
  const approverMembershipId = optionalUuid(
    value,
    'approverMembershipId',
    issues,
  );
  const employmentStatus = value.employmentStatus ?? 'active';
  if (!isEmployeeStatus(employmentStatus)) {
    issues.push({
      path: '/employmentStatus',
      message: 'employmentStatus is not supported.',
    });
  }
  const effectiveFrom = requiredTimestamp(value, 'effectiveFrom', issues);
  const effectiveTo = optionalTimestamp(value, 'effectiveTo', issues);
  if (
    effectiveFrom &&
    effectiveTo &&
    Date.parse(effectiveTo) < Date.parse(effectiveFrom)
  ) {
    issues.push({
      path: '/effectiveTo',
      message: 'effectiveTo cannot be before effectiveFrom.',
    });
  }
  if (issues.length > 0) throw invalidInput(issues);
  return {
    employeeCode: employeeCode!,
    fullName: fullName!,
    workEmail,
    workPhone,
    departmentRef,
    positionRef,
    accountMembershipId,
    approverMembershipId,
    employmentStatus: employmentStatus as EmployeeStatus,
    effectiveFrom: effectiveFrom!,
    effectiveTo,
  };
}

function asRecord(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw invalidInput([{ path: '/', message: 'Body must be a JSON object.' }]);
  }
  return body as Record<string, unknown>;
}

function requiredProvisionString(
  value: Record<string, unknown>,
  key: string,
  max: number,
  issues: InputIssue[],
): string | undefined {
  const raw = value[key];
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    issues.push({ path: `/${key}`, message: `${key} is required.` });
    return undefined;
  }
  const normalized = raw.trim();
  if (normalized.length > max) {
    issues.push({
      path: `/${key}`,
      message: `${key} must contain at most ${max} characters.`,
    });
    return undefined;
  }
  return normalized;
}

function optionalProvisionString(
  value: Record<string, unknown>,
  key: string,
  max: number,
  issues: InputIssue[],
): string | undefined {
  if (value[key] === undefined) return undefined;
  return requiredProvisionString(value, key, max, issues);
}

function requiredString(
  value: Record<string, unknown>,
  key: string,
  max: number,
  issues: InputIssue[],
): string | undefined {
  if (typeof value[key] !== 'string' || value[key].trim().length === 0) {
    issues.push({
      path: `/${key}`,
      message: `${key} must be a non-empty string.`,
    });
    return undefined;
  }
  const normalized = value[key].trim();
  if (normalized.length > max)
    issues.push({
      path: `/${key}`,
      message: `${key} must contain at most ${max} characters.`,
    });
  return normalized;
}

function optionalNullableString(
  value: Record<string, unknown>,
  key: string,
  max: number,
  issues: InputIssue[],
): string | null {
  if (value[key] === undefined || value[key] === null) return null;
  return requiredString(value, key, max, issues) ?? null;
}

function optionalUuid(
  value: Record<string, unknown>,
  key: string,
  issues: InputIssue[],
): string | null {
  if (value[key] === undefined || value[key] === null || value[key] === '')
    return null;
  if (typeof value[key] !== 'string' || !UUID_PATTERN.test(value[key].trim())) {
    issues.push({ path: `/${key}`, message: `${key} must be a valid UUID.` });
    return null;
  }
  return value[key].trim().toLowerCase();
}

function requiredTimestamp(
  value: Record<string, unknown>,
  key: string,
  issues: InputIssue[],
): string | undefined {
  if (typeof value[key] !== 'string' || !isTimestamp(value[key])) {
    issues.push({
      path: `/${key}`,
      message: `${key} must be an ISO timestamp.`,
    });
    return undefined;
  }
  return new Date(value[key]).toISOString();
}

function optionalTimestamp(
  value: Record<string, unknown>,
  key: string,
  issues: InputIssue[],
): string | null {
  if (value[key] === undefined || value[key] === null || value[key] === '')
    return null;
  return requiredTimestamp(value, key, issues) ?? null;
}

function isTimestamp(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.includes('T') &&
    Number.isFinite(Date.parse(value))
  );
}

function isEmployeeStatus(value: unknown): value is EmployeeStatus {
  return (
    typeof value === 'string' &&
    EMPLOYEE_STATUSES.includes(value as EmployeeStatus)
  );
}

function invalidInput(issues: readonly InputIssue[]): BadRequestException {
  return new BadRequestException({
    error: {
      code: 'INVALID_EMPLOYEE_INPUT',
      message: 'Employee input is invalid.',
      issues,
    },
  });
}

export function requireEmployeeIdempotencyKey(
  value: string | undefined,
): string {
  const normalized = value?.trim() ?? '';
  if (normalized.length < 1 || normalized.length > 255) {
    throw new UnprocessableEntityException({
      error: {
        code: 'IDEMPOTENCY_KEY_REQUIRED',
        message: 'Idempotency-Key must contain 1-255 characters.',
      },
    });
  }
  return normalized;
}
