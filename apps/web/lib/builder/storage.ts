/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { StoredBuilderApp } from "./types";

function getStorageKey(tenantId: string): string {
  return `ws_builder_apps_${tenantId}`;
}

export function getStoredBuilderApps(tenantId: string): StoredBuilderApp[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(getStorageKey(tenantId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StoredBuilderApp =>
        Boolean(
          item &&
            typeof item.appId === "string" &&
            typeof item.appKey === "string" &&
            typeof item.name === "string" &&
            typeof item.version === "number",
        ),
    );
  } catch {
    return [];
  }
}

export function saveStoredBuilderApp(
  tenantId: string,
  app: StoredBuilderApp,
): void {
  if (typeof window === "undefined") return;
  try {
    const current = getStoredBuilderApps(tenantId);
    const updated = [app, ...current.filter((a) => a.appId !== app.appId)];
    localStorage.setItem(getStorageKey(tenantId), JSON.stringify(updated));
  } catch {
    // Ignore localStorage write failures
  }
}

export function removeStoredBuilderApp(tenantId: string, appId: string): void {
  if (typeof window === "undefined") return;
  try {
    const current = getStoredBuilderApps(tenantId);
    const updated = current.filter((a) => a.appId !== appId);
    localStorage.setItem(getStorageKey(tenantId), JSON.stringify(updated));
  } catch {
    // Ignore failures
  }
}
