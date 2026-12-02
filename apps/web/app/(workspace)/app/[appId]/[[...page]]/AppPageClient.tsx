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

import { useMemo, useEffect } from "react";
import type { PublishedAppV25 } from "@/lib/app-runtime/types";
import type { ListIncomingSharesResult } from "@/lib/app-sharing/types";
import { getSessionMockDataSource } from "@/lib/app-runtime/data-source";
import { ApiDataSource } from "@/lib/app-runtime/api-data-source";
import AppRenderer from "@/components/app-runtime/AppRenderer";

interface AppPageClientProps {
  app: PublishedAppV25;
  targetAppId?: string;
  currentMembershipId?: string;
  userRoles?: string[];
  activePageId?: string;
  recordId?: string;
  roleId?: string;
  isApiMode?: boolean;
  initialIncomingShares?: ListIncomingSharesResult;
}

export default function AppPageClient({
  app,
  targetAppId,
  currentMembershipId,
  userRoles,
  activePageId,
  recordId,
  roleId,
  isApiMode,
  initialIncomingShares,
}: AppPageClientProps) {
  useEffect(() => {
    if (app?.name) {
      document.title = `${app.name} · DigiX`;
    }
  }, [app?.name]);

  const currentRole = useMemo(() => {
    if (!roleId) return undefined;
    return (app.roles || []).find((r) => r.id === roleId);
  }, [app.roles, roleId]);

  const dataSource = useMemo(() => {
    if (isApiMode) {
      return new ApiDataSource(targetAppId || app.appId);
    }
    return getSessionMockDataSource(app.tenantId, targetAppId || app.appId, {
      currentRole,
      currentMembershipId,
    });
  }, [isApiMode, targetAppId, app.appId, app.tenantId, currentRole, currentMembershipId]);

  return (
    <div className="app-runtime-container" data-testid="app-runtime-container">
      <AppRenderer
        app={app}
        dataSource={dataSource}
        currentMembershipId={currentMembershipId}
        userRoles={userRoles}
        activePageId={activePageId}
        recordId={recordId}
        roleId={roleId}
        initialIncomingShares={initialIncomingShares}
        skipClientRoleFilter={Boolean(isApiMode)}
      />
    </div>
  );
}
