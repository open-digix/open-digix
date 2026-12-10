/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

let activeTenantAbortController: AbortController | null = null;

/**
 * Gets or creates the current active AbortSignal for tenant-scoped client requests.
 */
export function getTenantAbortSignal(): AbortSignal {
  if (
    !activeTenantAbortController ||
    activeTenantAbortController.signal.aborted
  ) {
    activeTenantAbortController = new AbortController();
  }
  return activeTenantAbortController.signal;
}

/**
 * Aborts any ongoing client requests scoped to the previous tenant.
 */
export function abortTenantRequests(): void {
  if (
    activeTenantAbortController &&
    !activeTenantAbortController.signal.aborted
  ) {
    activeTenantAbortController.abort("Tenant switched");
  }
  activeTenantAbortController = new AbortController();
}

/**
 * Clears client-side filters, toasts, and cached data of the previous tenant.
 */
export function clearClientTenantData(): void {
  // Abort running network requests
  abortTenantRequests();

  if (typeof window === "undefined") return;

  // Clear sessionStorage filters / table states / tenant-specific caches
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const key = window.sessionStorage.key(i);
      if (
        key &&
        (key.startsWith("filter_") ||
          key.startsWith("table_") ||
          key.startsWith("tenant_") ||
          key.startsWith("ws_") ||
          key.startsWith("search_") ||
          key.includes("filter") ||
          key.includes("cache"))
      ) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // ignore
  }

  // Clear tenant-specific localStorage caches (excluding auth flags)
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (
        key &&
        (key.startsWith("filter_") ||
          key.startsWith("table_") ||
          key.startsWith("tenant_cache_") ||
          key.startsWith("draft_filter_"))
      ) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore
  }

  // Notify client components (toasts, filters, caches) to clean up state without mutating React DOM
  try {
    window.dispatchEvent(
      new CustomEvent("digix:context-switched", {
        detail: { kind: "tenant" },
      }),
    );
  } catch {
    // ignore
  }
}
