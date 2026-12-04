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
import type {
  AppShareMutationInput,
  AppShareUpdateInput,
} from './app-share.types';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CODE_PATTERN = /^[a-z][a-z0-9_.-]{0,79}$/;
const ROLE_PATTERN = /^[a-z][a-z0-9_-]{1,63}$/;
const ACTION_PATTERN = /^[a-z][a-z0-9_.-]{1,119}$/;

function invalid(message: string): never {
  throw new BadRequestException({
    error: { code: 'INVALID_APP_SHARE_INPUT', message },
  });
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return invalid('Request body must be an object.');
  }
  return value as Record<string, unknown>;
}

function requiredString(
  value: unknown,
  field: string,
  pattern: RegExp,
): string {
  if (typeof value !== 'string' || !pattern.test(value.trim())) {
    return invalid(`Field '${field}' is invalid.`);
  }
  return value.trim().toLowerCase();
}

function uuid(value: unknown, field: string): string {
  return requiredString(value, field, UUID_PATTERN);
}

function stringArray(value: unknown, field: string, pattern: RegExp): string[] {
  if (!Array.isArray(value) || value.length === 0) {
    return invalid(`Field '${field}' must be a non-empty array.`);
  }

  const result = [
    ...new Set(
      value.map((item) => {
        if (typeof item !== 'string' || !pattern.test(item.trim())) {
          return invalid(`Field '${field}' contains an invalid value.`);
        }
        return item.trim().toLowerCase();
      }),
    ),
  ];

  if (result.length === 0) {
    return invalid(`Field '${field}' must be a non-empty array.`);
  }
  return result;
}

function actions(value: unknown): ('read' | 'write')[] {
  if (!Array.isArray(value) || value.length === 0) {
    return invalid("Field 'allowedActions' must be a non-empty array.");
  }
  const result = [...new Set(value)];
  if (result.some((item) => item !== 'read' && item !== 'write')) {
    return invalid("Field 'allowedActions' only supports read and write.");
  }
  return result as ('read' | 'write')[];
}

function recordScope(value: unknown): string[] {
  const scope = object(value);
  if (scope.type !== 'ids') {
    return invalid("Field 'recordScope.type' must be 'ids'.");
  }
  return stringArray(scope.ids, 'recordScope.ids', UUID_PATTERN);
}

function mutation(value: unknown): AppShareMutationInput {
  const body = object(value);
  const allowedActions = actions(body.allowedActions);
  const writeActions = body.writeActions
    ? stringArray(body.writeActions, 'writeActions', ACTION_PATTERN)
    : [];
  const resourceType = requiredString(
    body.resourceType,
    'resourceType',
    CODE_PATTERN,
  );
  if (resourceType !== 'materials') {
    return invalid("Field 'resourceType' only supports 'materials'.");
  }
  if (writeActions.some((action) => action !== 'update_note')) {
    return invalid("Field 'writeActions' only supports 'update_note'.");
  }
  if (
    writeActions.length > 1 ||
    (writeActions.length > 0 && !allowedActions.includes('write')) ||
    (allowedActions.includes('write') && writeActions.length === 0)
  ) {
    return invalid(
      "Field 'writeActions' requires write permission and supports at most one action.",
    );
  }

  return {
    sourceApplicationId: uuid(body.sourceAppId, 'sourceAppId'),
    targetApplicationId: uuid(body.targetAppId, 'targetAppId'),
    resourceType,
    allowedActions,
    writeActions,
    recordIds: recordScope(body.recordScope),
    targetRoles: stringArray(body.targetRoles, 'targetRoles', ROLE_PATTERN),
  };
}

export function appShareMutationInput(value: unknown): AppShareMutationInput {
  return mutation(value);
}

export function appShareUpdateInput(value: unknown): AppShareUpdateInput {
  const body = object(value);
  const parsed = mutation({
    ...body,
    sourceAppId: body.sourceAppId ?? '00000000-0000-1000-8000-000000000000',
    targetAppId: body.targetAppId ?? '00000000-0000-1000-8000-000000000001',
  });
  if (
    typeof body.expectedRevision !== 'number' ||
    !Number.isInteger(body.expectedRevision) ||
    body.expectedRevision < 1
  ) {
    return invalid("Field 'expectedRevision' must be a positive integer.");
  }
  return {
    resourceType: parsed.resourceType,
    allowedActions: parsed.allowedActions,
    writeActions: parsed.writeActions,
    recordIds: parsed.recordIds,
    targetRoles: parsed.targetRoles,
    expectedRevision: body.expectedRevision,
  };
}

export function appShareAppId(value: unknown): string {
  return uuid(value, 'appId');
}

export function appShareExpectedRevision(value: unknown): number {
  const body = object(value);
  if (
    typeof body.expectedRevision !== 'number' ||
    !Number.isInteger(body.expectedRevision) ||
    body.expectedRevision < 1
  ) {
    return invalid("Field 'expectedRevision' must be a positive integer.");
  }
  return body.expectedRevision;
}
