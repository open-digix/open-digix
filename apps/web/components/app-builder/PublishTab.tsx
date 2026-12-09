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

import React, { useMemo, useState } from "react";
import { useSurface } from "../workspace/SurfaceProvider";
import { buildSurfaceUrl } from "../../lib/surface";
import type {
  AppDraftDefinitionV25,
  AppVersionStatus,
  CatalogFeature,
  PublishDraftResponse,
  ValidateDraftIssue,
} from "../../lib/app-config/types";
import type { PublishedAppV25 } from "../../lib/app-runtime/types";
import {
  computeDraftDiffV25,
  evaluatePublishChecklist,
  type DiffChangeKind,
} from "../../lib/app-config/diff-v25";
import {
  assignSelfPublisherRoleAction,
  publishDraftAction,
  reconcilePublishAction,
} from "../../lib/app-config/actions";
import type { BuilderTabId } from "../../lib/app-config/issue-messages";
import ConfirmDialog from "../common/ConfirmDialog";

export interface PublishTabProps {
  draft: AppDraftDefinitionV25;
  draftStatus: AppVersionStatus | string;
  lockVersion: number;
  snapshotChecksum: string;
  isDirty: boolean;
  isSaving: boolean;
  isValidating: boolean;
  issues: ValidateDraftIssue[];
  validationValid: boolean | null;
  latestPublishedApp: PublishedAppV25 | null;
  catalogFeatures: CatalogFeature[];
  canEdit: boolean;
  canPublish: boolean;
  isTenantAdmin?: boolean;
  /**
   * Hiện nút "Mở ứng dụng" / "Tạo bản nháp mới" trong khung đã xuất bản.
   * Builder tắt vì header đã có đúng 2 nút này (tránh lặp nút sau khi xuất bản).
   */
  showPublishedActions?: boolean;
  initialMissingPublisherRole?: boolean;
  onPublisherRoleGranted?: () => void;
  isCreatingNewDraft: boolean;
  onRequestSave: () => Promise<boolean>;
  onJumpToTab: (tab: BuilderTabId) => void;
  /** Nhảy tới đúng chỗ cần sửa và viền đỏ (ưu tiên hơn onJumpToTab khi mục có jumpPath). */
  onJumpToTarget?: (path: string, message?: string) => void;
  onPublished: (published: PublishDraftResponse) => void;
  onConflict: (message: string) => void;
  onValidationIssues: (issues: ValidateDraftIssue[]) => void;
  onCreateNewDraft: () => Promise<void>;
}

