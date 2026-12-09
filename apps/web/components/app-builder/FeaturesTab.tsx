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

import React, { useState } from "react";
import type {
  AppDraftFeature,
  AppDraftPage,
  AppDraftRole,
  CatalogFeature,
  FeatureId,
} from "../../lib/app-config/types";
import {
  formatFeatureActionsByResource,
  getDomainLabel,
  getFeatureDescription,
  getFeatureLabel,
} from "../../lib/app-config/feature-labels";
import { getMissingDependencies } from "../../lib/app-config/dependencies";
import { formatPermissionLabelVi } from "../../lib/app-config/issue-messages";
import { getRoleLabel } from "../../lib/tenant/types";
import ConfirmDialog from "../common/ConfirmDialog";

export interface FeaturesTabProps {
  selectedFeatures: AppDraftFeature[];
  catalogFeatures: CatalogFeature[];
  pages?: AppDraftPage[];
  roles?: AppDraftRole[];
  canEdit: boolean;
  onChangeFeatures: (next: AppDraftFeature[]) => void;
  onDisableFeatureWithCleanup?: (featureId: FeatureId, permissionsToRemove: string[]) => void;
  highlightedFeatureIndex?: number;
}

export default function FeaturesTab({
  selectedFeatures,
  catalogFeatures,
  pages = [],
  roles = [],
  canEdit,
  onChangeFeatures,
  onDisableFeatureWithCleanup,
  highlightedFeatureIndex,
}: FeaturesTabProps) {
  const [pendingDisableFeature, setPendingDisableFeature] = useState<CatalogFeature | null>(null);
  const selectedIds = selectedFeatures.map((f) => f.id);
  const missingDeps = getMissingDependencies(selectedIds, catalogFeatures);

  const getFeatureUsage = (feat: CatalogFeature) => {
    const featPermSet = new Set(feat.actions.map((a) => a.permission));
    const usedComponents: string[] = [];
    pages.forEach((p) => {
      p.components.forEach((c, cIdx) => {
        if (c.featureId === feat.id) {
          usedComponents.push(
            `Trang "${p.label || p.path}" → ${c.label || `Thành phần #${cIdx + 1}`}`,
          );
        }
      });
    });

    const usedRoles: Array<{ roleLabel: string; permLabels: string[] }> = [];
    roles.forEach((r) => {
      const matched = r.permissions.filter(
        (p) => featPermSet.has(p) || p.startsWith(`${feat.id}.`),
      );
      if (matched.length > 0) {
        usedRoles.push({
          roleLabel: getRoleLabel(r.id),
          permLabels: matched.map((p) => formatPermissionLabelVi(p, catalogFeatures)),
        });
      }
    });

    return { usedComponents, usedRoles, permissionsToRemove: Array.from(featPermSet) };
  };

  const handleToggle = (feat: CatalogFeature) => {
    if (!canEdit) return;
    const exists = selectedIds.includes(feat.id);
    if (exists) {
      const usage = getFeatureUsage(feat);
      if (usage.usedComponents.length > 0 || usage.usedRoles.length > 0) {
        setPendingDisableFeature(feat);
        return;
      }
      onChangeFeatures(selectedFeatures.filter((f) => f.id !== feat.id));
    } else {
      const next = [...selectedFeatures, { id: feat.id, version: feat.version }];
      onChangeFeatures(next);
    }
  };

  const handleConfirmDisable = () => {
    if (!pendingDisableFeature) return;
    const feat = pendingDisableFeature;
    const perms = feat.actions.map((a) => a.permission);
    if (onDisableFeatureWithCleanup) {
      onDisableFeatureWithCleanup(feat.id, perms);
    } else {
      onChangeFeatures(selectedFeatures.filter((f) => f.id !== feat.id));
    }
    setPendingDisableFeature(null);
  };

  const pendingUsage = pendingDisableFeature ? getFeatureUsage(pendingDisableFeature) : null;

  const handleAddMissingDeps = () => {
    if (!canEdit || missingDeps.length === 0) return;
    const toAdd: AppDraftFeature[] = [];
    for (const depId of missingDeps) {
      if (!selectedIds.includes(depId)) {
        const cat = catalogFeatures.find((f) => f.id === depId);
        toAdd.push({ id: depId, version: cat?.version ?? 1 });
      }
    }
    if (toAdd.length > 0) {
      onChangeFeatures([...selectedFeatures, ...toAdd]);
    }
  };

  const groupedByDomain = catalogFeatures.reduce<Record<string, CatalogFeature[]>>(
    (acc, f) => {
      const domain = f.domain || "other";
      if (!acc[domain]) acc[domain] = [];
      acc[domain].push(f);
      return acc;
    },
    {},
  );

  return (
    <div
      className="designer-tab-panel"
      data-testid="designer-features-tab"
      data-issue-field="features-list"
    >
      <div className="panel" style={{ padding: 20, marginBottom: 16 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
            marginBottom: 12,
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
              Chức năng của ứng dụng ({selectedFeatures.length})
            </h2>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--ws-muted)" }}>
              Bật các chức năng nghiệp vụ cần thiết. Các trang, thành phần và quyền vai trò chỉ sử dụng những chức năng đã bật.
            </p>
          </div>
        </div>

        {selectedFeatures.length === 0 && (
          <div className="info-banner" role="status" style={{ marginBottom: 16 }}>
            Ứng dụng chưa bật chức năng nào. Hãy chọn ít nhất một chức năng bên dưới.
          </div>
        )}

        {missingDeps.length > 0 && (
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
          >
            <span>
              <strong>Thiếu chức năng phụ thuộc:</strong>{" "}
              {missingDeps.map((id) => getFeatureLabel(id)).join(", ")}.
            </span>
            {canEdit && (
              <button
                type="button"
                className="button secondary"
                style={{ padding: "4px 12px", height: "auto", fontSize: 12 }}
                onClick={handleAddMissingDeps}
              >
                Bật tự động chức năng phụ thuộc
              </button>
            )}
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {Object.entries(groupedByDomain).map(([domain, feats]) => (
            <div key={domain}>
              <h3
                style={{
                  margin: "0 0 10px",
                  fontSize: 12,
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  color: "var(--ws-muted)",
                }}
              >
                {getDomainLabel(domain)}
              </h3>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
                  gap: 12,
                }}
              >
                {feats.map((feat) => {
                  const isChecked = selectedIds.includes(feat.id);
                  const idxInSelected = selectedIds.indexOf(feat.id);
                  const isHighlighted =
                    highlightedFeatureIndex !== undefined &&
                    idxInSelected === highlightedFeatureIndex;
                  const actionsSummary = formatFeatureActionsByResource(feat.actions, feat.id);

                  return (
                    <label
                      key={feat.id}
                      className="designer-feature-card"
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 12,
                        padding: 14,
                        borderRadius: 10,
                        border: isHighlighted
                          ? "2px solid var(--ws-danger)"
                          : isChecked
                            ? "1px solid var(--ws-accent)"
                            : "1px solid var(--ws-border)",
                        background: isChecked
                          ? "var(--ws-bg-soft)"
                          : "var(--ws-bg-surface)",
                        cursor: canEdit ? "pointer" : "default",
                      }}
                      data-testid={`feature-card-${feat.id}`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={!canEdit}
                        onChange={() => handleToggle(feat)}
                        style={{ marginTop: 3, width: 16, height: 16, flexShrink: 0 }}
                        aria-label={getFeatureLabel(feat.id)}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: 14, color: "var(--ws-text)" }}>
                          {getFeatureLabel(feat.id)}
                        </div>
                        <p
                          style={{
                            margin: "4px 0 6px",
                            fontSize: 12,
                            color: "var(--ws-muted)",
                            lineHeight: 1.45,
                          }}
                        >
                          {getFeatureDescription(feat.id)}
                        </p>
                        {actionsSummary && (
                          <div style={{ fontSize: 11, color: "var(--ws-muted)" }}>
                            <strong>Thao tác:</strong> {actionsSummary}
                          </div>
                        )}
                        {feat.dependencies.length > 0 && (
                          <div style={{ fontSize: 11, color: "var(--ws-muted)", marginTop: 4 }}>
                            <strong>Phụ thuộc:</strong>{" "}
                            {feat.dependencies.map((d: FeatureId) => getFeatureLabel(d)).join(", ")}
                          </div>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Hộp xác nhận khi tắt chức năng đang được thành phần hoặc vai trò sử dụng */}
      <ConfirmDialog
        isOpen={pendingDisableFeature !== null}
        onClose={() => setPendingDisableFeature(null)}
        title={`Tắt chức năng "${pendingDisableFeature ? getFeatureLabel(pendingDisableFeature.id) : ""}"?`}
        description="Chức năng này đang được sử dụng trong bản nháp. Nếu tiếp tục, hệ thống sẽ tắt chức năng và tự động gỡ các quyền liên quan khỏi mọi vai trò; các thành phần sẽ được giữ lại (đánh dấu Chức năng chưa bật) để bạn tự đổi hoặc xóa."
      >
        <div
          style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 13 }}
          data-testid="confirm-disable-feature-body"
        >
          {pendingUsage && pendingUsage.usedComponents.length > 0 && (
            <div>
              <strong>Thành phần đang dùng ({pendingUsage.usedComponents.length}):</strong>
              <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                {pendingUsage.usedComponents.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}
          {pendingUsage && pendingUsage.usedRoles.length > 0 && (
            <div>
              <strong>Quyền vai trò sẽ được tự gỡ ({pendingUsage.usedRoles.length} vai trò):</strong>
              <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                {pendingUsage.usedRoles.map((r, idx) => (
                  <li key={idx}>
                    <strong>{r.roleLabel}:</strong> {r.permLabels.join(", ")}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="modal-actions" style={{ marginTop: 16 }}>
          <button
            type="button"
            className="button secondary"
            onClick={() => setPendingDisableFeature(null)}
          >
            Hủy
          </button>
          <button
            type="button"
            className="button primary"
            style={{ background: "var(--ws-danger)", borderColor: "var(--ws-danger)" }}
            onClick={handleConfirmDisable}
            data-testid="btn-confirm-disable-feature"
          >
            Tắt chức năng và gỡ quyền
          </button>
        </div>
      </ConfirmDialog>
    </div>
  );
}
