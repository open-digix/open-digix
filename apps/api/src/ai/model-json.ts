/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/**
 * Parse a model JSON response. Some approved models wrap JSON in a single
 * Markdown fence, so strip at most one before parsing. Callers must still
 * validate the parsed value strictly.
 */
export function parseModelJson(raw: string): unknown {
  const unfenced = raw
    .trim()
    .replace(/^```(?:json)?[ \t]*\r?\n?/i, '')
    .replace(/\r?\n?[ \t]*```$/, '');
  return JSON.parse(unfenced) as unknown;
}