function generateKey(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatDateTimeVi(iso?: string): string {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function diffBadgeProps(kind: DiffChangeKind): {
  label: string;
  color: string;
} {
  if (kind === "added") {
    return { label: "Thêm", color: "var(--ws-success)" };
  }
  if (kind === "removed") {
    return { label: "Xóa", color: "var(--ws-danger)" };
  }
  return { label: "Sửa", color: "var(--ws-warning)" };
}

export default function PublishTab({
  draft,
  draftStatus,
  lockVersion,
  snapshotChecksum,
  isDirty,
  isSaving,
  isValidating,
  issues,
  validationValid,
  latestPublishedApp,
  catalogFeatures,
  canEdit,
  canPublish,
  isTenantAdmin = false,
  showPublishedActions = true,
  initialMissingPublisherRole = false,
  onPublisherRoleGranted,
  isCreatingNewDraft,
  onRequestSave,
  onJumpToTab,
  onJumpToTarget,
  onPublished,
  onConflict,
  onValidationIssues,
  onCreateNewDraft,
}: PublishTabProps) {
  const { appUrl } = useSurface();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [grantConfirmOpen, setGrantConfirmOpen] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isReconciling, setIsReconciling] = useState(false);
  const [isGrantingPublisher, setIsGrantingPublisher] = useState(false);
  const [missingPublisherRole, setMissingPublisherRole] = useState<boolean>(
    initialMissingPublisherRole,
  );
  const [grantSuccessMessage, setGrantSuccessMessage] = useState<string | null>(
    null,
  );
  const [grantError, setGrantError] = useState<string | null>(null);
  const [publishResult, setPublishResult] = useState<PublishDraftResponse | null>(
    null,
  );
  const [publishError, setPublishError] = useState<string | null>(null);
  const [needsReconcile, setNeedsReconcile] = useState<boolean>(
    draftStatus === "failed" || draftStatus === "reconciliation_required",
  );
  // Giữ cùng một Idempotency-Key cho đến khi checksum / lockVersion đổi
  const [idempotencyState, setIdempotencyState] = useState<{
    token: string;
    key: string;
  } | null>(null);

  const checklist = useMemo(
    () =>
      evaluatePublishChecklist({
        draft,
        isDirty,
        issues,
        validationValid,
      }),
    [draft, isDirty, issues, validationValid],
  );

  const diff = useMemo(
    () => computeDraftDiffV25(draft, latestPublishedApp, catalogFeatures),
    [draft, latestPublishedApp, catalogFeatures],
  );

  const isAlreadyPublished = draftStatus === "published";
  const showReconcileUI =
    needsReconcile ||
    draftStatus === "failed" ||
    draftStatus === "reconciliation_required";

  const getOrCreatePublishKey = (): string => {
    const token = `${draft.appId}:${draft.version}:${lockVersion}:${snapshotChecksum}`;
    if (idempotencyState && idempotencyState.token === token) {
      return idempotencyState.key;
    }
    const nextKey = generateKey("publish");
    setIdempotencyState({ token, key: nextKey });
    return nextKey;
  };

  const handleConfirmPublish = async () => {
    if (!canPublish || isPublishing || !checklist.ready) return;
    setConfirmOpen(false);
    setIsPublishing(true);
    setPublishError(null);

    const idempotencyKey = getOrCreatePublishKey();

    try {
      const res = await publishDraftAction({
        appId: draft.appId,
        version: draft.version,
        expectedChecksum: snapshotChecksum,
        lockVersion,
        idempotencyKey,
      });

      if (!res.ok) {
        if (res.status === 403 || res.kind === "forbidden") {
          if (isTenantAdmin) {
            setMissingPublisherRole(true);
            setGrantError(null);
            setGrantSuccessMessage(null);
          }
          setPublishError(res.error || "Bạn không có quyền xuất bản ứng dụng này.");
          return;
        }
        if (res.status === 409 || res.kind === "conflict") {
          const msg =
            res.error ||
            "Bản nháp đã bị thay đổi ở nơi khác. Vui lòng tải lại trước khi xuất bản.";
          setPublishError(msg);
          onConflict(msg);
          return;
        }
        if (res.status === 422 && res.issues && res.issues.length > 0) {
          setPublishError(
            res.error ||
              "Bản nháp còn lỗi cấu hình, chưa thể xuất bản. Vui lòng sửa các lỗi bên dưới.",
          );
          onValidationIssues(res.issues);
          return;
        }
        if (res.needsReconcile) {
          setNeedsReconcile(true);
          setPublishError(
            res.error ||
              "Chưa xác nhận được kết quả xuất bản. Vui lòng bấm Đối soát để kiểm tra và hoàn tất.",
          );
          return;
        }
        setPublishError(res.error || "Không thể xuất bản ứng dụng.");
        return;
      }

      if (res.published) {
        setNeedsReconcile(false);
        setPublishResult(res.published);
        setIdempotencyState(null);
        onPublished(res.published);
      }
    } catch {
      setNeedsReconcile(true);
      setPublishError(
        "Chưa xác nhận được kết quả xuất bản. Vui lòng bấm Đối soát để kiểm tra và hoàn tất.",
      );
    } finally {
      setIsPublishing(false);
    }
  };

  const handleReconcile = async () => {
    if (!canPublish || isReconciling) return;
    setIsReconciling(true);
    setPublishError(null);

    try {
      const res = await reconcilePublishAction({
        appId: draft.appId,
        version: draft.version,
        idempotencyKey: generateKey("reconcile"),
      });

      if (!res.ok) {
        setPublishError(
          res.error || "Không thể đối soát trạng thái xuất bản. Vui lòng thử lại.",
        );
        return;
      }

      if (res.published) {
        setNeedsReconcile(false);
        setPublishResult(res.published);
        setIdempotencyState(null);
        onPublished(res.published);
      }
    } catch {
      setPublishError("Không thể kết nối máy chủ để đối soát xuất bản.");
    } finally {
      setIsReconciling(false);
    }
  };

  const handleConfirmGrantPublisher = async () => {
    if (!isTenantAdmin || isGrantingPublisher) return;
    setGrantConfirmOpen(false);
    setIsGrantingPublisher(true);
    setGrantError(null);
    setGrantSuccessMessage(null);

    try {
      const res = await assignSelfPublisherRoleAction(draft.appId);
      if (!res.ok) {
        setGrantError(
          res.error || "Không thể cấp vai trò Người xuất bản. Vui lòng thử lại sau.",
        );
        return;
      }
      setMissingPublisherRole(false);
      onPublisherRoleGranted?.();
      setPublishError(null);
      setGrantSuccessMessage(
        "Đã cấp vai trò Người xuất bản cho bạn ở ứng dụng này. Bạn có thể bấm Xuất bản ngay bây giờ.",
      );
    } catch {
      setGrantError("Không thể cấp vai trò Người xuất bản. Vui lòng thử lại sau.");
    } finally {
      setIsGrantingPublisher(false);
    }
  };

  return (
    <div
      data-testid="publish-tab"
      style={{ display: "flex", flexDirection: "column", gap: 18 }}
    >
      {/* Trạng thái sau khi xuất bản thành công */}
      {(publishResult || isAlreadyPublished) && (
        <div
          className="panel"
          style={{
            padding: 18,
            border: "1px solid var(--ws-success)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
          role="status"
          data-testid="publish-success-banner"
        >
          <div>
            <strong style={{ color: "var(--ws-success)", fontSize: 15 }}>
              {publishResult
                ? `Đã xuất bản phiên bản ${publishResult.version} lúc ${formatDateTimeVi(publishResult.publishedAt)}`
                : `Phiên bản ${draft.version} đã xuất bản`}
            </strong>
            <p
              style={{
                margin: "4px 0 0",
                fontSize: 13,
                color: "var(--ws-muted)",
              }}
            >
              Ứng dụng đang chạy bản v{publishResult?.version ?? draft.version}.
            </p>
          </div>
          {showPublishedActions && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <a
              href={buildSurfaceUrl(appUrl, `/app/${draft.appId}`)}
              className="button primary"
              data-testid="btn-open-published-app"
            >
              Mở ứng dụng
            </a>
            {canEdit && (
              <button
                type="button"
                className="button secondary"
                onClick={onCreateNewDraft}
                disabled={isCreatingNewDraft}
                data-testid="btn-create-new-draft-from-publish"
              >
                {isCreatingNewDraft
                  ? "Đang tạo bản nháp..."
                  : "Tạo bản nháp mới để sửa"}
              </button>
            )}
          </div>}
        </div>
      )}

      {/* Trạng thái chưa xác nhận / cần đối soát */}
      {showReconcileUI && !isAlreadyPublished && (
        <div
          className="panel"
          style={{
            padding: 18,
            border: "1px solid var(--ws-warning)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
          role="alert"
          data-testid="publish-reconcile-banner"
        >
          <div>
            <strong style={{ color: "var(--ws-warning)", fontSize: 15 }}>
              Chưa xác nhận được kết quả xuất bản
            </strong>
            <p
              style={{
                margin: "4px 0 0",
                fontSize: 13,
                color: "var(--ws-muted)",
              }}
            >
              Hệ thống không nhận được phản hồi xác nhận từ máy chủ. Bấm &quot;Đối soát&quot; để đồng bộ trạng thái xuất bản mà không tạo bản trùng.
            </p>
          </div>
          {canPublish && (
            <button
              type="button"
              className="button primary"
              onClick={handleReconcile}
              disabled={isReconciling}
              data-testid="btn-reconcile-publish"
            >
              {isReconciling ? "Đang đối soát..." : "Đối soát"}
            </button>
          )}
        </div>
      )}

      {/* Hộp thông tin tự cấp vai trò Người xuất bản cho tenant_admin */}
      {isTenantAdmin && missingPublisherRole && (
        <div
          className="panel"
          style={{
            padding: 18,
            border: "1px solid var(--ws-warning)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
          role="status"
          data-testid="tenant-admin-grant-publisher-box"
        >
          <div>
            <strong style={{ fontSize: 14 }}>
              Bạn là quản trị doanh nghiệp nhưng chưa có vai trò Người xuất bản ở ứng dụng này
            </strong>
            <p
              style={{
                margin: "4px 0 0",
                fontSize: 13,
                color: "var(--ws-muted)",
              }}
            >
              Hệ thống tách riêng quyền thiết kế và quyền xuất bản theo từng ứng dụng. Bạn có thể tự cấp vai trò Người xuất bản để tiếp tục phát hành.
            </p>
          </div>
          <button
            type="button"
            className="button primary"
            onClick={() => setGrantConfirmOpen(true)}
            disabled={isGrantingPublisher}
            data-testid="btn-grant-self-publisher"
          >
            {isGrantingPublisher
              ? "Đang cấp vai trò..."
              : "Cấp vai trò Người xuất bản cho tôi"}
          </button>
        </div>
      )}

      {/* Thông báo cấp vai trò thành công / lỗi */}
      {grantSuccessMessage && (
        <div
          className="info-banner"
          role="status"
          style={{ borderColor: "var(--ws-success)" }}
          data-testid="grant-publisher-success-banner"
        >
          <span style={{ color: "var(--ws-success)" }}>{grantSuccessMessage}</span>
        </div>
      )}
      {grantError && (
        <div
          className="info-banner"
          role="alert"
          style={{ borderColor: "var(--ws-danger)" }}
          data-testid="grant-publisher-error-banner"
        >
          <span style={{ color: "var(--ws-danger)" }}>{grantError}</span>
        </div>
      )}

      {/* Lỗi xuất bản */}
      {publishError && !(isTenantAdmin && missingPublisherRole) && (
        <div
          className="info-banner"
          role="alert"
          style={{ borderColor: "var(--ws-danger)" }}
          data-testid="publish-error-banner"
        >
          <span style={{ color: "var(--ws-danger)" }}>{publishError}</span>
        </div>
      )}

      {/* 1. Danh sách điều kiện trước khi xuất bản */}
      {!isAlreadyPublished && (
        <section className="panel" style={{ padding: 18 }} data-testid="publish-checklist">
          <h2 style={{ margin: "0 0 6px", fontSize: 16 }}>
            Điều kiện trước khi xuất bản
          </h2>
          <p style={{ margin: "0 0 14px", fontSize: 13, color: "var(--ws-muted)" }}>
            Ứng dụng cần đáp ứng đủ các tiêu chuẩn cấu hình dưới đây trước khi đưa vào vận hành.
          </p>
          <ul
            style={{
              listStyle: "none",
              padding: 0,
              margin: 0,
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            {checklist.items.map((item) => (
              <li
                key={item.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 10,
                  padding: "10px 12px",
                  borderRadius: 8,
                  border: "1px solid var(--ws-border)",
                  background: "var(--ws-bg-surface-2)",
                }}
                data-testid={`checklist-item-${item.id}`}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span
                      className="badge"
                      style={{
                        fontSize: 11,
                        color: item.passed
                          ? "var(--ws-success)"
                          : "var(--ws-danger)",
                        borderColor: item.passed
                          ? "var(--ws-success)"
                          : "var(--ws-danger)",
                      }}
                    >
                      {item.passed ? "Đạt" : "Thiếu"}
                    </span>
                    <span style={{ fontWeight: 600, fontSize: 13 }}>
                      {item.label}
                    </span>
                  </div>
                  {!item.passed && item.reason && (
                    <div
                      style={{
                        marginTop: 4,
                        marginLeft: 26,
                        fontSize: 12,
                        color: "var(--ws-danger)",
                      }}
                    >
                      {item.reason}
                    </div>
                  )}
                </div>
                {!item.passed && item.jumpTab && (
                  <button
                    type="button"
                    className="button secondary"
                    style={{ fontSize: 12, padding: "4px 10px", height: "auto" }}
                    onClick={() =>
                      item.jumpPath && onJumpToTarget
                        ? onJumpToTarget(item.jumpPath, item.reason)
                        : onJumpToTab(item.jumpTab!)
                    }
                  >
                    Đi tới sửa
                  </button>
                )}
                {!item.passed && item.id === "saved" && canEdit && (
                  <button
                    type="button"
                    className="button secondary"
                    style={{ fontSize: 12, padding: "4px 10px", height: "auto" }}
                    onClick={() => void onRequestSave()}
                    disabled={isSaving}
                  >
                    {isSaving ? "Đang lưu..." : "Lưu bản nháp"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 2. Khác biệt so với phiên bản đã xuất bản gần nhất */}
      <section className="panel" style={{ padding: 18 }} data-testid="publish-diff-section">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 8,
            marginBottom: 10,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 16 }}>
            Khác biệt so với phiên bản đang chạy
          </h2>
          {!diff.isFirstPublish && (
            <span className="badge" style={{ fontSize: 12 }}>
              So với v{diff.baseVersion} · {diff.totalChanges} thay đổi
            </span>
          )}
        </div>

        {diff.isFirstPublish ? (
          <div
            className="info-banner"
            role="status"
            data-testid="first-publish-notice"
          >
            <strong>Đây là lần xuất bản đầu tiên.</strong> Toàn bộ{" "}
            {draft.features.length} chức năng, {draft.pages.length} trang và{" "}
            {draft.roles.length} vai trò sẽ được phát hành thành phiên bản v
            {draft.version}.
          </div>
        ) : diff.totalChanges === 0 ? (
          <div className="info-banner" role="status" data-testid="no-diff-notice">
            Không có thay đổi cấu hình nào so với phiên bản đã xuất bản v
            {diff.baseVersion}.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {diff.groups.map((group) => (
              <div key={group.id} data-testid={`diff-group-${group.id}`}>
                <h3
                  style={{
                    margin: "0 0 8px",
                    fontSize: 13,
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                    color: "var(--ws-muted)",
                  }}
                >
                  {group.title} ({group.entries.length})
                </h3>
                <ul
                  style={{
                    listStyle: "none",
                    padding: 0,
                    margin: 0,
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  {group.entries.map((entry, idx) => {
                    const badge = diffBadgeProps(entry.kind);
                    return (
                      <li
                        key={`${group.id}-${idx}`}
                        style={{
                          padding: "8px 12px",
                          borderRadius: 8,
                          border: "1px solid var(--ws-border)",
                          background: "var(--ws-bg-surface-2)",
                          fontSize: 13,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            flexWrap: "wrap",
                          }}
                        >
                          <span
                            className="badge"
                            style={{
                              fontSize: 11,
                              color: badge.color,
                              borderColor: badge.color,
                            }}
                          >
                            {badge.label}
                          </span>
                          <span style={{ fontWeight: 600 }}>{entry.label}</span>
                        </div>
                        {entry.detail && (
                          <div
                            style={{
                              marginTop: 4,
                              fontSize: 12,
                              color: "var(--ws-muted)",
                            }}
                          >
                            {entry.detail}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Khu vực hành động Xuất bản */}
      {!isAlreadyPublished && (
        <section className="panel" style={{ padding: 18 }}>
          <h2 style={{ margin: "0 0 8px", fontSize: 16 }}>
            Phát hành phiên bản v{draft.version}
          </h2>

          {!canPublish ? (
            <div
              className="info-banner"
              role="status"
              data-testid="publish-forbidden-notice"
            >
              Bạn không có quyền xuất bản ứng dụng này. Vui lòng nhờ quản trị doanh nghiệp cấp vai trò Người xuất bản cho bạn ở ứng dụng này.
            </div>
          ) : (
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="button primary"
                  disabled={!checklist.ready || isPublishing || isSaving || isValidating}
                  onClick={() => setConfirmOpen(true)}
                  data-testid="btn-publish-draft"
                >
                  {isPublishing
                    ? "Đang xuất bản..."
                    : `Xuất bản phiên bản ${draft.version}`}
                </button>
              </div>

              {!checklist.ready && checklist.blockingReasons.length > 0 && (
                <div
                  style={{
                    marginTop: 10,
                    fontSize: 12,
                    color: "var(--ws-danger)",
                  }}
                  data-testid="publish-disabled-reasons"
                >
                  <strong>Chưa thể xuất bản vì:</strong>
                  <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                    {checklist.blockingReasons.map((reason, idx) => (
                      <li key={idx}>{reason}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Hộp thoại xác nhận xuất bản */}
      <ConfirmDialog
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={`Xác nhận xuất bản phiên bản ${draft.version}`}
        description={`Ứng dụng "${draft.name}" sẽ được phát hành cho người dùng cuối với cấu hình đã kiểm tra.`}
      >
        <div
          style={{
            marginBottom: 16,
            padding: 12,
            borderRadius: 8,
            border: "1px solid var(--ws-border)",
            background: "var(--ws-bg-surface-2)",
            fontSize: 13,
          }}
        >
          {diff.isFirstPublish ? (
            <div>
              <strong>Đây là lần xuất bản đầu tiên</strong>: {draft.features.length} chức năng,{" "}
              {draft.pages.length} trang, {draft.roles.length} vai trò.
            </div>
          ) : diff.totalChanges === 0 ? (
            <div>Không có thay đổi cấu hình so với phiên bản v{diff.baseVersion}.</div>
          ) : (
            <div>
              <strong>Tóm tắt {diff.totalChanges} thay đổi so với v{diff.baseVersion}:</strong>
              <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                {diff.groups.map((g) => (
                  <li key={g.id}>
                    {g.title}: {g.entries.length} mục thay đổi
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button
            type="button"
            className="button secondary"
            onClick={() => setConfirmOpen(false)}
          >
            Hủy
          </button>
          <button
            type="button"
            className="button primary"
            onClick={handleConfirmPublish}
            disabled={isPublishing}
            data-testid="btn-confirm-publish"
          >
            {isPublishing ? "Đang xuất bản..." : "Xác nhận xuất bản"}
          </button>
        </div>
      </ConfirmDialog>

      {/* Hộp thoại xác nhận tự cấp vai trò Người xuất bản */}
      <ConfirmDialog
        isOpen={grantConfirmOpen}
        onClose={() => setGrantConfirmOpen(false)}
        title="Xác nhận cấp vai trò Người xuất bản"
        description={`Hệ thống sẽ gán vai trò Người xuất bản cho tài khoản của bạn trên ứng dụng "${draft.name}" để bạn có thể thực hiện xuất bản.`}
      >
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button
            type="button"
            className="button secondary"
            onClick={() => setGrantConfirmOpen(false)}
          >
            Hủy
          </button>
          <button
            type="button"
            className="button primary"
            onClick={handleConfirmGrantPublisher}
            disabled={isGrantingPublisher}
            data-testid="btn-confirm-grant-publisher"
          >
            {isGrantingPublisher ? "Đang cấp vai trò..." : "Xác nhận cấp vai trò"}
          </button>
        </div>
      </ConfirmDialog>
    </div>
  );
}
