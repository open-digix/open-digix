/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

"use client";

import React from "react";
import type { NormalizedComponent, DataSource } from "@/lib/app-runtime/types";
import { RenderDynamicComponent } from "../ComponentRegistry";

export interface TwoColumnsLayoutProps {
  components: NormalizedComponent[];
  dataSource: DataSource;
  onActionCompleted?: () => void;
  appId?: string;
  pageId?: string;
  readOnlyPreview?: boolean;
  currentMembershipId?: string;
  userRoles?: string[];
}

export default function TwoColumnsLayout({
  components,
  dataSource,
  onActionCompleted,
  appId,
  pageId,
  readOnlyPreview,
  currentMembershipId,
  userRoles,
}: TwoColumnsLayoutProps) {
  const mainComponents = components.filter((c) => c.zone === "main");
  const sideComponents = components.filter((c) => c.zone === "side");

  if (mainComponents.length === 0 && sideComponents.length === 0) {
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
    // Dùng container query trên class two-columns-container
    // để layout thay đổi chính xác theo độ rộng khung (cả chế độ xem thử lẫn runtime)
    <div
      className="two-columns-container"
      style={{ containerType: "inline-size" }}
      data-testid="two-columns-layout"
    >
      <div className="two-columns-grid">
        {/* Vùng main: chiếm 12 cột trên màn nhỏ/mobile (<768px), 8 cột trên màn lớn (>=768px) */}
        <div
          className="two-columns-main"
          data-testid="zone-main"
        >
          {mainComponents.length > 0 ? (
            mainComponents.map((comp) => (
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
            ))
          ) : (
            <div style={{ padding: 24, textAlign: "center", fontSize: 12, color: "var(--ws-muted)", border: "1px dashed var(--ws-line)", borderRadius: 8 }}>
              Không có thành phần nào trong vùng chính.
            </div>
          )}
        </div>

        {/* Vùng side: tự động xếp xuống dưới main trên màn nhỏ/mobile (<768px), chiếm 4 cột trên màn lớn */}
        <div
          className="two-columns-side"
          data-testid="zone-side"
        >
          {sideComponents.length > 0 ? (
            sideComponents.map((comp) => (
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
            ))
          ) : (
            <div style={{ padding: 24, textAlign: "center", fontSize: 12, color: "var(--ws-muted)", border: "1px dashed var(--ws-line)", borderRadius: 8 }}>
              Không có thành phần nào trong vùng phụ.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
