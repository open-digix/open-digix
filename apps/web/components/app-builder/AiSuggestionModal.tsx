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
import type { DraftDiffSummary } from "../../lib/app-config/diff-v25";
import type { AiCitation } from "../../lib/assistant/types";
import {
  formatSourceKindVi,
  formatSourceTypeVi,
} from "../../lib/assistant/client";
import ConfirmDialog from "../common/ConfirmDialog";

export interface AiSuggestionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApply: () => void;
  onReloadConflict: () => void;
  diff: DraftDiffSummary | null;
  citations: readonly AiCitation[];
  isApplying: boolean;
  applyError: string | null;
  isApplyConflict: boolean;
  isMockMode?: boolean;
}

export default function AiSuggestionModal({
  isOpen,
  onClose,
  onApply,
  onReloadConflict,
  diff,
  citations,
  isApplying,
  applyError,
  isApplyConflict,
  isMockMode = false,
}: AiSuggestionModalProps) {
  return (
    <ConfirmDialog
      isOpen={isOpen}
      onClose={onClose}
      title="Xem trước gợi ý cấu hình từ AI"
      description="Hệ thống chưa tự ghi bản nháp. Hãy kiểm tra các thay đổi và nguồn trích dẫn trước khi áp dụng."
    >
      <div
        style={{ display: "flex", flexDirection: "column", gap: 14 }}
        data-testid="ai-suggestion-modal"
      >
        {isMockMode && (
          <div className="info-banner" role="status" style={{ margin: 0, fontSize: 12 }}>
            <strong>MẪU THỬ</strong> – Đề xuất cấu hình mô phỏng theo hợp đồng B13b.
          </div>
        )}

        {applyError && (
          <div
            className="info-banner"
            role="alert"
            style={{
              margin: 0,
              borderColor: isApplyConflict
                ? "var(--ws-warning)"
                : "var(--ws-danger)",
              color: isApplyConflict
                ? "var(--ws-warning)"
                : "var(--ws-danger)",
              fontSize: 13,
            }}
            data-testid="ai-suggestion-apply-error"
          >
            {applyError}
          </div>
        )}

        {/* Khác biệt giữa nháp hiện tại và gợi ý */}
        <div data-testid="ai-suggestion-diff">
          <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>
            Khác biệt so với bản nháp hiện tại
          </div>
          {!diff || diff.totalChanges === 0 ? (
            <div
              className="info-banner"
              style={{ margin: 0, fontSize: 13, color: "var(--ws-muted)" }}
            >
              Gợi ý không có thay đổi cấu trúc mới so với bản nháp hiện tại.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {diff.groups.map((group) => (
                <div
                  key={group.id}
                  style={{
                    border: "1px solid var(--ws-border)",
                    borderRadius: 8,
                    padding: "10px 12px",
                  }}
                >
                  <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 6 }}>
                    {group.title} ({group.entries.length})
                  </div>
                  <ul
                    style={{
                      margin: 0,
                      paddingLeft: 18,
                      fontSize: 13,
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    {group.entries.map((entry, idx) => (
                      <li key={`${group.id}-${idx}`}>
                        <span>{entry.label}</span>
                        {entry.detail && (
                          <span
                            style={{
                              display: "block",
                              fontSize: 12,
                              color: "var(--ws-muted)",
                            }}
                          >
                            {entry.detail}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Danh sách nguồn trích dẫn */}
        {citations.length > 0 && (
          <div data-testid="ai-suggestion-citations">
            <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>
              Nguồn căn cứ ({citations.length})
            </div>
            <ul
              style={{
                margin: 0,
                paddingLeft: 18,
                fontSize: 12,
                color: "var(--ws-muted)",
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              {citations.map((c, idx) => (
                <li key={`${c.sourceId}-${c.chunkRef}-${idx}`}>
                  <strong style={{ color: "var(--ws-text)" }}>
                    [{idx + 1}] {c.title}
                  </strong>{" "}
                  · {formatSourceKindVi(c.sourceKind)} · phiên bản{" "}
                  {c.sourceVersion} · {formatSourceTypeVi(c.sourceType)}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Nút xác nhận / bỏ qua */}
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: 8,
            marginTop: 6,
            flexWrap: "wrap",
          }}
        >
          {isApplyConflict && (
            <button
              type="button"
              className="button secondary"
              onClick={onReloadConflict}
              data-testid="btn-reload-ai-suggestion-conflict"
            >
              Tải lại bản nháp
            </button>
          )}
          <button
            type="button"
            className="button secondary"
            onClick={onClose}
            disabled={isApplying}
            data-testid="btn-dismiss-ai-suggestion"
          >
            Bỏ qua
          </button>
          <button
            type="button"
            className="button primary"
            onClick={onApply}
            disabled={isApplying}
            data-testid="btn-apply-ai-suggestion"
          >
            {isApplying ? "Đang áp dụng..." : "Áp dụng gợi ý"}
          </button>
        </div>
      </div>
    </ConfirmDialog>
  );
}
