/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

"use client";

import React from "react";
import type { NormalizedComponent, DataSource } from "@/lib/app-runtime/types";
import { RenderDynamicComponent } from "../ComponentRegistry";

export interface SingleLayoutProps {
  components: NormalizedComponent[];
  dataSource: DataSource;
  onActionCompleted?: () => void;
  appId?: string;
  pageId?: string;
  readOnlyPreview?: boolean;
  currentMembershipId?: string;
  userRoles?: string[];
}

export default function SingleLayout({
  components,
  dataSource,
  onActionCompleted,
  appId,
  pageId,
  readOnlyPreview,
  currentMembershipId,
  userRoles,
}: SingleLayoutProps) {
  // Bố cục single: chỉ có vùng main
  const mainComponents = components.filter(
    (c) => c.zone === "main" || !c.zone
  );

  if (mainComponents.length === 0) {
    return (
      <div
        className="panel"
        style={{ padding: 48, textAlign: "center" }}
        data-testid="empty-page-state"
      >
        <p style={{ margin: 0, color: "var(--ws-muted)", fontWeight: 500 }}>
          Bạn chưa có quyền xem nội dung trang này
        </p>
      </div>
    );
  }

  return (
    <div className="single-layout-container" data-testid="single-layout">
      {mainComponents.map((comp) => (
        <RenderDynamicComponent
          key={comp.id}
          component={comp}
          dataSource={dataSource}
          onActionCompleted={onActionCompleted}
          appId={appId}
          pageId={pageId}
          readOnlyPreview={readOnlyPreview}
          currentMembershipId={currentMembershipId}
          userRoles={userRoles}
        />
      ))}
    </div>
  );
}
