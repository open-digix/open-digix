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
import type { BuilderApplicationDefinitionV1 } from './builder.types';

export interface ValidateDraftInput {
  readonly definition?:
    BuilderApplicationDefinitionV1 | Record<string, unknown>;
}

export function parseValidateDraftBody(body: unknown): ValidateDraftInput {
  if (body === undefined || body === null) {
    return {};
  }

  if (typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException({
      error: {
        code: 'INVALID_INPUT',
        message: 'Request body must be a JSON object.',
      },
    });
  }

  const record = body as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key !== 'definition') {
      throw new BadRequestException({
        error: {
          code: 'INVALID_INPUT',
          message: `Property '/${key}' is not allowed.`,
        },
      });
    }
  }

  if (record.definition === undefined || record.definition === null) {
    return {};
  }

  if (
    typeof record.definition !== 'object' ||
    Array.isArray(record.definition)
  ) {
    throw new BadRequestException({
      error: {
        code: 'INVALID_DEFINITION',
        message: 'definition must be a JSON object.',
      },
    });
  }

  return {
    definition: record.definition as
      BuilderApplicationDefinitionV1 | Record<string, unknown>,
  };
}
