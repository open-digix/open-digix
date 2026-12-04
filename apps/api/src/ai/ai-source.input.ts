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
import { parseAppId } from '../identity/app-role.input';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type AiSourceSelectionInput =
  | { readonly kind: 'published_config'; readonly readerRoleIds: string[] }
  | {
      readonly kind: 'file';
      readonly fileId: string;
      readonly readerRoleIds: string[];
    };

export interface AiGrantInput {
  readonly targetApplicationId: string;
  readonly shareId: string;
}

export function parseAiSourceSelectionBody(
  body: unknown,
): AiSourceSelectionInput {
  const value = objectBody(body);
  const kind = value.kind;
  const readerRoleIds = parseUuidArray(value.readerRoleIds, 'readerRoleIds');
  if (kind === 'published_config') {
    if (
      Object.keys(value).some((key) => !['kind', 'readerRoleIds'].includes(key))
    ) {
      return invalid('Only kind and readerRoleIds are allowed.');
    }
    return { kind, readerRoleIds };
  }
  if (kind === 'file' && typeof value.fileId === 'string') {
    if (
      Object.keys(value).some(
        (key) => !['kind', 'fileId', 'readerRoleIds'].includes(key),
      )
    ) {
      return invalid('Only kind, fileId and readerRoleIds are allowed.');
    }
    return { kind, fileId: parseUuid(value.fileId, 'fileId'), readerRoleIds };
  }
  return invalid('kind must be published_config or file.');
}

export function parseAiGrantBody(body: unknown): AiGrantInput {
  const value = objectBody(body);
  if (
    Object.keys(value).some(
      (key) => !['targetApplicationId', 'shareId'].includes(key),
    ) ||
    typeof value.targetApplicationId !== 'string' ||
    typeof value.shareId !== 'string'
  ) {
    return invalid('Only targetApplicationId and shareId are allowed.');
  }
  return {
    targetApplicationId: parseAppId(value.targetApplicationId),
    shareId: parseUuid(value.shareId, 'shareId'),
  };
}

export function parseAiSourceId(value: string): string {
  return parseUuid(value, 'sourceId');
}

export function parseAiGrantId(value: string): string {
  return parseUuid(value, 'grantId');
}

export function parseAiMaterialId(value: string): string {
  return parseUuid(value, 'materialId');
}

export function parseAiMaterialLinkBody(body: unknown): string {
  const value = objectBody(body);
  if (Object.keys(value).length !== 1 || typeof value.materialId !== 'string') {
    return invalid('Only materialId is allowed.');
  }
  return parseAiMaterialId(value.materialId);
}

export function requireAiIdempotencyKey(value: string | undefined): string {
  if (!value || value.trim().length < 8 || value.trim().length > 200) {
    throw new BadRequestException({
      error: {
        code: 'IDEMPOTENCY_KEY_REQUIRED',
        message: 'Idempotency-Key is required for this operation.',
      },
    });
  }
  return value.trim();
}

function objectBody(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return invalid('Request body must be a JSON object.');
  }
  return body as Record<string, unknown>;
}

function parseUuidArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 64) {
    return invalid(`${field} must contain between 1 and 64 UUIDs.`);
  }
  return [...new Set(value.map((item) => parseUuid(item, field)))];
}

function parseUuid(value: unknown, field: string): string {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value.trim())) {
    return invalid(`${field} must contain a valid UUID.`);
  }
  return value.trim().toLowerCase();
}

function invalid(message: string): never {
  throw new BadRequestException({
    error: { code: 'INVALID_AI_SOURCE_INPUT', message },
  });
}
