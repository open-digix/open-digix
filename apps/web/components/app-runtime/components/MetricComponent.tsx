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

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { NormalizedComponent, DataSource } from "@/lib/app-runtime/types";

export interface MetricComponentProps {
  component: NormalizedComponent;
  dataSource: DataSource;
  onActionCompleted?: () => void;
  appId?: string;
  pageId?: string;
  readOnlyPreview?: boolean;
  resourcePagePaths?: Record<string, string>;
}

function resourceLabelVi(resource: string): string {
  switch (resource) {
    case "requests":
      return "Yêu cầu mua hàng";
    case "stock":
      return "Tồn kho";
    case "materials":
      return "Vật tư";
    case "receipts":
      return "Phiếu nhập kho";
    case "opportunities":
      return "Cơ hội bán hàng";
    case "customers":
      return "Khách hàng";
    case "employees":
      return "Hồ sơ nhân viên";
    case "attendance":
      return "Chấm công";
    case "payroll":
      return "Tiền lương";
    default:
      return resource;
  }
}

function defaultDefinition(resource: string): string {
  switch (resource) {
    case "requests":
      return "Tổng số yêu cầu mua hàng và số yêu cầu đang chờ phê duyệt.";
    case "stock":
      return "Tổng số mặt hàng tồn kho hiện tại trong phạm vi quyền.";
    case "opportunities":
      return "Số cơ hội bán hàng đang quản lý và cơ hội đang mở.";
    case "customers":
      return "Tổng số khách hàng thuộc ứng dụng trong phạm vi quyền.";
    default:
      return `Tổng số bản ghi ${resourceLabelVi(resource).toLowerCase()}.`;
  }
}

export default function MetricComponent({
  component,
  dataSource,
  appId,
  readOnlyPreview,
  resourcePagePaths,
}: MetricComponentProps) {
  const router = useRouter();
  const { resource, label, featureId } = component;
  const [metricValue, setMetricValue] = useState<number | string>("—");
  const [subText, setSubText] = useState<string>("Đang tính toán...");
  const [definition, setDefinition] = useState<string>(defaultDefinition(resource));
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [filterQuery, setFilterQuery] = useState<Record<string, unknown>>({});

  const resourceLabel = resourceLabelVi(resource);
  const displayTitle = label || `Chỉ số: ${resourceLabel}`;

  useEffect(() => {
    let isMounted = true;

    const load = async () => {
      if (typeof dataSource.getMetrics === "function") {
        try {
          const metrics = await dataSource.getMetrics(resource, { featureId });
          if (!isMounted) return;
          setMetricValue(metrics.total);
          setDefinition(metrics.definition || defaultDefinition(resource));
          setUpdatedAt(metrics.updatedAt);
          setFilterQuery(metrics.filterQuery || {});
          if (resource === "requests" && typeof metrics.pendingCount === "number") {
            setSubText(`${metrics.pendingCount} yêu cầu chờ phê duyệt`);
          } else if (resource === "opportunities" && typeof metrics.openCount === "number") {
            setSubText(`${metrics.openCount} cơ hội đang mở`);
          } else if (resource === "stock" && typeof metrics.lowStockCount === "number") {
            setSubText(`${metrics.lowStockCount} mặt hàng tồn kho thấp (<= 5)`);
          } else {
            setSubText(`Tổng số ${metrics.total} mục đang quản lý`);
          }
          return;
        } catch {
          if (!isMounted) return;
          setMetricValue("—");
          setSubText("Không thể tải chỉ số từ nguồn");
          setUpdatedAt(null);
          return;
        }
      }

      if (!dataSource.isMock) {
        setMetricValue("—");
        setSubText("Chưa có nguồn chỉ số được xác nhận");
        return;
      }
      const res = await dataSource.list(resource, { limit: 100, featureId });
      if (!isMounted) return;
      const count = res.items.length;
      setMetricValue(count);
      setUpdatedAt(null);

      if (resource === "requests") {
        const pending = res.items.filter((it) => (it as Record<string, unknown>).status === "pending").length;
        setSubText(`${pending} yêu cầu chờ phê duyệt`);
        setFilterQuery({ status: "pending" });
      } else if (resource === "opportunities") {
        const active = res.items.filter((it) => (it as Record<string, unknown>).stage !== "won").length;
        setSubText(`${active} cơ hội đang mở`);
        setFilterQuery({ stageNot: "won" });
      } else {
        setSubText(`Tổng số ${count} mục đang quản lý`);
      }
    };

    load().catch(() => {
      if (isMounted) {
        setMetricValue("—");
        setSubText("Không thể tải chỉ số");
      }
    });

    return () => {
      isMounted = false;
    };
  }, [dataSource, featureId, resource]);

  const handleDrillDown = () => {
    if (readOnlyPreview || !appId) return;
    const slug = resourcePagePaths?.[resource];
    if (!slug) return;
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(filterQuery)) {
      if (v !== undefined && v !== null) params.set(k, String(v));
    }
    const qs = params.toString();
    router.push(`/app/${appId}/${encodeURIComponent(slug)}${qs ? `?${qs}` : ""}`);
  };

  const formattedTime = updatedAt
    ? new Date(updatedAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })
    : "—";

  return (
    <div
      className="stat-card"
      style={{ padding: 20, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 10 }}
      data-testid={`metric-${component.id}`}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span
            className="badge"
            style={{
              background: "var(--ws-bg-soft)",
              color: "var(--ws-teal)",
              border: "1px solid var(--ws-border)",
              fontWeight: 700,
              fontSize: 10,
            }}
          >
            D
          </span>
          <h4 style={{ margin: 0, fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--ws-muted)" }}>
            {displayTitle}
          </h4>
        </div>
        <span style={{ color: "var(--ws-teal)" }} aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="20" x2="18" y2="10" />
            <line x1="12" y1="20" x2="12" y2="4" />
            <line x1="6" y1="20" x2="6" y2="14" />
          </svg>
        </span>
      </div>

      <div>
        <span style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-0.02em", color: "var(--ws-ink)" }}>
          {metricValue}
        </span>
      </div>

      <p style={{ margin: 0, fontSize: 12, color: "var(--ws-text)", display: "flex", alignItems: "center", gap: 6 }}>
        <span style={{ display: "inline-block", width: 6, height: 6, borderRadius: "50%", background: "var(--ws-teal)" }} />
        {subText}
      </p>

      <div style={{ fontSize: 11, color: "var(--ws-muted)", display: "flex", flexDirection: "column", gap: 4, borderTop: "1px solid var(--ws-border)", paddingTop: 8 }}>
        <span>{definition}</span>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <span data-testid={`metric-lineage-${component.id}`}>
            Nguồn: <strong>{resourceLabel}</strong> · Cập nhật: {formattedTime}
          </span>
          {!readOnlyPreview && appId && resourcePagePaths?.[resource] && metricValue !== "—" && (
            <button
              type="button"
              className="button secondary"
              style={{ fontSize: 11, padding: "3px 8px", height: "auto" }}
              onClick={handleDrillDown}
              data-testid={`metric-drilldown-${component.id}`}
            >
              Xem bản ghi nguồn →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
