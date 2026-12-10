/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { DigiXTheme } from "./types";
import { THEME_COOKIE_NAME, THEME_DEFAULT } from "./types";

/**
 * Parses and validates theme value from cookie.
 * Defaults to "system" if invalid or missing.
 */
export function parseTheme(value: string | null | undefined): DigiXTheme {
  if (value === "light" || value === "dark" || value === "system") {
    return value;
  }
  return THEME_DEFAULT;
}

/**
 * Updates the digix_theme cookie (1 year, Path=/, SameSite=Lax, Secure on HTTPS)
 * and syncs data-theme attribute on <html> document element immediately.
 */
export function setThemePreference(theme: DigiXTheme) {
  if (typeof document === "undefined") return;
  const isHttps = typeof window !== "undefined" && window.location.protocol === "https:";
  const secureFlag = isHttps ? "; Secure" : "";
  const maxAge = 60 * 60 * 24 * 365; // 1 year
  document.cookie = `${THEME_COOKIE_NAME}=${theme}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secureFlag}`;
  document.documentElement.setAttribute("data-theme", theme);
}
