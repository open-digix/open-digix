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

import React, { useState, useMemo, useEffect, useCallback } from "react";
import type {
  AppDraftDefinitionV25,
  PreviewDraftResponse,
  PreviewViewport,
  ValidateDraftIssue,
} from "../../lib/app-config/types";
import { previewDraftAction } from "../../lib/app-config/actions";
import { getRoleLabel } from "../../lib/tenant/types";
import { MockDataSource } from "../../lib/app-runtime/data-source";
import type { DataSource, PublishedAppV25 } from "../../lib/app-runtime/types";
import AppRenderer from "../app-runtime/AppRenderer";

export interface PreviewTabProps {
  draft: AppDraftDefinitionV25;
  isDirty: boolean;
  isSaving: boolean;
  onRequestSave: () => Promise<boolean>;
  onValidationIssues: (issues: ValidateDraftIssue[]) => void;
}

/**
 * DataSource chỉ đọc dùng riêng cho chế độ Xem trước:
 * Cho phép list/get dữ liệu thử, nhưng chặn hoàn toàn submit/runAction nghiệp vụ.
 */
class ReadOnlyPreviewDataSource implements DataSource {
  public readonly isMock = true;
  private readonly inner = new MockDataSource();

  public list(resource: string, query?: Parameters<DataSource["list"]>[1]) {
    return this.inner.list(resource, query);
  }

  public get(
    resource: string,
    id: string,
    options?: Parameters<DataSource["get"]>[2],
  ) {
    return this.inner.get(resource, id, options);
  }

  public async submit() {
    return {
      success: false,
      status: 403,
      code: "PREVIEW_READ_ONLY",
      message: "Chế độ xem trước chỉ xem, không thực hiện thao tác ghi dữ liệu.",
    };
  }

  public async runAction(resource: string, action: string, payload?: Record<string, unknown>) {
    if (action === "history") {
      return this.inner.runAction(resource, action, payload);
    }
    return {
      success: false,
      status: 403,
      code: "PREVIEW_READ_ONLY",
      message: "Chế độ xem trước chỉ xem, không thực hiện hành động nghiệp vụ.",
    };
  }
}

