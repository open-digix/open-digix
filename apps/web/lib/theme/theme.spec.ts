/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, it, expect, beforeEach } from "vitest";
import { parseTheme, setThemePreference, THEME_COOKIE_NAME } from "./index";

describe("Theme utilities", () => {
  beforeEach(() => {
    document.cookie = `${THEME_COOKIE_NAME}=; Path=/; Max-Age=0`;
    document.documentElement.removeAttribute("data-theme");
  });

  describe("parseTheme", () => {
    it("returns theme if valid", () => {
      expect(parseTheme("light")).toBe("light");
      expect(parseTheme("dark")).toBe("dark");
      expect(parseTheme("system")).toBe("system");
    });

    it("defaults to system for invalid or undefined values", () => {
      expect(parseTheme(undefined)).toBe("system");
      expect(parseTheme(null)).toBe("system");
      expect(parseTheme("")).toBe("system");
      expect(parseTheme("random")).toBe("system");
      expect(parseTheme("dark-mode")).toBe("system");
    });
  });

  describe("setThemePreference", () => {
    it("sets cookie and updates documentElement data-theme attribute", () => {
      setThemePreference("dark");
      expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
      expect(document.cookie).toContain(`${THEME_COOKIE_NAME}=dark`);

      setThemePreference("light");
      expect(document.documentElement.getAttribute("data-theme")).toBe("light");
      expect(document.cookie).toContain(`${THEME_COOKIE_NAME}=light`);

      setThemePreference("system");
      expect(document.documentElement.getAttribute("data-theme")).toBe("system");
      expect(document.cookie).toContain(`${THEME_COOKIE_NAME}=system`);
    });
  });
});
