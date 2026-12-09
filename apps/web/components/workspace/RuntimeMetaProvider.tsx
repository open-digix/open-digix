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

"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { getRuntimeMetaAction } from "@/lib/app-config/actions";
import { appIdFromUrlSegment } from "@/lib/app-runtime/app-url";

type RuntimeMeta = Awaited<ReturnType<typeof getRuntimeMetaAction>>;
type RuntimeState = { appId: string; key: string; meta: RuntimeMeta | null };

const RuntimeMetaContext = createContext<RuntimeState | undefined>(undefined);

export function RuntimeMetaProvider({
  tenantId,
  userId,
  children,
}: {
  tenantId: string | null;
  userId: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const segment = pathname.match(/^\/app\/([^/]+)/)?.[1];
  const appId = segment ? appIdFromUrlSegment(segment) : null;
  const key = `${userId}:${tenantId ?? ""}:${appId ?? ""}`;
  const [state, setState] = useState<RuntimeState | null>(null);
  const request = useRef<{ key: string; promise: Promise<RuntimeMeta> } | null>(null);

  useEffect(() => {
    if (!appId) return;
    // React Strict Mode reruns effects in dev: retain the pending request across
    // that replay, but never reuse data across user, tenant, or app changes.
    if (request.current?.key !== key) {
      request.current = { key, promise: getRuntimeMetaAction(appId) };
    }
    let active = true;
    request.current.promise
      .then((meta) => { if (active) setState({ appId, key, meta }); })
      .catch(() => { if (active) setState({ appId, key, meta: null }); });
    return () => { active = false; };
  }, [appId, key]);

  return (
    <RuntimeMetaContext.Provider value={
      state?.key === key ? state : { appId: appId ?? "", key, meta: null }
    }>
      {children}
    </RuntimeMetaContext.Provider>
  );
}

export function useRuntimeMeta(appId: string | null): RuntimeMeta | null {
  const shared = useContext(RuntimeMetaContext);
  const [local, setLocal] = useState<RuntimeState | null>(null);
  const targetAppId = appId ? appIdFromUrlSegment(appId) : null;

  useEffect(() => {
    // Standalone previews/tests can still load metadata without the app shell.
    if (shared || !targetAppId) return;
    let active = true;
    getRuntimeMetaAction(targetAppId)
      .then((meta) => { if (active) setLocal({ appId: targetAppId, key: targetAppId, meta }); })
      .catch(() => { if (active) setLocal({ appId: targetAppId, key: targetAppId, meta: null }); });
    return () => { active = false; };
  }, [targetAppId, shared]);

  const state = shared ?? local;
  return state?.appId === targetAppId ? state.meta : null;
}
