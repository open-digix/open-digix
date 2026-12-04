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

import { createHash } from 'node:crypto';

export const textHash = (text: string): string =>
  createHash('sha256').update(text, 'utf8').digest('hex');

export interface TextChunk {
  ordinal: number;
  text: string;
  hash: string;
}

/** Deterministic Unicode-codepoint windows. No model/tokenizer dependency.
 * Content hash is over the unmodified source; normalized chunks are separate.
 */
export function chunkText(
  text: string,
  size: number,
  overlap: number,
  maxChunks = 2048,
): TextChunk[] {
  if (
    !Number.isInteger(size) ||
    !Number.isInteger(overlap) ||
    size <= overlap ||
    overlap < 0
  )
    throw new Error('Invalid chunk configuration');
  const points = Array.from(text.normalize('NFC').replace(/\r\n?/g, '\n'));
  const chunks: TextChunk[] = [];
  for (let start = 0; start < points.length; start += size - overlap) {
    const part = points
      .slice(start, start + size)
      .join('')
      .trim();
    if (part) {
      if (chunks.length >= maxChunks)
        throw new RangeError('Source exceeds chunk limit');
      chunks.push({ ordinal: chunks.length, text: part, hash: textHash(part) });
    }
    if (start + size >= points.length) break;
  }
  return chunks;
}
