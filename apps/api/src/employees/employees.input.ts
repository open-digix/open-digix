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

export interface DeleteEmployeeBody {
  readonly reason: string;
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
        message: 'Mã nhân viên không đúng định dạng.',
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
      message: 'Phiên bản dữ liệu phải là số nguyên dương.',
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
      issues.push({
        path: `/${key}`,
        message: 'Trường dữ liệu không được phép.',
      });
    }
  }
  const membershipId = optionalUuid(value, 'membershipId', issues);
  if (!membershipId) {
    issues.push({
      path: '/membershipId',
      message: 'Mã thành viên không đúng định dạng.',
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
      message: 'Phiên bản dữ liệu phải là số nguyên dương.',
    });
  }
  if (issues.length > 0) throw invalidInput(issues);
  return {
    membershipId: membershipId!,
    expectedVersion: expectedVersion as number,
  };
}

export function parseDeleteEmployeeBody(body: unknown): DeleteEmployeeBody {
  const value = asRecord(body);
  const issues: InputIssue[] = [];
  for (const key of Object.keys(value)) {
    if (!['reason', 'expectedVersion'].includes(key)) {
      issues.push({
        path: `/${key}`,
        message: 'Trường dữ liệu không được phép.',
      });
    }
  }
  const reason = requiredString(value, 'reason', 500, issues);
  const expectedVersion = value.expectedVersion;
  if (
    typeof expectedVersion !== 'number' ||
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 1
  ) {
    issues.push({
      path: '/expectedVersion',
      message: 'Phiên bản dữ liệu phải là số nguyên dương.',
    });
  }
  if (issues.length > 0) throw invalidInput(issues);
  return {
    reason: reason!,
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
      issues.push({
        path: `/${key}`,
        message: 'Trường dữ liệu không được phép.',
      });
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
        'Tên đăng nhập phải bắt đầu bằng chữ thường, dài 3–64 ký tự và chỉ gồm chữ thường, số, dấu chấm, gạch dưới hoặc gạch ngang.',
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
      message: 'Vai trò ứng dụng không hợp lệ.',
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
      message: 'Phiên bản dữ liệu phải là số nguyên dương.',
    });
  }

  const email = optionalProvisionString(value, 'email', 320, issues);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    issues.push({
      path: '/email',
      message: 'Email không đúng định dạng.',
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
      message: 'Họ và tên không được quá 160 ký tự.',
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
        message: 'Giới hạn kết quả phải là số nguyên từ 1 đến 100.',
      },
    });
  }
  const status = query.status === undefined ? undefined : query.status;
  if (status !== undefined && !isEmployeeStatus(status)) {
    throw invalidInput([
      { path: '/status', message: 'Trạng thái không được hỗ trợ.' },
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
    'approverMembershipId',
    'employmentStatus',
    'effectiveFrom',
    'effectiveTo',
    ...(includeExpectedVersion ? ['expectedVersion'] : []),
  ]);
  const issues: InputIssue[] = [];
  for (const key of Object.keys(value)) {
    if (!allowed.has(key))
      issues.push({
        path: `/${key}`,
        message: 'Trường dữ liệu không được phép.',
      });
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
  const approverMembershipId = optionalUuid(
    value,
    'approverMembershipId',
    issues,
  );
  const employmentStatus = value.employmentStatus ?? 'active';
  if (!isEmployeeStatus(employmentStatus)) {
    issues.push({
      path: '/employmentStatus',
      message: 'Trạng thái làm việc không được hỗ trợ.',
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
      message: 'Ngày kết thúc hiệu lực không được trước ngày bắt đầu.',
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
    approverMembershipId,
    employmentStatus: employmentStatus as EmployeeStatus,
    effectiveFrom: effectiveFrom!,
    effectiveTo,
  };
}

function asRecord(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw invalidInput([
      { path: '/', message: 'Dữ liệu gửi lên phải là đối tượng JSON.' },
    ]);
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
    issues.push({ path: `/${key}`, message: `Vui lòng nhập ${key}.` });
    return undefined;
  }
  const normalized = raw.trim();
  if (normalized.length > max) {
    issues.push({
      path: `/${key}`,
      message: `${key} không được quá ${max} ký tự.`,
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
      message: `Vui lòng nhập ${key}.`,
    });
    return undefined;
  }
  const normalized = value[key].trim();
  if (normalized.length > max)
    issues.push({
      path: `/${key}`,
      message: `${key} không được quá ${max} ký tự.`,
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
    issues.push({ path: `/${key}`, message: `${key} không đúng định dạng.` });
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
      message: `${key} không đúng định dạng ngày giờ ISO.`,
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
      message: 'Thông tin nhân viên không hợp lệ. Vui lòng kiểm tra lại.',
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
        message: 'Idempotency-Key phải dài từ 1 đến 255 ký tự.',
      },
    });
  }
  return normalized;
}
