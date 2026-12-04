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

export type PreviewViewport = 'desktop' | 'mobile';

export interface PreviewDraftInput {
  readonly roleId: string;
  readonly viewport: PreviewViewport;
}

const ROLE_ID_PATTERN = /^[a-z][a-z0-9_-]{1,63}$/;

export function parsePreviewDraftBody(body: unknown): PreviewDraftInput {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw invalidInput('Request body must be a JSON object.');
  }

  const record = body as Record<string, unknown>;
  const allowedKeys = new Set(['roleId', 'viewport']);
  for (const key of Object.keys(record)) {
    if (!allowedKeys.has(key)) {
      throw invalidInput(`Property '/${key}' is not allowed.`);
    }
  }

  if (typeof record.roleId !== 'string') {
    throw invalidInput('roleId is required.');
  }

  const roleId = record.roleId.trim().toLowerCase();
  if (!ROLE_ID_PATTERN.test(roleId)) {
    throw invalidInput('roleId must be a valid application role id.');
  }

  if (record.viewport !== 'desktop' && record.viewport !== 'mobile') {
    throw invalidInput("viewport must be either 'desktop' or 'mobile'.");
  }

  return { roleId, viewport: record.viewport };
}

function invalidInput(message: string): BadRequestException {
  return new BadRequestException({
    error: {
      code: 'INVALID_PREVIEW_INPUT',
      message,
    },
  });
}
