/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

"use client";

import React, { useEffect, useState } from "react";
import type { NormalizedComponent, DataSource } from "@/lib/app-runtime/types";
import {
  COLUMN_LABELS,
  formatRuntimeIdentifier,
  formatRuntimeStatusVi,
} from "@/lib/app-runtime/display";

const TECHNICAL_KEYS = new Set([
  "id",
  "tenantId",
  "tenant_id",
  "applicationId",
  "application_id",
  "applicationVersionId",
  "application_version_id",
  "taskId",
  "sourceAppId",
  "employeeId",
]);

export interface DetailComponentProps {
  component: NormalizedComponent;
  dataSource: DataSource;
  onActionCompleted?: () => void;
}

function formatDetailValue(val: unknown): string {
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "object") {
    if (Array.isArray(val)) {
      if (val.length === 0) return "—";
      return val
        .map((v) =>
          typeof v === "object" && v !== null
            ? (v as Record<string, unknown>).name ||
              (v as Record<string, unknown>).label ||
              (v as Record<string, unknown>).title ||
              "—"
            : String(v)
        )
        .join(", ");
    }
    const obj = val as Record<string, unknown>;
    const label = obj.label ?? obj.name ?? obj.title;
    if (label !== undefined && label !== null && label !== "") {
      return String(label);
    }
    return "—";
  }
  return String(val);
}

export default function DetailComponent({
  component,
  dataSource,
}: DetailComponentProps) {
  const { resource, label } = component;
  const [record, setRecord] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);

  const displayTitle = label || `Chi tiết: ${resource}`;

  useEffect(() => {
    let isMounted = true;
    dataSource
      .list(resource, { limit: 1 })
      .then((res) => {
        if (isMounted && res.items.length > 0) {
          setRecord(res.items[0]);
        }
      })
      .catch((err) => console.error("Lỗi tải chi tiết:", err))
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [dataSource, resource]);

  return (
    <div
      className="panel"
      style={{ padding: 20 }}
      data-testid={`detail-${component.id}`}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
        <h4 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
          {displayTitle}
        </h4>
        <span className="badge" style={{ fontSize: 11 }}>
          {resource}
        </span>
      </div>

      {loading ? (
        <div style={{ padding: "24px 0", textAlign: "center", fontSize: 13, color: "var(--ws-muted)" }}>
          Đang tải bản ghi...
        </div>
      ) : !record ? (
        <div style={{ padding: "24px 0", textAlign: "center", fontSize: 13, color: "var(--ws-muted)" }}>
          Không có bản ghi nào.
        </div>
      ) : (
        <div className="detail-grid">
          {Object.entries(record)
            .filter(([key]) => !TECHNICAL_KEYS.has(key))
            .map(([key, val]) => (
            <div
              key={key}
              className="detail-pair"
              style={{
                padding: 12,
                border: "1px solid var(--ws-line)",
                borderRadius: 6,
                background: "var(--ws-canvas)",
              }}
            >
              <span style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--ws-muted)", textTransform: "capitalize", marginBottom: 4 }}>
                {COLUMN_LABELS[key] || "Thông tin"}
              </span>
              <strong style={{ fontSize: 13, wordBreak: "break-word" }}>
                {key === "status" || key === "stage"
                  ? formatRuntimeStatusVi(val)
                  : formatRuntimeIdentifier(formatDetailValue(val))}
              </strong>
            </div>
            ))}
        </div>
      )}
    </div>
  );
}
