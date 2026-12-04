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

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const USERNAME_PATTERN = /^[a-z][a-z0-9._-]{2,63}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DISPLAY_NAME_MAX_LENGTH = 160;

export const TENANT_MEMBER_ROLES = ['member', 'tenant_admin'] as const;
export type TenantMemberRole = (typeof TENANT_MEMBER_ROLES)[number];

export const TENANT_MEMBER_TARGET_STATUSES = [
  'active',
  'suspended',
  'removed',
] as const;
export type TenantMemberTargetStatus =
  (typeof TENANT_MEMBER_TARGET_STATUSES)[number];

export interface CreateTenantMemberBody {
  /** Họ (lưu vào lastName của Keycloak). */
  readonly lastName: string;
  /** Tên (lưu vào firstName của Keycloak). */
  readonly firstName: string;
  readonly email: string;
  readonly username: string;
  readonly role: TenantMemberRole;
}

export interface UpdateTenantMemberBody {
  readonly status: TenantMemberTargetStatus;
}

interface InputIssue {
  readonly path: string;
  readonly message: string;
}

const CREATE_KEYS = new Set([
  'lastName',
  'firstName',
  'email',
  'username',
  'role',
]);
const UPDATE_KEYS = new Set(['status']);

export function parseCreateTenantMemberBody(
  body: unknown,
): CreateTenantMemberBody {
  if (!isRecord(body)) {
    throw invalidInput([
      { path: '/', message: 'Request body must be a JSON object.' },
    ]);
  }
  const issues: InputIssue[] = [];
  collectUnknown(body, CREATE_KEYS, issues);

  const lastName = requiredString(body, 'lastName', 80, issues);
  const firstName = requiredString(body, 'firstName', 80, issues);
  const email = requiredString(body, 'email', 320, issues)?.toLowerCase();
  const username = requiredString(body, 'username', 64, issues)?.toLowerCase();
  const roleValue = body.role === undefined ? 'member' : body.role;

  if (email && !EMAIL_PATTERN.test(email)) {
    issues.push({
      path: '/email',
      message: 'email must be a valid email address.',
    });
  }
  if (username && !USERNAME_PATTERN.test(username)) {
    issues.push({
      path: '/username',
      message:
        'username must start with a lowercase letter and contain 3-64 lowercase letters, digits, dots, underscores or hyphens.',
    });
  }
  if (
    lastName !== undefined &&
    firstName !== undefined &&
    `${lastName} ${firstName}`.length > DISPLAY_NAME_MAX_LENGTH
  ) {
    issues.push({
      path: '/',
      message:
        'lastName and firstName combined must contain at most 160 characters.',
    });
  }
  if (
    typeof roleValue !== 'string' ||
    !(TENANT_MEMBER_ROLES as readonly string[]).includes(roleValue)
  ) {
    issues.push({
      path: '/role',
      message: 'role must be member or tenant_admin.',
    });
  }

  if (issues.length > 0) throw invalidInput(issues);

  return {
    lastName: lastName!,
    firstName: firstName!,
    email: email!,
    username: username!,
    role: roleValue as TenantMemberRole,
  };
}

export function parseUpdateTenantMemberBody(
  body: unknown,
): UpdateTenantMemberBody {
  if (!isRecord(body)) {
    throw invalidInput([
      { path: '/', message: 'Request body must be a JSON object.' },
    ]);
  }
  const issues: InputIssue[] = [];
  collectUnknown(body, UPDATE_KEYS, issues);
  const status = body.status;
  if (
    typeof status !== 'string' ||
    !(TENANT_MEMBER_TARGET_STATUSES as readonly string[]).includes(status)
  ) {
    issues.push({
      path: '/status',
      message: 'status must be active, suspended or removed.',
    });
  }
  if (issues.length > 0) throw invalidInput(issues);
  return { status: status as TenantMemberTargetStatus };
}

export function parseTenantMembershipId(value: string): string {
  const normalized = (value ?? '').trim().toLowerCase();
  if (!UUID_PATTERN.test(normalized)) {
    throw new BadRequestException({
      error: {
        code: 'INVALID_MEMBERSHIP_ID',
        message: 'membershipId must be a valid UUID.',
      },
    });
  }
  return normalized;
}

function requiredString(
  record: Record<string, unknown>,
  key: string,
  maxLength: number,
  issues: InputIssue[],
): string | undefined {
  const value = record[key];
  if (typeof value !== 'string' || value.trim().length === 0) {
    issues.push({ path: `/${key}`, message: `${key} is required.` });
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    issues.push({
      path: `/${key}`,
      message: `${key} must contain at most ${maxLength} characters.`,
    });
    return undefined;
  }
  if (hasControlCharacter(trimmed)) {
    issues.push({
      path: `/${key}`,
      message: `${key} contains control characters.`,
    });
    return undefined;
  }
  return trimmed;
}

function collectUnknown(
  record: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  issues: InputIssue[],
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      issues.push({ path: `/${key}`, message: `${key} is not allowed.` });
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalidInput(issues: InputIssue[]): BadRequestException {
  return new BadRequestException({
    error: {
      code: 'INVALID_TENANT_MEMBER_INPUT',
      message: 'Tenant member input is invalid.',
      details: issues,
    },
  });
}

function hasControlCharacter(value: string): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}
