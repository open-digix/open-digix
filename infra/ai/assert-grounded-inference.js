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
