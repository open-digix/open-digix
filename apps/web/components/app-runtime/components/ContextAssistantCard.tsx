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
import { askAction } from "@/lib/assistant/actions";
import type { OverviewContextOption } from "@/lib/app-runtime/overview/registry";

export interface ContextAssistantCardProps {
  appId?: string;
  featureId?: string;
  resource?: string;
  recordId?: string;
  roleId?: string;
  aiEnabled?: boolean;
  readOnlyPreview?: boolean;
  isMock?: boolean;
  label?: string;
  testId?: string;
  contexts?: readonly OverviewContextOption[];
}

interface AssistantState {
  status: "loading" | "ready" | "ai_off" | "no_source";
  summary: string;
  citation?: string;
  reason?: string;
}

export default function ContextAssistantCard({
  appId,
  featureId,
  resource,
  recordId,
  aiEnabled = true,
  readOnlyPreview = false,
  isMock = false,
  label,
  testId = "hpdi-i-context-assistant",
  contexts,
}: ContextAssistantCardProps) {
  const [selectedContextId, setSelectedContextId] = useState<string>(
    contexts?.[0]?.id ?? "",
  );
  const activeContext =
    contexts?.find((c) => c.id === selectedContextId) ?? contexts?.[0];
  const effectiveFeatureId = activeContext?.featureId ?? featureId;
  const effectiveResource = activeContext?.resource ?? resource;
  const isCrm = Boolean(
    effectiveFeatureId?.startsWith("crm.") ||
    ["customers", "contacts", "opportunities"].includes(effectiveResource || ""),
  );
  const isHr = Boolean(effectiveFeatureId?.startsWith("hr."));
  const [showEvidence, setShowEvidence] = useState(false);
  const [state, setState] = useState<AssistantState>({
    status: "loading",
    summary: "Đang kiểm tra ngữ cảnh và nguồn được duyệt...",
  });

  const staticState: AssistantState | null = !aiEnabled
    ? {
        status: "ai_off",
        summary: "Trợ lý tạm ngừng (AI-off).",
        reason:
          "Tính năng AI đang tắt hoặc chưa được bật cho không gian này. Các thao tác H / P / D vẫn hoạt động bình thường.",
      }
    : readOnlyPreview || isMock || !appId
      ? {
          status: "no_source",
          summary: "Chưa có nguồn AI được duyệt",
          reason:
            "Chế độ xem trước/mô phỏng không cung cấp bằng chứng AI thật.",
        }
      : null;

  useEffect(() => {
    if (!aiEnabled || readOnlyPreview || isMock || !appId) {
      return;
    }

    let active = true;
    const timeout = setTimeout(() => {
      if (!active) return;
      active = false;
      setState({
        status: "ai_off",
        summary: "Trợ lý tạm ngừng (AI-off).",
        reason:
          "Trợ lý không phản hồi kịp thời. Các thao tác H / P / D vẫn hoạt động bình thường.",
      });
    }, 15000);
    const question = recordId
      ? `Tóm tắt ngữ cảnh và điều kiện xử lý cho ${effectiveResource || "bản ghi"} ${recordId}`
      : isHr
        ? "Tóm tắt tình hình nhân sự, chấm công và tiền lương hiện tại"
        : isCrm
          ? "Tóm tắt tình hình khách hàng và cơ hội đang mở"
          : "Tóm tắt yêu cầu mua hàng và tồn kho hiện tại";

    askAction(appId, question)
      .then((result) => {
        if (!active) return;
        clearTimeout(timeout);
        if (!result.ok) {
          setState({
            status:
              result.status === 403 || result.status === 404
                ? "no_source"
                : "ai_off",
            summary:
              result.status === 403 || result.status === 404
                ? "Chưa có nguồn AI được duyệt"
                : "Trợ lý tạm ngừng (AI-off)",
            reason:
              result.error ||
              "Các thao tác H / P / D vẫn hoạt động bình thường.",
          });
          return;
        }
        const data = result.response;
        if (data?.status === "unavailable") {
          setState({
            status: "ai_off",
            summary: "Trợ lý tạm ngừng (AI-off).",
            reason:
              data.reason === "disabled"
                ? "AI chưa được bật cho ứng dụng."
                : "Dịch vụ AI tạm thời không khả dụng.",
          });
          return;
        }
        if (data?.status !== "answered" || !data.citations.length) {
          setState({
            status: "no_source",
            summary: "Chưa có nguồn AI được duyệt",
            reason:
              "Chưa có tài liệu hoặc dữ liệu nguồn hợp lệ trong phạm vi quyền của bạn.",
          });
          return;
        }
        setState({
          status: "ready",
          summary: data.answer,
          citation: data.citations[0].title,
        });
      })
      .catch(() => {
        if (!active) return;
        clearTimeout(timeout);
        setState({
          status: "ai_off",
          summary: "Trợ lý tạm ngừng (AI-off).",
          reason:
            "Không thể kết nối dịch vụ trợ lý. Các thao tác H / P / D vẫn hoạt động bình thường.",
        });
      });

    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [aiEnabled, appId, effectiveResource, isCrm, isHr, isMock, readOnlyPreview, recordId]);

  const displayState = staticState ?? state;

  return (
    <section
      className="panel"
      style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}
      data-testid={testId}
      aria-label={label || "I · Trợ lý ngữ cảnh"}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span
            className="badge"
            data-zone-badge=""
            style={{
              background: "var(--ws-bg-soft)",
              color:
                displayState.status === "ready"
                  ? "var(--ws-teal)"
                  : "var(--ws-muted)",
              border: "1px solid var(--ws-border)",
              fontWeight: 700,
              fontSize: 11,
            }}
          >
            I · Trí tuệ
          </span>
          <h3
            style={{
              margin: 0,
              fontSize: 15,
              fontWeight: 700,
              color: "var(--ws-ink)",
            }}
          >
            {label ||
              (contexts && contexts.length > 1
                ? "Trợ lý ngữ cảnh"
                : isHr
                  ? "Trợ lý ngữ cảnh Nhân sự"
                  : isCrm
                    ? "Trợ lý ngữ cảnh Bán hàng"
                    : "Trợ lý ngữ cảnh Mua hàng")}
          </h3>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {contexts && contexts.length > 1 && (
            <select
              className="select"
              value={activeContext?.id || ""}
              onChange={(e) => setSelectedContextId(e.target.value)}
              aria-label="Chọn ngữ cảnh trợ lý"
              data-testid="context-assistant-selector"
              style={{ fontSize: 12, padding: "4px 8px", height: "auto" }}
            >
              {contexts.map((ctx) => (
                <option key={ctx.id} value={ctx.id}>
                  {ctx.label}
                </option>
              ))}
            </select>
          )}
          <span
            className="badge"
            style={{ fontSize: 11, border: "1px solid var(--ws-border)" }}
            data-testid="context-assistant-status"
          >
            {displayState.status === "ready"
              ? "AI-on · Có dẫn nguồn"
              : displayState.status === "loading"
                ? "Đang kiểm tra"
                : displayState.status === "no_source"
                  ? "Chưa có nguồn AI"
                  : "AI-off"}
          </span>
        </div>
      </div>

      <p
        style={{
          margin: 0,
          fontSize: 13,
          lineHeight: 1.5,
          color: "var(--ws-text)",
        }}
      >
        {displayState.summary}
      </p>

      {displayState.reason && (
        <p
          style={{ margin: 0, fontSize: 12, color: "var(--ws-muted)" }}
          data-testid="context-assistant-reason"
        >
          {displayState.reason}
        </p>
      )}

      {showEvidence && displayState.citation && (
        <div
          className="info-banner"
          style={{ fontSize: 12, padding: "8px 12px" }}
          data-testid="context-assistant-citation"
        >
          <strong>Căn cứ:</strong> {displayState.citation}
        </div>
      )}

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        {displayState.status === "ready" && displayState.citation && (
          <button
            type="button"
            className="button secondary"
            style={{ fontSize: 12, padding: "5px 10px", height: "auto" }}
            onClick={() => setShowEvidence((v) => !v)}
          >
            {showEvidence ? "Ẩn căn cứ" : "Xem căn cứ"}
          </button>
        )}
        {appId && !readOnlyPreview && (
          <Link
            href={`/app/${appId}/tro-ly`}
            className="button secondary"
            style={{
              fontSize: 12,
              padding: "5px 10px",
              height: "auto",
              textDecoration: "none",
            }}
          >
            Hỏi tiếp ở Trợ lý
          </Link>
        )}
      </div>
    </section>
  );
}
