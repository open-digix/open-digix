/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
