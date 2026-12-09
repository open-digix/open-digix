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

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { listRuntimeAppsAction } from "../../lib/app-config/actions";
import type { RuntimeAppSummary } from "../../lib/app-config/types";
import {
  isCrmSeedSlug,
  isErpSeedSlug,
} from "../../lib/app-runtime/target-app-id";
import { clearAppScopedState } from "../../lib/app-runtime/app-switch";
import { appIdFromUrlSegment, appUrlSegment } from "../../lib/app-runtime/app-url";
import { confirmDiscardChanges } from "../../lib/tenant/useUnsavedChangesGuard";

interface AppSelectProps {
  currentTenantId?: string | null;
}

function matchesAppSlug(app: RuntimeAppSummary, slug: string | null): boolean {
  if (!slug) return false;
  if (app.appId === appIdFromUrlSegment(slug) || app.appKey === slug) return true;
  if (
    isErpSeedSlug(slug) &&
    (app.appId === "11111111-1111-4111-8111-111111111111" ||
      app.startingPoint === "erp" ||
      Boolean(app.appKey?.startsWith("erp")))
  ) {
    return true;
  }
  if (
    isCrmSeedSlug(slug) &&
    (app.appId === "22222222-2222-4222-8222-222222222222" ||
      app.startingPoint === "crm" ||
      Boolean(app.appKey?.startsWith("crm")))
  ) {
    return true;
  }
  return false;
}

export default function AppSelect({ currentTenantId }: AppSelectProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [apps, setApps] = useState<RuntimeAppSummary[]>([]);
  const [loadedTenantId, setLoadedTenantId] = useState<string | null | undefined>();
  const [loading, setLoading] = useState(true);
  const request = useRef<{
    tenantId: string | null | undefined;
    promise: Promise<RuntimeAppSummary[]>;
  } | null>(null);

  useEffect(() => {
    let isMounted = true;
    // GET /v1/runtime/apps: chỉ app đã xuất bản mà người dùng chạy được (kể cả người dùng nghiệp vụ)
    if (!request.current || request.current.tenantId !== currentTenantId) {
      request.current = {
        tenantId: currentTenantId,
        promise: listRuntimeAppsAction(),
      };
    }
    request.current.promise
      .then((data) => {
        if (!isMounted) return;
        setApps(data);
        setLoadedTenantId(currentTenantId);
      })
      .catch(() => {
        // Ẩn bộ chọn một cách an toàn khi không tải được danh sách
        if (isMounted) {
          setApps([]);
          setLoadedTenantId(currentTenantId);
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [currentTenantId]);

  // Nhận diện app hiện tại qua URL: /app/[appId]...
  const match = pathname.match(/^\/app\/([^/]+)/);
  const currentAppId = match ? appIdFromUrlSegment(match[1]) : null;

  if ((loading && apps.length === 0) || loadedTenantId !== currentTenantId) {
    return null;
  }

  if (apps.length === 0) {
    return null;
  }

  const currentApp = apps.find((a) => matchesAppSlug(a, currentAppId));
  const currentPublishedVersion = currentApp?.version;

  return (
    <label
      className="app-select"
      title={`Ứng dụng: ${currentApp && currentPublishedVersion ? `${currentApp.name} · v${currentPublishedVersion}` : "Chọn ứng dụng"}`}
      data-testid="app-select"
    >
      <span className="tenant-label">Ứng dụng</span>
      <select
        id="app-select-dropdown"
        className="app-select-dropdown"
        aria-label="Chọn ứng dụng"
        value={currentApp?.appId ?? ""}
        onChange={(e) => {
          const nextId = e.target.value;
          if (!nextId || nextId === currentApp?.appId || nextId === currentAppId) {
            return;
          }

          const canProceed = confirmDiscardChanges(
            "Bạn có thay đổi chưa lưu. Bạn có chắc chắn muốn chuyển ứng dụng?"
          );
          if (!canProceed) {
            e.target.value = currentApp?.appId ?? "";
            return;
          }

          clearAppScopedState(currentApp?.appId ?? currentAppId);
          const nextApp = apps.find((app) => app.appId === nextId);
          router.push(`/app/${appUrlSegment(nextId, nextApp?.appKey)}`);
        }}
      >
        {!currentApp && <option value="">Chọn ứng dụng...</option>}
        {apps.map((a) => (
          <option key={a.appId} value={a.appId}>
            {a.name} · v{a.version}
          </option>
        ))}
      </select>
    </label>
  );
}
