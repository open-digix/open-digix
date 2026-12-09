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

import { Suspense } from "react";
import { getRuntimeDetailed, listRuntimeApps } from "@/lib/app-config/client";
import { resolveRuntimeTargetAppId } from "@/lib/app-runtime/target-app-id";
import AppTitle from "./AppTitle";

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

async function LoadAppTitle({ params }: { params: Promise<{ appId: string }> }) {
  const { appId } = await params;
  return <AppTitle name={await resolveAppName(appId)} />;
}

export default function AppLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ appId: string }>;
}) {
  return (
    <>
      <Suspense fallback={null}>
        <LoadAppTitle params={params} />
      </Suspense>
      {children}
    </>
  );
}
