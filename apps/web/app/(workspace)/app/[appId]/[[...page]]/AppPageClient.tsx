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

import { useMemo, useEffect, type ReactNode } from "react";
import type { HpdiZone } from "@/components/app-runtime/layouts/HpdiOverviewLayout";
import type { PublishedAppV25 } from "@/lib/app-runtime/types";
import type { ListIncomingSharesResult } from "@/lib/app-sharing/types";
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
  initialIncomingShares?: ListIncomingSharesResult;
  /** Thẻ góp vào các vùng H/P/D/I của trang Tổng quan (vd. Nhân sự của app trộn). */
  overviewZoneAddons?: Partial<Record<HpdiZone, ReactNode>>;
  /** Cờ Chấm công đọc trên server, truyền xuống để server và client render giống nhau. */
  attendanceEnabled?: boolean;
}

export default function AppPageClient({
  app,
  targetAppId,
  currentMembershipId,
  userRoles,
  activePageId,
  recordId,
  roleId,
  initialIncomingShares,
  overviewZoneAddons,
  attendanceEnabled,
}: AppPageClientProps) {
  useEffect(() => {
    if (app.name) {
      document.title = `${app.name} · DigiX`;
    }
  }, [app.name]);

  const dataSource = useMemo(
    () => new ApiDataSource(targetAppId || app.appId),
    [targetAppId, app.appId],
  );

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
        skipClientRoleFilter
        hidePageTabs
        overviewZoneAddons={overviewZoneAddons}
        attendanceEnabled={attendanceEnabled}
      />
    </div>
  );
}
