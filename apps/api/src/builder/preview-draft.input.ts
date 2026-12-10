/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
