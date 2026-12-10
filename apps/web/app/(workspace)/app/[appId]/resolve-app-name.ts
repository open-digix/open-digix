/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { getRuntimeDetailed, listRuntimeApps } from "@/lib/app-config/client";
import { resolveRuntimeTargetAppId } from "@/lib/app-runtime/target-app-id";

export async function resolveAppName(appId: string): Promise<string> {
  const targetAppId = resolveRuntimeTargetAppId({
    appId,
    runtimeAppId: appId,
    isApiMode: true,
    erpAppId: process.env.RUNTIME_ERP_APP_ID?.trim(),
    crmAppId: process.env.RUNTIME_CRM_APP_ID?.trim(),
  });

  try {
    const apps = await listRuntimeApps();
    const name = apps.find((app) => app.appId === targetAppId)?.name;
    if (name) return name;
  } catch {
    // The catalog may fail even when the current app's runtime is readable.
  }

  try {
    const runtime = await getRuntimeDetailed(appId);
    if (runtime.ok && runtime.app.name) return runtime.app.name;
  } catch {
    // Keep a neutral title when neither source can load the app.
  }

  return "Ứng dụng";
}
