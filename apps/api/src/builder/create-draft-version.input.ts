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

const ALLOWED_KEYS = new Set(['baseVersion']);

export interface CreateDraftVersionBody {
  readonly baseVersion: number;
}

export function parseCreateDraftVersionBody(
  body: unknown,
): CreateDraftVersionBody {
  if (!isRecord(body)) {
    throw invalidInput('Request body must be a JSON object.');
  }

  const unknownKey = Object.keys(body).find((key) => !ALLOWED_KEYS.has(key));
  if (unknownKey) {
    throw invalidInput(`Property '${unknownKey}' is not allowed.`);
  }

  const baseVersion = body.baseVersion;
  if (
    typeof baseVersion !== 'number' ||
    !Number.isInteger(baseVersion) ||
    baseVersion < 1
  ) {
    throw invalidInput('baseVersion must be a positive integer.');
  }

  return { baseVersion };
}

function invalidInput(message: string): BadRequestException {
  return new BadRequestException({
    error: {
      code: 'INVALID_BASE_VERSION',
      message,
    },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
