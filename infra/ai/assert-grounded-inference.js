/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// Runs inside the dedicated API container. Checks the *same* inference
// response that AiAskService is about to parse; never logs prompt or answer.
const { parseModelJson } = require('/app/dist/ai/model-json.js');

function assertGroundedInference(raw, evidenceJson) {
  const evidence = JSON.parse(evidenceJson);
  const result = parseModelJson(raw);
  if (
    !Array.isArray(evidence) ||
    evidence.length < 1 ||
    !evidence.some(
      (item) => typeof item.text === 'string' && item.text.includes('12 ngày'),
    ) ||
    !result ||
    !Array.isArray(result.segments) ||
    result.segments.length < 1 ||
    result.segments.length > 12 ||
    !result.segments.every(
      (part) =>
        typeof part?.text === 'string' &&
        part.text.trim().length > 0 &&
        part.text.length <= 2000 &&
        Array.isArray(part.citationIndexes) &&
        part.citationIndexes.length > 0 &&
        part.citationIndexes.every(
          (index) =>
            Number.isInteger(index) &&
            index >= 1 &&
            index <= evidence.length,
        ),
    ) ||
    !result.segments.some((part) => part.text.includes('12 ngày'))
  )
    throw new Error('The revoked inference did not generate a grounded answer');
}

module.exports = { assertGroundedInference };
