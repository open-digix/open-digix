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

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  listAppsAction,
  reconcilePublishAction,
  retireAppAction,
} from "@/lib/app-config/actions";
import {
  groupAppVersions,
  type GroupedAppSummary,
} from "@/lib/app-config/app-list";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { useToast } from "@/components/workspace/Toast";
import { getAppInitials } from "@/lib/app-runtime/initials";
import { appUrlSegment } from "@/lib/app-runtime/app-url";
import { useSurface } from "@/components/workspace/SurfaceProvider";
import { buildSurfaceUrl } from "@/lib/surface";
import WorkspaceLoadingSkeleton from "@/components/workspace/WorkspaceLoadingSkeleton";

export function resolveBuilderAppStatus(statusRaw?: string): {
  code: "draft" | "published" | "failed" | "reconciliation_required";
  label: string;
  badgeClass: string;
  color: string;
} {
  const raw = (statusRaw || "draft").toLowerCase();
  if (raw === "published") {
    return {
      code: "published",
      label: "Đã xuất bản",
      badgeClass: "app-badge published",
      color: "var(--ws-success)",
    };
  }
  if (raw === "failed") {
    return {
      code: "failed",
      label: "Xuất bản lỗi",
      badgeClass: "app-badge failed",
      color: "var(--ws-danger)",
    };
  }
  if (raw === "reconciliation_required" || raw === "publishing") {
    return {
      code: "reconciliation_required",
      label: "Đang đối soát",
      badgeClass: "app-badge reconciling",
      color: "var(--ws-warning)",
    };
  }
  return {
    code: "draft",
    label: "Bản nháp",
    badgeClass: "app-badge draft",
    color: "var(--ws-muted)",
  };
}

function formatStartingPointShort(sp?: string): string {
  if (sp === "erp") return "ERP";
  if (sp === "crm") return "CRM";
  if (sp === "blank") return "Trống";
  return "Tùy chỉnh";
}

function formatUpdatedAtVi(iso?: string): string | null {
  if (!iso) return null;
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return null;
  }
}

