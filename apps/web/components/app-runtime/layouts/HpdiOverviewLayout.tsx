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

import React from "react";
import type { NormalizedComponent, DataSource } from "@/lib/app-runtime/types";
import { RenderDynamicComponent } from "../ComponentRegistry";

export interface HpdiOverviewLayoutProps {
  components: NormalizedComponent[];
  dataSource: DataSource;
  onActionCompleted?: () => void;
  appId?: string;
  pageId?: string;
  readOnlyPreview?: boolean;
  currentMembershipId?: string;
  userRoles?: string[];
  viewport?: "1280" | "375";
  aiEnabled?: boolean;
  resourcePagePaths?: Record<string, string>;
  /**
   * Thẻ do phân hệ khác góp vào Tổng quan (vd. Nhân sự), đặt ĐẦU vùng H/P/D/I
   * tương ứng để trang đọc liền mạch thay vì một khối tách rời bên dưới.
   */
  zoneAddons?: Partial<Record<HpdiZone, React.ReactNode>>;
}

export type HpdiZone = "H" | "P" | "D" | "I";

function classifyZone(comp: NormalizedComponent): "H" | "P" | "D" | "I" {
  if (comp.zone === "H" || comp.zone === "P" || comp.zone === "D" || comp.zone === "I") {
    return comp.zone;
  }
  switch (comp.type) {
    case "my_tasks":
      return "H";
    case "process_guard":
    case "action":
      return "P";
    case "context_assistant":
      return "I";
    default:
      return "D";
  }
}

export default function HpdiOverviewLayout({
  components,
  dataSource,
  onActionCompleted,
  appId,
  pageId,
  readOnlyPreview,
  currentMembershipId,
  userRoles,
  viewport = "1280",
  aiEnabled = true,
  resourcePagePaths,
  zoneAddons,
}: HpdiOverviewLayoutProps) {
  const hasAddons = Boolean(
    zoneAddons && Object.values(zoneAddons).some(Boolean),
  );
  if (components.length === 0 && !hasAddons) {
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

  const zones: Record<"H" | "P" | "D" | "I", NormalizedComponent[]> = {
    H: [],
    P: [],
    D: [],
    I: [],
  };
  for (const comp of components) {
    zones[classifyZone(comp)].push(comp);
  }

  const isMobile = viewport === "375";

  return (
    <div
      data-testid="hpdi-overview-layout"
      data-viewport={viewport}
      style={{
        display: "grid",
        gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fit, minmax(min(100%, 360px), 1fr))",
        gap: 16,
        alignItems: "stretch",
      }}
    >
      {(["H", "P", "D", "I"] as const).map((zoneKey) => {
        const list = zones[zoneKey];
        const addon = zoneAddons?.[zoneKey];
        if (list.length === 0 && !addon) return null;
        return (
          <div
            key={zoneKey}
            data-testid={`hpdi-zone-${zoneKey}`}
            style={{ display: "flex", flexDirection: "column", gap: 12 }}
          >
            {addon}
            {list.map((comp) => (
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
                 aiEnabled={aiEnabled}
                 resourcePagePaths={resourcePagePaths}
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}
