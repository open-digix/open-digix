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
import Link from "next/link";
import type { DataSource } from "@/lib/app-runtime/types";
import type { OverviewMetricSpec } from "@/lib/app-runtime/overview/registry";

export interface OverviewMetricGroupCardProps {
  id: string;
  title: string;
  metrics: readonly OverviewMetricSpec[];
  dataSource: DataSource;
  appId?: string;
  readOnlyPreview?: boolean;
  resourcePagePaths?: Record<string, string>;
}

interface MetricSnapshot {
  value: number | string;
  subText: string;
}

export default function OverviewMetricGroupCard({
  id,
  title,
  metrics,
  dataSource,
  appId,
  readOnlyPreview,
  resourcePagePaths,
}: OverviewMetricGroupCardProps) {
  const [snapshots, setSnapshots] = useState<Record<string, MetricSnapshot>>({});

  useEffect(() => {
    let active = true;
    Promise.all(
      metrics.map(async (metric) => {
        try {
          if (typeof dataSource.getMetrics === "function") {
            const m = await dataSource.getMetrics(metric.resource);
            const subText =
              metric.resource === "requests" && m.pendingCount !== undefined
                ? m.pendingCount > 0
                  ? `${m.pendingCount} chờ duyệt`
                  : "Không có yêu cầu chờ duyệt"
                : metric.resource === "opportunities" && m.openCount !== undefined
                  ? `${m.openCount} đang mở`
                  : metric.resource === "stock" && m.lowStockCount !== undefined
                    ? `${m.lowStockCount} sắp hết hàng`
                    : `${m.total} bản ghi`;
            return [
              metric.id,
              {
                value: m.total,
                subText,
              },
            ] as const;
          }
          const res = await dataSource.list(metric.resource, {
            limit: 100,
            featureId: metric.featureId,
          });
          const items = res.items || [];
          const hasMore = Boolean(res.nextCursor);
          const value = hasMore ? `${items.length}+` : items.length;
          let subText = `${items.length} bản ghi`;
          if (metric.resource === "requests") {
            const pending = items.filter(
              (i) => String(i.status || "").toLowerCase() === "submitted",
            ).length;
            subText =
              pending > 0
                ? `${pending} chờ duyệt`
                : "Không có yêu cầu chờ duyệt";
          } else if (metric.resource === "opportunities") {
            const open = items.filter(
              (i) => !["won", "lost"].includes(String(i.stage || "").toLowerCase()),
            ).length;
            subText = `${open} đang mở`;
          }
          return [metric.id, { value, subText }] as const;
        } catch {
          return [
            metric.id,
            { value: "—", subText: "Không tải được chỉ số từ nguồn" },
          ] as const;
        }
      }),
    )
      .then((entries) => {
        if (!active) return;
        setSnapshots(Object.fromEntries(entries));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [dataSource, metrics]);

  return (
    <section
      className="panel"
      style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}
      data-testid={`hpdi-d-${id}`}
      aria-label={title}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span
          className="badge"
          data-zone-badge=""
          style={{
            background: "var(--ws-bg-soft)",
            color: "var(--ws-teal)",
            border: "1px solid var(--ws-border)",
            fontWeight: 700,
            fontSize: 11,
          }}
        >
          D · Dữ liệu
        </span>
        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--ws-ink)" }}>
          {title}
        </h3>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: 10,
        }}
      >
        {metrics.map((metric) => {
          const snap = snapshots[metric.id];
          const targetSlug = resourcePagePaths?.[metric.resource];
          return (
            <div
              key={metric.id}
              data-testid={`metric-item-${metric.id}`}
              style={{
                padding: "12px 14px",
                borderRadius: 8,
                border: "1px solid var(--ws-border)",
                background: "var(--ws-bg-surface-2)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: 6,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 600, color: "var(--ws-muted)" }}>
                {metric.label}
              </span>
              <span style={{ fontSize: 24, fontWeight: 800, color: "var(--ws-ink)", lineHeight: 1.1 }}>
                {snap ? snap.value : "—"}
              </span>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
                <span style={{ fontSize: 11, color: "var(--ws-muted)" }}>
                  {snap ? snap.subText : "Đang tải..."}
                </span>
                {!readOnlyPreview && appId && targetSlug && (
                  <Link
                    href={`/app/${appId}/${targetSlug}`}
                    style={{ fontSize: 11, fontWeight: 600, color: "var(--ws-accent)" }}
                  >
                    Mở →
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
