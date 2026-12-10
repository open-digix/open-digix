/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { generateTemporaryPassword } from './temporary-password';

describe('generateTemporaryPassword', () => {
  it('always mixes upper, lower, digit and symbol characters', () => {
    for (let i = 0; i < 200; i += 1) {
      const value = generateTemporaryPassword();
      expect(value).toHaveLength(14);
      expect(value).toMatch(/[A-Z]/);
      expect(value).toMatch(/[a-z]/);
      expect(value).toMatch(/[2-9]/);
      expect(value).toMatch(/[-_.!@#]/);
      expect(value).not.toMatch(/[0O1lI]/);
    }
  });

  it('does not repeat values', () => {
    const values = new Set(
      Array.from({ length: 500 }, () => generateTemporaryPassword()),
    );
    expect(values.size).toBe(500);
  });

  it('refuses lengths below the realm minimum', () => {
    expect(() => generateTemporaryPassword(6)).toThrow();
  });
});
