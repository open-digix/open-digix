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

import { UnprocessableEntityException } from '@nestjs/common';
import type { PurchaseRequestListCursor } from './purchase-requests.types';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function encodePurchaseRequestCursor(
  cursor: PurchaseRequestListCursor,
): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

export function parsePurchaseRequestCursor(
  value: string | undefined,
): PurchaseRequestListCursor | undefined {
  if (value === undefined || value.trim() === '') return undefined;

  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(value, 'base64url').toString('utf8'),
    );
    if (!isCursor(parsed)) throw new Error('Invalid cursor');
    return parsed;
  } catch {
    throw new UnprocessableEntityException({
      error: {
        code: 'INVALID_CURSOR',
        message: 'cursor must be a valid purchase request pagination cursor.',
      },
    });
  }
}

function isCursor(value: unknown): value is PurchaseRequestListCursor {
  if (typeof value !== 'object' || value === null) return false;
  const cursor = value as Record<string, unknown>;
  return (
    typeof cursor.createdAt === 'string' &&
    Number.isFinite(Date.parse(cursor.createdAt)) &&
    typeof cursor.id === 'string' &&
    UUID_PATTERN.test(cursor.id)
  );
}
