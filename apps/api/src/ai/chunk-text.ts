/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