export default function BuilderListView() {
  const { appUrl } = useSurface();
  const [apps, setApps] = useState<GroupedAppSummary[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [reconcilingAppId, setReconcilingAppId] = useState<string | null>(null);
  const [appToRetire, setAppToRetire] = useState<GroupedAppSummary | null>(null);
  const [retiringAppId, setRetiringAppId] = useState<string | null>(null);
  const { showToast, ToastContainer } = useToast();

  useEffect(() => {
    document.title = "Thiết kế ứng dụng · DigiX";
  }, []);

  const loadApps = useCallback(async () => {
    try {
      const data = await listAppsAction();
      setApps(groupAppVersions(data));
    } catch (err) {
      console.error("Lỗi tải danh sách ứng dụng:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    listAppsAction()
      .then((data) => {
        if (!isMounted) return;
        setApps(groupAppVersions(data));
      })
      .catch((err) => {
        console.error("Lỗi tải danh sách ứng dụng:", err);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const handleReconcile = async (app: GroupedAppSummary) => {
    if (reconcilingAppId) return;
    setReconcilingAppId(app.appId);
    const targetVersion = app.latestDraft?.version ?? app.latestVersion;
    try {
      const res = await reconcilePublishAction({
        appId: app.appId,
        version: targetVersion,
      });
      if (!res.ok) {
        showToast(res.error || "Không thể đối soát trạng thái xuất bản.");
      } else {
        showToast(
          `Đã đối soát thành công phiên bản v${res.published?.version ?? targetVersion}.`,
        );
        await loadApps();
      }
    } catch {
      showToast("Không thể kết nối máy chủ để đối soát.");
    } finally {
      setReconcilingAppId(null);
    }
  };

  const handleConfirmRetire = async () => {
    if (!appToRetire || retiringAppId) return;
    const target = appToRetire;
    setRetiringAppId(target.appId);
    try {
      const res = await retireAppAction(target.appId);
      if (!res.ok) {
        showToast(res.error || "Không thể loại bỏ ứng dụng.");
      } else {
        setAppToRetire(null);
        showToast(`Đã loại bỏ ứng dụng "${target.name}".`);
        await loadApps();
      }
    } catch {
      showToast("Không thể kết nối máy chủ để loại bỏ ứng dụng.");
    } finally {
      setRetiringAppId(null);
    }
  };

  const filteredApps = apps.filter((app) => {
    if (search.trim()) {
      const q = search.toLowerCase();
      const statusLabel = resolveBuilderAppStatus(app.latestStatus).label.toLowerCase();
      return (
        app.name.toLowerCase().includes(q) ||
        app.appKey.toLowerCase().includes(q) ||
        statusLabel.includes(q)
      );
    }
    return true;
  });

  const completedApps = filteredApps.filter((app) => Boolean(app.published));
  const draftApps = filteredApps.filter((app) => !app.published);

  const renderAppCard = (app: GroupedAppSummary) => {
    const statusInfo = resolveBuilderAppStatus(app.latestStatus);
    const updatedLabel = formatUpdatedAtVi(app.updatedAt);
    const needsReconcile =
      statusInfo.code === "failed" ||
      statusInfo.code === "reconciliation_required";

    return (
      <div
        key={app.appId}
        className="panel app-card"
        data-testid={`builder-app-card-${app.appKey}`}
      >
        <div className="app-card-head">
          <span className="app-icon">{getAppInitials(app.name)}</span>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <span className="badge" style={{ fontSize: 11 }}>
              {formatStartingPointShort(app.startingPoint)}
            </span>
            <span
              className={
                app.published && statusInfo.code === "draft"
                  ? "app-badge published"
                  : statusInfo.badgeClass
              }
              style={{
                color:
                  app.published && statusInfo.code === "draft"
                    ? "var(--ws-success)"
                    : statusInfo.color,
                borderColor:
                  app.published && statusInfo.code === "draft"
                    ? "var(--ws-success)"
                    : statusInfo.color,
              }}
              data-testid={`builder-app-status-${app.appKey}`}
            >
              {app.published && statusInfo.code === "draft"
                ? "Đang hoạt động"
                : statusInfo.label}
            </span>
          </div>
        </div>
        <h3>{app.name}</h3>
        <p style={{ fontSize: 12, color: "var(--ws-muted)", margin: "4px 0 12px" }}>
          {app.published && app.latestDraft && statusInfo.code === "draft"
            ? `Đang chạy v${app.published.version} · có bản nháp v${app.latestDraft.version}`
            : app.published && statusInfo.code !== "published"
              ? `Phiên bản v${app.latestVersion} · Đang chạy v${app.published.version}`
              : `Phiên bản v${app.latestVersion}`}
          {updatedLabel ? ` · Cập nhật ${updatedLabel}` : ""}
        </p>
        <div
          className="app-card-foot"
          style={{ flexWrap: "wrap", gap: 8, justifyContent: "flex-end" }}
        >
          {needsReconcile && (
            <button
              type="button"
              className="button primary"
              onClick={() => void handleReconcile(app)}
              disabled={reconcilingAppId === app.appId}
              data-testid={`btn-reconcile-${app.appKey}`}
            >
              {reconcilingAppId === app.appId
                ? "Đang đối soát..."
                : "Đối soát"}
            </button>
          )}
          {app.published && (
            <a
              href={buildSurfaceUrl(appUrl, `/app/${appUrlSegment(app.appId, app.appKey)}`)}
              className="button primary"
              data-testid={`btn-open-app-${app.appKey}`}
            >
              Mở ứng dụng
            </a>
          )}
          <Link
            href={`/builder/${app.appId}`}
            className="button secondary"
            data-testid={`btn-continue-design-${app.appKey}`}
          >
            <span>Tiếp tục thiết kế</span>
            <svg
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </Link>
          <button
            type="button"
            className="button secondary"
            onClick={() => setAppToRetire(app)}
            disabled={retiringAppId === app.appId}
            data-testid={`btn-retire-app-${app.appKey}`}
            style={{ color: "var(--ws-danger)" }}
          >
            Loại bỏ
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="page apps-page builder-list-page">
      <header className="page-header">
        <div>
          <div className="eyebrow">THIẾT KẾ ỨNG DỤNG</div>
          <h1>Thiết kế ứng dụng</h1>
          <p>
            Quản lý, chỉnh sửa và xuất bản toàn bộ ứng dụng trong doanh nghiệp.
          </p>
        </div>
        <div className="page-header-actions">
          <Link href="/builder/new" className="button primary">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              width="16"
              height="16"
              aria-hidden="true"
            >
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>Tạo ứng dụng mới</span>
          </Link>
        </div>
      </header>

      <div className="app-search-bar" style={{ marginTop: 16 }}>
        <input
          type="text"
          placeholder="Tìm theo tên ứng dụng hoặc trạng thái..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="input search-input"
        />
      </div>

      {loading ? (
        <WorkspaceLoadingSkeleton fullPage={false} label="Danh sách ứng dụng" />
      ) : filteredApps.length === 0 ? (
        <div className="panel empty-state" style={{ padding: 36, textAlign: "center" }}>
          <p style={{ margin: "0 0 16px", color: "var(--ws-text-muted)" }}>
            {search.trim()
              ? "Không tìm thấy ứng dụng nào phù hợp với từ khóa tìm kiếm."
              : "Chưa có ứng dụng nào. Bấm 'Tạo ứng dụng mới' để bắt đầu thiết kế."}
          </p>
          <Link href="/builder/new" className="button primary">
            Tạo ứng dụng mới
          </Link>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 28, marginTop: 20 }}>
          <section data-testid="builder-section-completed">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <h2 style={{ margin: 0, fontSize: 16 }}>
                Bản hoàn thành ({completedApps.length})
              </h2>
            </div>
            {completedApps.length === 0 ? (
              <div className="panel empty-state" style={{ padding: 24, textAlign: "center" }}>
                <p style={{ margin: 0, color: "var(--ws-text-muted)" }}>
                  Chưa có ứng dụng nào ở bản hoàn thành.
                </p>
              </div>
            ) : (
              <div className="app-grid" style={{ gap: 20 }}>
                {completedApps.map(renderAppCard)}
              </div>
            )}
          </section>

          <section data-testid="builder-section-drafts">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <h2 style={{ margin: 0, fontSize: 16 }}>
                Bản nháp ({draftApps.length})
              </h2>
            </div>
            {draftApps.length === 0 ? (
              <div className="panel empty-state" style={{ padding: 24, textAlign: "center" }}>
                <p style={{ margin: 0, color: "var(--ws-text-muted)" }}>
                  Không có bản nháp nào.
                </p>
              </div>
            ) : (
              <div className="app-grid" style={{ gap: 20 }}>
                {draftApps.map(renderAppCard)}
              </div>
            )}
          </section>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(appToRetire)}
        onClose={() => {
          if (!retiringAppId) setAppToRetire(null);
        }}
        title="Loại bỏ ứng dụng"
        description={
          appToRetire
            ? `Bạn có chắc muốn loại bỏ "${appToRetire.name}"?`
            : undefined
        }
      >
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
          <button
            type="button"
            className="button secondary"
            onClick={() => setAppToRetire(null)}
            disabled={Boolean(retiringAppId)}
          >
            Hủy
          </button>
          <button
            type="button"
            className="button primary"
            onClick={() => void handleConfirmRetire()}
            disabled={Boolean(retiringAppId)}
            data-testid="btn-confirm-retire-app"
            style={{ backgroundColor: "var(--ws-danger)", borderColor: "var(--ws-danger)" }}
          >
            {retiringAppId ? "Đang loại bỏ..." : "Xác nhận loại bỏ"}
          </button>
        </div>
      </ConfirmDialog>

      <ToastContainer />
    </div>
  );
}
