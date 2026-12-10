/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/**
 * Returns a 2-character uppercase abbreviation for an application name.
 * - If name has 2 or more words: takes the first character of the first 2 words (e.g. "Đề nghị mua sắm" -> "ĐN", "Khách hàng" -> "KH").
 * - If name has only 1 word: takes the first 2 characters of that word (e.g. "DigiX" -> "DI").
 * - If name is empty: defaults to "DX".
 */
export function getAppInitials(name: string): string {
  if (!name) return "DX";
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  if (words.length === 1 && words[0]) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return "DX";
}
