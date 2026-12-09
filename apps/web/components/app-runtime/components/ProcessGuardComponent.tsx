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

export interface ProcessGuardComponentProps {
  component: NormalizedComponent;
  dataSource: DataSource;
}

export default function ProcessGuardComponent({
  component,
}: ProcessGuardComponentProps) {
  const isHr = component.featureId.startsWith("hr.");
  const isErp =
    component.resource === "requests" || component.featureId.startsWith("erp.");
  const stages = isHr
    ? ["Chốt kỳ công", "Tính lương", "Gửi duyệt", "Phê duyệt"]
    : isErp
      ? ["Nháp", "Chờ duyệt", "Đã duyệt", "Nhập kho"]
      : ["Tiếp nhận", "Thẩm định", "Đề xuất", "Chốt thắng"];

  const guards = isHr
    ? [
        "Chặn tự duyệt đơn chấm công hoặc bảng lương của chính mình",
        "Kiểm tra kỳ công đã chốt trước khi đồng bộ đầu vào lương",
        "Khóa kỳ lương sau khi phê duyệt lần tính hợp lệ",
      ]
    : isErp
      ? [
          "Bắt buộc chọn vật tư và số lượng > 0 trước khi gửi duyệt",
          "Chặn tự duyệt yêu cầu mua của chính mình",
          "Chỉ cho phép nhập kho từ yêu cầu đã được phê duyệt",
        ]
      : [
          "Chuyển giai đoạn tuần tự (Tiếp nhận → Thẩm định → Đề xuất → Chốt thắng)",
          "Kiểm tra khách hàng có liên hệ chính trước khi sang Đề xuất / Chốt",
          "Lưu lịch sử chuyển bước và chống sửa đè dữ liệu đồng thời",
        ];

  return (
    <section
      className="panel"
      style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}
      data-testid={`hpdi-p-${component.id}`}
      aria-label={component.label || "Quy trình & Kiểm soát điều kiện"}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span
            className="badge"
            style={{
              background: "var(--ws-bg-soft)",
              color: "var(--ws-teal)",
              border: "1px solid var(--ws-border)",
              fontWeight: 700,
              fontSize: 11,
            }}
          >
            Quy trình
          </span>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--ws-ink)" }}>
            {component.label || "Quy trình & Kiểm soát điều kiện"}
          </h3>
        </div>
        <span style={{ fontSize: 11, color: "var(--ws-muted)" }}>Luồng áp dụng theo bản ghi</span>
      </div>

      <div>
        <span style={{ fontSize: 12, color: "var(--ws-muted)" }}>Các bước chuẩn (bước hiện tại và điều kiện cụ thể xem tại bản ghi):</span>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {stages.map((stage, index) => (
            <div
              key={stage}
              style={{
                flex: "1 1 90px",
                padding: "8px 10px",
                borderRadius: 8,
                border: "1px solid var(--ws-border)",
                background: "var(--ws-bg-surface-2)",
                display: "flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              <span style={{ fontSize: 12, color: "var(--ws-ink)" }}>{index + 1}. {stage}</span>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: "var(--ws-text)" }}>
          Điều kiện cần kiểm tra tại bản ghi:
        </span>
        <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--ws-muted)" }}>
          {guards.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
