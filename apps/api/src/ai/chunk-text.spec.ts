/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { chunkText, textHash } from './chunk-text';

describe('deterministic chunking', () => {
  it('preserves Unicode codepoints and normalizes Vietnamese consistently', () => {
    const chunks = chunkText('Tiếng Việt 🧪\r\nChính sách', 10, 2);
    expect(chunks).toEqual(chunkText('Tiếng Việt 🧪\r\nChính sách', 10, 2));
    expect(chunks.every((c) => !c.text.includes('\ufffd'))).toBe(true);
    expect(chunks.map((c) => c.ordinal)).toEqual(chunks.map((_, i) => i));
    expect(chunks[0].hash).toBe(textHash(chunks[0].text));
  });

  it('handles empty sources and rejects invalid windows', () => {
    expect(chunkText(' \n', 10, 0)).toEqual([]);
    expect(() => chunkText('text', 0, 0)).toThrow();
    expect(() => chunkText('text', 10, 10)).toThrow();
    expect(() => chunkText('a'.repeat(10000), 100, 99, 10)).toThrow(
      'chunk limit',
    );
  });
});
