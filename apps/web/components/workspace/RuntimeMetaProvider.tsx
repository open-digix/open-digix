/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { getRuntimeMetaAction } from "@/lib/app-config/actions";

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
  const appId = pathname.match(/^\/app\/([^/]+)/)?.[1] ?? null;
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

  useEffect(() => {
    // Standalone previews/tests can still load metadata without the app shell.
    if (shared || !appId) return;
    let active = true;
    getRuntimeMetaAction(appId)
      .then((meta) => { if (active) setLocal({ appId, key: appId, meta }); })
      .catch(() => { if (active) setLocal({ appId, key: appId, meta: null }); });
    return () => { active = false; };
  }, [appId, shared]);

  const state = shared ?? local;
  return state?.appId === appId ? state.meta : null;
}
