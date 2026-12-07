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

const IDENTIFIER_PATTERN = /^[a-z][a-z0-9_-]{1,63}$/;
const SCHEMA_VERSION = '2.5' as const;
const STARTING_POINTS = new Set(['erp', 'crm', 'hr', 'blank']);
type StartingPoint = 'erp' | 'crm' | 'hr' | 'blank';
const ALLOWED_KEYS = new Set([
  'appKey',
  'name',
  'goal',
  'departmentRefs',
  'templateKey',
  'schemaVersion',
  'startingPoint',
  'presetVersion',
]);

export interface CreateBuilderApplicationBody {
  readonly appKey: string;
  readonly name: string;
  readonly goal?: string;
  readonly departmentRefs: readonly string[];
  readonly templateKey?: string;
  readonly schemaVersion?: typeof SCHEMA_VERSION;
  readonly startingPoint?: StartingPoint;
  readonly presetVersion?: number;
}

interface InputIssue {
  readonly path: string;
  readonly message: string;
}

export function parseCreateBuilderApplicationBody(
  body: unknown,
): CreateBuilderApplicationBody {
  if (!isRecord(body)) {
    throw invalidInput([
      { path: '/', message: 'Request body must be a JSON object.' },
    ]);
  }

  const issues: InputIssue[] = [];
  Object.keys(body).forEach((key) => {
    if (!ALLOWED_KEYS.has(key)) {
      issues.push({ path: `/${key}`, message: 'Property is not allowed.' });
    }
  });

  const appKey = requiredString(body, 'appKey', 64, issues);
  const name = requiredString(body, 'name', 120, issues);
  const schemaVersion = parseSchemaVersion(body.schemaVersion, issues);
  const goal =
    schemaVersion === SCHEMA_VERSION || body.goal !== undefined
      ? optionalString(body, 'goal', 2000, issues)
      : requiredString(body, 'goal', 2000, issues);
  const templateKey = optionalString(body, 'templateKey', 64, issues);
  const departmentRefs = parseDepartmentRefs(body.departmentRefs, issues);
  const startingPoint = parseStartingPoint(body.startingPoint, issues);
  const presetVersion = parsePresetVersion(body.presetVersion, issues);

  if (appKey && !IDENTIFIER_PATTERN.test(appKey)) {
    issues.push({
      path: '/appKey',
      message:
        'appKey must start with a lowercase letter and contain only lowercase letters, digits, underscores or hyphens.',
    });
  }
  if (templateKey && !IDENTIFIER_PATTERN.test(templateKey)) {
    issues.push({
      path: '/templateKey',
      message:
        'templateKey must start with a lowercase letter and contain only lowercase letters, digits, underscores or hyphens.',
    });
  }

  if (schemaVersion !== SCHEMA_VERSION && startingPoint !== undefined) {
    issues.push({
      path: '/startingPoint',
      message: 'startingPoint is only supported for schemaVersion 2.5.',
    });
  }
  if (schemaVersion !== SCHEMA_VERSION && presetVersion !== undefined) {
    issues.push({
      path: '/presetVersion',
      message: 'presetVersion is only supported for schemaVersion 2.5.',
    });
  }
  if (schemaVersion === SCHEMA_VERSION && templateKey !== undefined) {
    issues.push({
      path: '/templateKey',
      message: 'templateKey is only supported for schemaVersion 1.0.',
    });
  }

  if (issues.length > 0) throw invalidInput(issues);

  return {
    appKey: appKey!,
    name: name!,
    ...(goal !== undefined ? { goal } : {}),
    departmentRefs,
    ...(templateKey ? { templateKey } : {}),
    ...(schemaVersion ? { schemaVersion } : {}),
    ...(startingPoint ? { startingPoint } : {}),
    ...(presetVersion !== undefined ? { presetVersion } : {}),
  };
}

function parseSchemaVersion(
  value: unknown,
  issues: InputIssue[],
): typeof SCHEMA_VERSION | undefined {
  if (value === undefined) return undefined;
  if (value !== SCHEMA_VERSION) {
    issues.push({
      path: '/schemaVersion',
      message: 'schemaVersion must be 2.5 when provided.',
    });
    return undefined;
  }
  return SCHEMA_VERSION;
}

function parseStartingPoint(
  value: unknown,
  issues: InputIssue[],
): StartingPoint | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !STARTING_POINTS.has(value)) {
    issues.push({
      path: '/startingPoint',
      message: 'startingPoint must be one of erp, crm, hr or blank.',
    });
    return undefined;
  }
  return value as StartingPoint;
}

function parsePresetVersion(
  value: unknown,
  issues: InputIssue[],
): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    issues.push({
      path: '/presetVersion',
      message: 'presetVersion must be a positive integer.',
    });
    return undefined;
  }
  return value;
}

function requiredString(
  body: Record<string, unknown>,
  key: string,
  maxLength: number,
  issues: InputIssue[],
): string | undefined {
  const value = body[key];
  if (typeof value !== 'string' || value.trim().length === 0) {
    issues.push({
      path: `/${key}`,
      message: `${key} must be a non-empty string.`,
    });
    return undefined;
  }

  const normalized = value.trim();
  if (normalized.length > maxLength) {
    issues.push({
      path: `/${key}`,
      message: `${key} must contain at most ${maxLength} characters.`,
    });
  }
  return normalized;
}

function optionalString(
  body: Record<string, unknown>,
  key: string,
  maxLength: number,
  issues: InputIssue[],
): string | undefined {
  if (body[key] === undefined) return undefined;
  return requiredString(body, key, maxLength, issues);
}

function parseDepartmentRefs(value: unknown, issues: InputIssue[]): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    issues.push({
      path: '/departmentRefs',
      message: 'departmentRefs must be an array of strings.',
    });
    return [];
  }

  const result: string[] = [];
  const seen = new Set<string>();
  value.forEach((item, index) => {
    const normalized = typeof item === 'string' ? item.trim() : '';
    if (!normalized || normalized.length > 64) {
      issues.push({
        path: `/departmentRefs/${index}`,
        message:
          'Department reference must be a non-empty string of at most 64 characters.',
      });
      return;
    }
    if (seen.has(normalized)) {
      issues.push({
        path: `/departmentRefs/${index}`,
        message: `Department reference '${normalized}' is duplicated.`,
      });
      return;
    }
    seen.add(normalized);
    result.push(normalized);
  });
  return result;
}

function invalidInput(issues: readonly InputIssue[]): BadRequestException {
  return new BadRequestException({
    error: {
      code: 'INVALID_APP_INPUT',
      message: 'Application input is invalid.',
      issues,
    },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
