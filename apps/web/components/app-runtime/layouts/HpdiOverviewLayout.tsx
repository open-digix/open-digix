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
import type { ComposedOverview } from "@/lib/app-runtime/overview/compose";
import type { OverviewCardSpec } from "@/lib/app-runtime/overview/registry";
import { RenderDynamicComponent } from "../ComponentRegistry";
import OverviewMetricGroupCard from "../components/OverviewMetricGroupCard";
import ContextAssistantCard from "../components/ContextAssistantCard";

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
  composedOverview?: ComposedOverview;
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
  composedOverview,
}: HpdiOverviewLayoutProps) {
  const hasAddons = Boolean(
    zoneAddons && Object.values(zoneAddons).some(Boolean),
  );
  if (
    composedOverview
      ? !composedOverview.hasAnyCard && !hasAddons
      : components.length === 0 && !hasAddons
  ) {
    return (
      <div
        className="panel"
        style={{ padding: 48, textAlign: "center" }}
        data-testid="empty-page-state"
      >
        <p style={{ margin: "0 0 6px", color: "var(--ws-text)", fontWeight: 600 }}>
          Chưa có nội dung phù hợp với quyền hiện tại
        </p>
        <p style={{ margin: 0, color: "var(--ws-muted)", fontSize: 13 }}>
          Liên hệ quản trị viên doanh nghiệp để được cấp vai trò và quyền xem trên trang Tổng quan.
        </p>
      </div>
    );
  }

  const renderComposedCard = (card: OverviewCardSpec): React.ReactNode => {
    if (card.kind === "hr_tasks") {
      // Thẻ góp từ server nằm trong mảng thẻ của vùng -> cần key riêng.
      if (zoneAddons?.H)
        return <React.Fragment key={card.id}>{zoneAddons.H}</React.Fragment>;
      if (readOnlyPreview) {
        return (
          <section key={card.id} className="panel" style={{ padding: 20 }} data-testid="hpdi-h-hr-tasks-preview">
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <span className="badge" style={{ fontSize: 11 }}>H · Con người</span>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>{card.title}</h3>
            </div>
            <p style={{ margin: 0, fontSize: 12, color: "var(--ws-muted)" }}>
              Hiển thị đơn chấm công, kỳ công chưa xác nhận và lần tính lương chờ duyệt khi vận hành.
            </p>
          </section>
        );
      }
      return null;
    }
    if (card.kind === "hr_process") {
      if (zoneAddons?.P)
        return <React.Fragment key={card.id}>{zoneAddons.P}</React.Fragment>;
      if (readOnlyPreview) {
        return (
          <section key={card.id} className="panel" style={{ padding: 20 }} data-testid="hpdi-p-hr-process-preview">
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <span className="badge" style={{ fontSize: 11 }}>P · Quy trình</span>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>{card.title}</h3>
            </div>
            <p style={{ margin: 0, fontSize: 12, color: "var(--ws-muted)" }}>
              Hiển thị các bước bộ quy tắc, kỳ công, kỳ lương, đầu vào, tính lương và phiếu lương khi vận hành.
            </p>
          </section>
        );
      }
      return null;
    }
    if (card.kind === "hr_modules") {
      if (zoneAddons?.D)
        return <React.Fragment key={card.id}>{zoneAddons.D}</React.Fragment>;
      if (readOnlyPreview) {
        return (
          <section key={card.id} className="panel" style={{ padding: 20 }} data-testid="hpdi-d-hr-modules-preview">
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <span className="badge" style={{ fontSize: 11 }}>D · Dữ liệu</span>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>{card.title}</h3>
            </div>
            <p style={{ margin: 0, fontSize: 12, color: "var(--ws-muted)" }}>
              Hiển thị lối vào nhanh và tình trạng Hồ sơ nhân viên, Chấm công, Tiền lương.
            </p>
          </section>
        );
      }
      return null;
    }
    if (card.kind === "metric_group" && card.metrics) {
      return (
        <OverviewMetricGroupCard
          key={card.id}
          id={card.id}
          title={card.title}
          metrics={card.metrics}
          dataSource={dataSource}
          appId={appId}
          readOnlyPreview={readOnlyPreview}
          resourcePagePaths={resourcePagePaths}
        />
      );
    }
    if (card.kind === "context_assistant") {
      return (
        <ContextAssistantCard
          key={card.id}
          appId={appId}
          featureId={card.featureId}
          resource={card.resource}
          aiEnabled={aiEnabled}
          readOnlyPreview={readOnlyPreview}
          isMock={dataSource.isMock}
          label={card.title}
          contexts={card.contexts}
        />
      );
    }
    const syntheticComponent: NormalizedComponent = {
      id: card.id,
      type: card.kind === "my_tasks" ? "my_tasks" : "process_guard",
      componentVersion: 1,
      featureId: card.featureId,
      resource: card.resource,
      zone: card.zone,
      label: card.title,
      order: 0,
      hidden: false,
      visibleToRoles: [],
    };
    return (
      <RenderDynamicComponent
        key={card.id}
        component={syntheticComponent}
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
    );
  };

  const zones: Record<"H" | "P" | "D" | "I", NormalizedComponent[]> = {
    H: [],
    P: [],
    D: [],
    I: [],
  };
  if (!composedOverview) {
    for (const comp of components) {
      zones[classifyZone(comp)].push(comp);
    }
  }

  const isMobile = viewport === "375";

  // Mỗi vùng H/P/D/I là một hàng có tiêu đề; thẻ trong hàng xếp lưới đều
  // (thay cho 4 cột dọc cao thấp lệch nhau, để lại nhiều khoảng trống).
  const zoneRow = (zoneKey: HpdiZone, children: React.ReactNode) => (
    <section
      key={zoneKey}
      className="hpdi-zone-row"
      aria-label={`${zoneKey} · ${ZONE_META[zoneKey].name}`}
    >
      <div className="hpdi-zone-head">
        <span className="hpdi-zone-key" aria-hidden="true">
          {zoneKey}
        </span>
        <span className="hpdi-zone-name">{ZONE_META[zoneKey].name}</span>
        <span className="hpdi-zone-hint">{ZONE_META[zoneKey].hint}</span>
      </div>
      <div
        className={`hpdi-zone-grid${isMobile ? " is-mobile" : ""}`}
        data-testid={`hpdi-zone-${zoneKey}`}
      >
        {children}
      </div>
    </section>
  );

  return (
    <div
      className="hpdi-overview"
      data-testid="hpdi-overview-layout"
      data-viewport={viewport}
    >
      {(["H", "P", "D", "I"] as const).map((zoneKey) => {
        if (composedOverview) {
          const cards = composedOverview.zones[zoneKey];
          const rendered = cards.map(renderComposedCard).filter(Boolean);
          if (rendered.length === 0) return null;
          return zoneRow(zoneKey, rendered);
        }
        const list = zones[zoneKey];
        const addon = zoneAddons?.[zoneKey];
        if (list.length === 0 && !addon) return null;
        return zoneRow(
          zoneKey,
          <>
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
          </>,
        );
      })}
    </div>
  );
}

const ZONE_META: Record<HpdiZone, { name: string; hint: string }> = {
  H: { name: "Con người", hint: "Việc của bạn và việc chờ bạn xử lý" },
  P: { name: "Quy trình", hint: "Các bước và điều kiện kiểm soát" },
  D: { name: "Dữ liệu", hint: "Số liệu chính và lối vào nhanh" },
  I: { name: "Trí tuệ", hint: "Trợ lý AI theo ngữ cảnh" },
};
