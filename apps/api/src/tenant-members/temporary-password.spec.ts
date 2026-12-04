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
