/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
