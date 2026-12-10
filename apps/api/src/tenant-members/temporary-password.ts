/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { randomInt } from 'node:crypto';

// Bỏ ký tự dễ nhầm (0/O, 1/l/I) để quản trị đọc cho người dùng không sai.
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '-_.!@#';
const ALL = UPPER + LOWER + DIGITS + SYMBOLS;

export const TEMPORARY_PASSWORD_LENGTH = 14;

/**
 * Sinh mật khẩu tạm ngẫu nhiên (CSPRNG), luôn có chữ hoa, chữ thường, số và ký hiệu.
 * Mật khẩu chỉ trả về một lần trong phản hồi; không ghi log hay audit.
 */
export function generateTemporaryPassword(
  length = TEMPORARY_PASSWORD_LENGTH,
): string {
  if (length < 8)
    throw new Error('Temporary password must be at least 8 characters');
  const chars = [pick(UPPER), pick(LOWER), pick(DIGITS), pick(SYMBOLS)];
  while (chars.length < length) chars.push(pick(ALL));
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const swap = chars[i];
    chars[i] = chars[j];
    chars[j] = swap;
  }
  return chars.join('');
}

function pick(alphabet: string): string {
  return alphabet.charAt(randomInt(alphabet.length));
}
