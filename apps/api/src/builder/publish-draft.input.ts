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

export interface PublishDraftInput {
  readonly expectedChecksum: string;
  readonly lockVersion: number;
  readonly idempotencyKey?: string;
}

export function parsePublishDraftBody(body: unknown): PublishDraftInput {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw invalidInput('Request body must be a JSON object.');
  }

  const record = body as Record<string, unknown>;
  const allowedKeys = new Set([
    'expectedChecksum',
    'lockVersion',
    'idempotencyKey',
  ]);
  for (const key of Object.keys(record)) {
    if (!allowedKeys.has(key)) {
      throw invalidInput(`Property '/${key}' is not allowed.`);
    }
  }

  if (
    typeof record.expectedChecksum !== 'string' ||
    !/^[0-9a-f]{64}$/.test(record.expectedChecksum)
  ) {
    throw invalidInput(
      'expectedChecksum must be a 64-character lowercase hex string.',
    );
  }

  const rawLock = record.lockVersion;
  const lockVersion =
    typeof rawLock === 'number'
      ? rawLock
      : typeof rawLock === 'string'
        ? Number(rawLock.trim())
        : NaN;
  if (!Number.isInteger(lockVersion) || lockVersion <= 0) {
    throw invalidInput('lockVersion must be a positive integer.');
  }

  let idempotencyKey: string | undefined;
  if (record.idempotencyKey !== undefined) {
    if (typeof record.idempotencyKey !== 'string') {
      throw invalidInput('idempotencyKey must be a string.');
    }
    idempotencyKey = record.idempotencyKey.trim();
    if (!idempotencyKey || idempotencyKey.length > 255) {
      throw invalidInput('idempotencyKey must contain 1 to 255 characters.');
    }
  }

  return {
    expectedChecksum: record.expectedChecksum,
    lockVersion,
    ...(idempotencyKey ? { idempotencyKey } : {}),
  };
}

function invalidInput(message: string): BadRequestException {
  return new BadRequestException({
    error: {
      code: 'INVALID_PUBLISH_INPUT',
      message,
    },
  });
}