export default function PreviewTab({
  draft,
  isDirty,
  isSaving,
  onRequestSave,
  onValidationIssues,
}: PreviewTabProps) {
  const [selectedRoleId, setSelectedRoleId] = useState<string>(draft.roles[0]?.id || "");
  const [viewport, setViewport] = useState<PreviewViewport>("desktop");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<PreviewDraftResponse | null>(null);

  const readOnlyDataSource = useMemo(() => new ReadOnlyPreviewDataSource(), []);

  // Đồng bộ vai trò mặc định nếu danh sách vai trò thay đổi
  const effectiveRoleId = useMemo(() => {
    if (selectedRoleId && draft.roles.some((r) => r.id === selectedRoleId)) {
      return selectedRoleId;
    }
    return draft.roles[0]?.id || "";
  }, [selectedRoleId, draft.roles]);

  const loadPreview = useCallback(
    async (roleId: string, vp: PreviewViewport) => {
      if (!roleId) {
        setPreviewData(null);
        setPreviewError("Cần tạo ít nhất một vai trò ở thẻ 'Vai trò' trước khi xem trước.");
        return;
      }
      setIsLoading(true);
      setPreviewError(null);

      const res = await previewDraftAction({
        appId: draft.appId,
        roleId,
        viewport: vp,
        version: draft.version,
      });

      setIsLoading(false);

      if (!res.ok) {
        setPreviewData(null);
        if (res.issues && res.issues.length > 0) {
          onValidationIssues(res.issues);
        }
        setPreviewError(res.error || "Không thể tải bản xem trước.");
        return;
      }

      if (res.preview) {
        setPreviewData(res.preview);
      }
    },
    [draft.appId, draft.version, onValidationIssues],
  );

  // Tự động tải bản xem trước khi không có thay đổi chưa lưu và đã có vai trò
  useEffect(() => {
    if (isDirty || !effectiveRoleId) return;
    let cancelled = false;
    previewDraftAction({
      appId: draft.appId,
      roleId: effectiveRoleId,
      viewport,
      version: draft.version,
    }).then((res) => {
      if (cancelled) return;
      if (!res.ok) {
        setPreviewData(null);
        if (res.issues && res.issues.length > 0) {
          onValidationIssues(res.issues);
        }
        setPreviewError(res.error || "Không thể tải bản xem trước.");
        return;
      }
      if (res.preview) {
        setPreviewError(null);
        setPreviewData(res.preview);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isDirty, effectiveRoleId, viewport, draft.appId, draft.version, onValidationIssues]);

  const handleSaveAndPreview = async () => {
    const saved = await onRequestSave();
    if (saved && effectiveRoleId) {
      await loadPreview(effectiveRoleId, viewport);
    }
  };

  // Chuyển snapshot từ API preview sang cấu trúc PublishedAppV25 cho renderer F03
  const previewApp: PublishedAppV25 | null = useMemo(() => {
    if (!previewData) return null;
    return {
      schemaVersion: "2.5",
      tenantId: draft.tenantId,
      appId: previewData.appId,
      version: previewData.version,
      name: previewData.snapshot.name || draft.name,
      features: previewData.snapshot.features,
      roles: draft.roles,
      pages: previewData.snapshot.pages,
    };
  }, [previewData, draft.tenantId, draft.name, draft.roles]);

  return (
    <div className="designer-tab-panel" data-testid="designer-preview-tab">
      {/* Thanh điều khiển Xem trước */}
      <div
        className="panel"
        style={{
          padding: "14px 18px",
          marginBottom: 16,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <label
              htmlFor="preview-role-select"
              style={{ fontSize: 13, fontWeight: 600, whiteSpace: "nowrap" }}
            >
              Xem theo vai trò
            </label>
            <select
              id="preview-role-select"
              className="select"
              value={effectiveRoleId}
              onChange={(e) => setSelectedRoleId(e.target.value)}
              disabled={draft.roles.length === 0 || isLoading}
              data-testid="preview-role-select"
            >
              {draft.roles.length === 0 ? (
                <option value="">Chưa có vai trò</option>
              ) : (
                draft.roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {getRoleLabel(r.id)}
                  </option>
                ))
              )}
            </select>
          </div>

          <div
            role="group"
            aria-label="Chọn khung hiển thị"
            style={{ display: "inline-flex", gap: 4 }}
          >
            <button
              type="button"
              className={`button ${viewport === "desktop" ? "primary" : "secondary"}`}
              style={{ padding: "6px 12px", height: "auto", fontSize: 12 }}
              onClick={() => setViewport("desktop")}
              aria-pressed={viewport === "desktop"}
              data-testid="preview-viewport-desktop"
            >
              Máy tính
            </button>
            <button
              type="button"
              className={`button ${viewport === "mobile" ? "primary" : "secondary"}`}
              style={{ padding: "6px 12px", height: "auto", fontSize: 12 }}
              onClick={() => setViewport("mobile")}
              aria-pressed={viewport === "mobile"}
              data-testid="preview-viewport-mobile"
            >
              Điện thoại (375px)
            </button>
          </div>
        </div>

        <button
          type="button"
          className="button secondary"
          style={{ padding: "6px 12px", height: "auto", fontSize: 12 }}
          disabled={isDirty || isLoading || !effectiveRoleId}
          onClick={() => loadPreview(effectiveRoleId, viewport)}
          data-testid="btn-refresh-preview"
        >
          {isLoading ? "Đang tải xem trước..." : "Tải lại xem trước"}
        </button>
      </div>

      {/* Yêu cầu lưu trước nếu còn thay đổi chưa lưu */}
      {isDirty && (
        <div
          className="info-banner"
          role="alert"
          style={{
            marginBottom: 16,
            borderColor: "var(--ws-warning)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
          }}
          data-testid="preview-unsaved-notice"
        >
          <span>
            <strong>Bản nháp có thay đổi chưa lưu.</strong> Vui lòng bấm Lưu trước khi xem trước.
          </span>
          <button
            type="button"
            className="button primary"
            disabled={isSaving}
            onClick={handleSaveAndPreview}
            data-testid="btn-save-and-preview"
          >
            {isSaving ? "Đang lưu..." : "Lưu và xem trước"}
          </button>
        </div>
      )}

      {/* Lỗi khi gọi preview */}
      {previewError && !isDirty && (
        <div
          className="info-banner"
          role="alert"
          style={{ marginBottom: 16, borderColor: "var(--ws-danger)" }}
          data-testid="preview-error-banner"
        >
          <span style={{ color: "var(--ws-danger)" }}>{previewError}</span>
        </div>
      )}

      {/* Khung render F03 AppRenderer */}
      {!isDirty && previewApp && (
        <div
          className={viewport === "mobile" ? "preview-mobile-stage" : "preview-desktop-stage"}
          data-testid="preview-stage"
          data-viewport={viewport}
        >
          <div
            className={viewport === "mobile" ? "preview-mobile-frame" : "preview-desktop-frame"}
            style={{
              width: viewport === "mobile" ? 375 : "100%",
              maxWidth: viewport === "mobile" ? 375 : "100%",
              margin: viewport === "mobile" ? "0 auto" : undefined,
              border: "1px solid var(--ws-border)",
              borderRadius: 12,
              padding: viewport === "mobile" ? 12 : 20,
              background: "var(--ws-bg-canvas)",
            }}
            onSubmitCapture={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <AppRenderer
              key={`${previewData?.roleId}-${viewport}-${previewData?.snapshotChecksum}`}
              app={previewApp}
              roleId={previewData?.roleId}
              dataSource={readOnlyDataSource}
              viewport={viewport === "mobile" ? "375" : "1280"}
              readOnlyPreview
            />
          </div>
        </div>
      )}
    </div>
  );
}
