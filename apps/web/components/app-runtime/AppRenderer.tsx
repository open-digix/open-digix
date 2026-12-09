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

import React, { useMemo, useState, useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import type { PublishedAppV25, DataSource } from "@/lib/app-runtime/types";
import type { ListIncomingSharesResult } from "@/lib/app-sharing/types";
import { normalizeApp } from "@/lib/app-runtime/normalize";
import {
  isPageVisible,
  resolveVisibleComponents,
} from "@/lib/app-runtime/visibility";
import { getRoleLabel } from "@/lib/tenant/types";
import SingleLayout from "./layouts/SingleLayout";
import TwoColumnsLayout from "./layouts/TwoColumnsLayout";
import HpdiOverviewLayout, {
  type HpdiZone,
} from "./layouts/HpdiOverviewLayout";
import { RUNTIME_ACCESS_ROLE_ID } from "../../lib/app-runtime/permissions";
import { composeOverview, ensureOverviewPage } from "@/lib/app-runtime/overview/compose";
import RecordDetailView from "./RecordDetailView";
import SharedDataSection from "./SharedDataSection";

export const SHARED_DATA_TAB_ID = "du-lieu-chia-se";

export interface AppRendererProps {
  app: PublishedAppV25;
  roleId?: string;
  dataSource: DataSource;
  viewport?: "1280" | "375";
  activePageId?: string;
  recordId?: string;
  onPageChange?: (pageId: string) => void;
  showMockBanner?: boolean;
  readOnlyPreview?: boolean;
  currentMembershipId?: string;
  userRoles?: string[];
  initialIncomingShares?: ListIncomingSharesResult;
  /** Khi chạy API thật, server B11 đã lọc trang & thành phần -> bỏ lọc lại ở client */
  skipClientRoleFilter?: boolean;
  aiEnabled?: boolean;
  /** Ứng dụng thật đã có sidebar để chọn trang -> ẩn thanh tab trùng lặp. */
  hidePageTabs?: boolean;
  /** Thẻ góp thêm vào các vùng H/P/D/I của trang Tổng quan (vd. Nhân sự). */
  overviewZoneAddons?: Partial<Record<HpdiZone, React.ReactNode>>;
  /**
   * Cờ Chấm công do server đọc (process.env không có ở client). Phải truyền từ
   * server xuống; nếu tự đọc env trong component client thì lúc render trên
   * server và lúc hydrate trên trình duyệt ra hai kết quả khác nhau (lỗi hydration).
   * Mặc định true: bản xem trước Builder chỉ có hr.attendance khi catalog đã bật.
   */
  attendanceEnabled?: boolean;
}

export default function AppRenderer({
  app,
  roleId,
  dataSource,
  viewport = "1280",
  activePageId: controlledPageId,
  recordId,
  onPageChange,
  showMockBanner,
  readOnlyPreview = false,
  currentMembershipId,
  userRoles,
  initialIncomingShares,
  skipClientRoleFilter = false,
  aiEnabled = true,
  hidePageTabs = false,
  overviewZoneAddons,
  attendanceEnabled = true,
}: AppRendererProps) {
  const normalizedApp = useMemo(
    () => normalizeApp(ensureOverviewPage(app)),
    [app],
  );

  // Tìm role hiện tại
  const currentRole = useMemo(() => {
    if (!roleId) return undefined;
    return (normalizedApp.roles || []).find((r) => r.id === roleId);
  }, [normalizedApp.roles, roleId]);

  const effectiveOverviewPermissions = useMemo(() => {
    if (readOnlyPreview && currentRole) {
      return currentRole.permissions ?? [];
    }
    if (Array.isArray(normalizedApp.effectivePermissions)) {
      return normalizedApp.effectivePermissions;
    }
    if (currentRole) {
      return currentRole.permissions ?? [];
    }
    return (normalizedApp.roles || []).flatMap((r) => r.permissions ?? []);
  }, [currentRole, normalizedApp.effectivePermissions, normalizedApp.roles, readOnlyPreview]);

  const composedOverview = useMemo(
    () =>
      composeOverview(normalizedApp, effectiveOverviewPermissions, {
        aiEnabled,
        attendanceEnabled,
      }),
    [normalizedApp, effectiveOverviewPermissions, aiEnabled, attendanceEnabled],
  );

  // Các trang được phép hiển thị trên menu (API B11 đã lọc sẵn)
  const visiblePages = useMemo(() => {
    if (skipClientRoleFilter) return normalizedApp.pages;
    return normalizedApp.pages.filter((p) =>
      isPageVisible(p, normalizedApp, roleId),
    );
  }, [normalizedApp, roleId, skipClientRoleFilter]);

  const searchParams = useSearchParams();
  const router = useRouter();
  const urlTab = searchParams?.get("tab") || searchParams?.get("page");

  // Trang đang được chọn (tự động đồng bộ lại khi controlledPageId đổi do Back/Forward)
  const [pageSelection, setPageSelection] = useState<{
    sourceControlled?: string;
    pageId: string;
  }>({ sourceControlled: controlledPageId, pageId: "" });
  const internalPageId =
    pageSelection.sourceControlled === controlledPageId
      ? pageSelection.pageId
      : "";
  const [actionCompletedVersion, setActionCompletedVersion] = useState(0);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const handleActionCompleted = () => setActionCompletedVersion((v) => v + 1);

  const tabsNavRef = React.useRef<HTMLDivElement | null>(null);
  const [indicatorStyle, setIndicatorStyle] = useState({ left: 0, width: 0 });

  const showSharedDataTab = Boolean(
    !readOnlyPreview &&
    initialIncomingShares &&
    initialIncomingShares.items.length > 0,
  );
  const isSharedDataTab = Boolean(
    showSharedDataTab &&
    (internalPageId === SHARED_DATA_TAB_ID ||
      (!internalPageId &&
        (urlTab === SHARED_DATA_TAB_ID ||
          controlledPageId === SHARED_DATA_TAB_ID))),
  );

  const activePage = useMemo(() => {
    if (isSharedDataTab) return undefined;
    if (internalPageId) {
      const match = visiblePages.find((p) => p.id === internalPageId);
      if (match) return match;
    }
    if (urlTab) {
      const match = visiblePages.find((p) => p.id === urlTab);
      if (match) return match;
    }
    if (controlledPageId) {
      const match = visiblePages.find((p) => p.id === controlledPageId);
      if (match) return match;
    }
    return visiblePages[0];
  }, [isSharedDataTab, visiblePages, internalPageId, urlTab, controlledPageId]);

  // Các component được phép hiển thị trên trang đang chọn
  const visibleComponents = useMemo(() => {
    if (!activePage) return [];
    if (skipClientRoleFilter) return activePage.components;
    return resolveVisibleComponents(
      activePage,
      normalizedApp,
      currentRole,
      roleId,
    );
  }, [activePage, normalizedApp, currentRole, roleId, skipClientRoleFilter]);

  const handleSelectPage = (pageId: string) => {
    const target = visiblePages.find((p) => p.id === pageId);
    setPageSelection({ sourceControlled: controlledPageId, pageId });
    onPageChange?.(pageId);
    if (!readOnlyPreview) {
      if (pageId === SHARED_DATA_TAB_ID) {
        router.push(`/app/${normalizedApp.appId}/${SHARED_DATA_TAB_ID}`);
        return;
      }
      const slug = target?.path || pageId;
      router.push(`/app/${normalizedApp.appId}/${slug}`);
    }
  };

  const handleConfirmResetMock = () => {
    if (typeof dataSource.resetData === "function") {
      dataSource.resetData();
    }
    setShowResetModal(false);
    setResetNotice("Đã đặt lại dữ liệu mẫu về trạng thái ban đầu.");
    setActionCompletedVersion((v) => v + 1);
    if (recordId && activePage) {
      router.push(`/app/${normalizedApp.appId}/${activePage.id}`);
    }
  };

  useEffect(() => {
    const el = tabsNavRef.current;
    if (!el) return;
    const activeTab = el.querySelector(".tab.active") as HTMLElement | null;
    if (activeTab) {
      setIndicatorStyle({
        left: activeTab.offsetLeft,
        width: activeTab.offsetWidth,
      });
    }
  }, [activePage?.id, isSharedDataTab, visiblePages]);

  const isMock =
    showMockBanner !== undefined ? showMockBanner : dataSource.isMock;

  return (
    <div
      className={`app-runtime-root ${viewport === "375" ? "max-w-[375px]" : ""}`}
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        maxWidth: viewport === "375" ? "375px" : "100%",
        margin: "0 auto",
      }}
      data-testid="app-renderer-root"
      data-viewport={viewport}
    >
      {/* Banner XEM TRƯỚC hoặc MẪU THỬ */}
      {readOnlyPreview ? (
        <div
          role="status"
          aria-label="Thông báo chế độ xem trước"
          className="info-banner"
          style={{
            marginBottom: 16,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
          }}
          data-testid="preview-readonly-banner"
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <strong>XEM TRƯỚC – dữ liệu thử, chỉ xem</strong>
          </div>
        </div>
      ) : (
        isMock && (
          <div
            role="status"
            aria-label="Thông báo chế độ mẫu thử"
            className="info-banner"
            style={{
              marginBottom: 16,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 10,
            }}
            data-testid="mock-preview-banner"
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                style={{ flexShrink: 0 }}
              >
                <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
              <strong style={{ whiteSpace: "nowrap", flexShrink: 0 }}>
                MẪU THỬ
              </strong>
              <span>
                – Dữ liệu mẫu chỉ giữ trong phiên này, thao tác không ghi vào cơ
                sở dữ liệu thật.
              </span>
            </div>
            {typeof dataSource.resetData === "function" && (
              <button
                type="button"
                onClick={() => {
                  setResetNotice(null);
                  setShowResetModal(true);
                }}
                className="button secondary"
                style={{
                  padding: "5px 12px",
                  fontSize: 12,
                  height: "auto",
                  whiteSpace: "nowrap",
                }}
                data-testid="btn-reset-mock-data"
              >
                Đặt lại dữ liệu mẫu
              </button>
            )}
          </div>
        )
      )}

      {resetNotice && (
        <div
          role="status"
          className="info-banner"
          style={{ marginBottom: 16 }}
          data-testid="mock-reset-notice"
        >
          {resetNotice}
        </div>
      )}

      {/* Modal xác nhận đặt lại dữ liệu mẫu */}
      {showResetModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-mock-modal-title"
          data-testid="reset-mock-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowResetModal(false);
          }}
        >
          <div className="modal">
            <div className="modal-head">
              <div>
                <h2 id="reset-mock-modal-title">Đặt lại dữ liệu mẫu</h2>
                <p>Khôi phục toàn bộ dữ liệu mô phỏng của ứng dụng này</p>
              </div>
              <button
                type="button"
                className="modal-close"
                aria-label="Đóng hộp thoại"
                onClick={() => setShowResetModal(false)}
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <p
                style={{
                  margin: 0,
                  fontSize: 13,
                  lineHeight: 1.6,
                  color: "var(--ws-text)",
                }}
              >
                Thao tác này sẽ xóa toàn bộ thay đổi bạn đã thực hiện trong
                phiên này và đưa dữ liệu mẫu về trạng thái ban đầu. Bạn có chắc
                chắn muốn tiếp tục?
              </p>
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="button secondary"
                onClick={() => setShowResetModal(false)}
              >
                Hủy
              </button>
              <button
                type="button"
                className="button primary"
                onClick={handleConfirmResetMock}
                data-testid="btn-confirm-reset-mock"
              >
                Xác nhận đặt lại
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header ứng dụng & Tabs chuyển trang */}
      <header className="page-header app-runtime-header">
        <div>
          <div className="eyebrow">
            {normalizedApp.features.length > 0 &&
            normalizedApp.features.every((feature) => feature.id.startsWith("hr."))
              ? "NHÂN SỰ"
              : "ỨNG DỤNG"}
          </div>
          <h1>{normalizedApp.name}</h1>
          <p>Các trang và dữ liệu được cấp quyền trong ứng dụng này.</p>
        </div>
        <div className="page-header-actions" aria-label="Thông tin ứng dụng">
          {hidePageTabs && showSharedDataTab && (
            <button
              type="button"
              className={`button ${isSharedDataTab ? "primary" : "secondary"}`}
              aria-current={isSharedDataTab ? "page" : undefined}
              onClick={() => handleSelectPage(SHARED_DATA_TAB_ID)}
              data-testid="tab-shared-data"
            >
              Dữ liệu được chia sẻ
            </button>
          )}
          {roleId && roleId !== RUNTIME_ACCESS_ROLE_ID && roleId !== "runtime-effective-access" && (
            <span
              className="badge"
              style={{
                fontSize: 11,
                background: "var(--ws-bg-soft)",
                color: "var(--ws-accent)",
                border: "1px solid var(--ws-border)",
              }}
            >
              Vai trò: {getRoleLabel(roleId)}
            </span>
          )}
          <span
            className="badge"
            style={{
              fontSize: 11,
              background: "var(--ws-bg-surface-2)",
              color: "var(--ws-text-muted)",
              border: "1px solid var(--ws-border)",
            }}
          >
            v{normalizedApp.version}
          </span>
        </div>

      </header>

      {/* Thanh tab trang của hệ thống */}
      {!hidePageTabs && (visiblePages.length > 0 || showSharedDataTab) && (
        <div
          ref={tabsNavRef}
          role="tablist"
          aria-label="Menu các trang trong ứng dụng"
          className="tabs app-runtime-tabs"
          style={{ borderBottom: "none", margin: 0, position: "relative" }}
        >
          {visiblePages.map((page) => {
            const isActive = !isSharedDataTab && activePage?.id === page.id;
            return (
              <button
                key={page.id}
                type="button"
                role="tab"
                id={`tab-${page.id}`}
                aria-selected={isActive}
                aria-current={isActive ? "page" : undefined}
                aria-controls={`panel-${page.id}`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => handleSelectPage(page.id)}
                className={`tab ${isActive ? "active" : ""}`}
              >
                {page.label}
              </button>
            );
          })}
          {showSharedDataTab && (
            <button
              type="button"
              role="tab"
              id="tab-shared-data"
              aria-selected={isSharedDataTab}
              aria-current={isSharedDataTab ? "page" : undefined}
              aria-controls="panel-shared-data"
              tabIndex={isSharedDataTab ? 0 : -1}
              onClick={() => handleSelectPage(SHARED_DATA_TAB_ID)}
              className={`tab ${isSharedDataTab ? "active" : ""}`}
              data-testid="tab-shared-data"
            >
              Dữ liệu được chia sẻ
            </button>
          )}
          <span
            className="tab-sliding-indicator"
            style={{
              left: indicatorStyle.left,
              width: indicatorStyle.width,
              opacity: indicatorStyle.width > 0 ? 1 : 0,
            }}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Vùng nội dung trang */}
      <main
        key={
          isSharedDataTab
            ? "shared-data"
            : recordId
              ? `detail-${recordId}`
              : activePage
                ? `page-${activePage.id}`
                : "empty"
        }
        id={
          isSharedDataTab
            ? "panel-shared-data"
            : activePage
              ? `panel-${activePage.id}`
              : undefined
        }
        role={hidePageTabs ? undefined : "tabpanel"}
        aria-labelledby={
          hidePageTabs
            ? undefined
            : isSharedDataTab
            ? "tab-shared-data"
            : activePage
              ? `tab-${activePage.id}`
              : undefined
        }
        className={`app-runtime-main ws-app-page-transition${readOnlyPreview ? " preview-readonly-body" : ""}`}
        style={{ flex: 1, width: "100%" }}
      >
        {isSharedDataTab ? (
          <SharedDataSection targetAppId={normalizedApp.appId} />
        ) : !activePage ? (
          <div className="panel" style={{ padding: 48, textAlign: "center" }}>
            <p style={{ margin: 0, color: "var(--ws-muted)", fontSize: 14 }}>
              Không có trang nào phù hợp với vai trò hiện tại.
            </p>
            {userRoles?.includes("tenant_admin") && (
              <p style={{ margin: "10px 0 0", color: "var(--ws-muted)", fontSize: 13 }}>
                Vào <strong>Thiết kế ứng dụng → Thành viên</strong> để gán vai trò phù hợp.
              </p>
            )}
          </div>
        ) : recordId ? (
          <RecordDetailView
            key={`${recordId}-${actionCompletedVersion}`}
            appId={normalizedApp.appId}
            pageId={activePage.path || activePage.id}
            recordId={recordId}
            resource={
              (searchParams?.get("resource") as string) ||
              activePage.components.find((c) => c.resource)?.resource ||
              "customers"
            }
            featureId={
              activePage.components.find((c) => c.featureId)?.featureId
            }
            dataSource={dataSource}
            currentRole={currentRole}
            currentMembershipId={currentMembershipId}
            userRoles={userRoles}
            aiEnabled={aiEnabled}
            receiptsPagePath={
              normalizedApp.pages.find((p) =>
                p.components.some((c) => c.resource === "receipts"),
              )?.path ||
              normalizedApp.pages.find((p) =>
                p.components.some((c) => c.resource === "receipts"),
              )?.id
            }
            onBack={() =>
              router.push(
                `/app/${normalizedApp.appId}/${activePage.path || activePage.id}`,
              )
            }
          />
        ) : activePage.layout === "hpdi_overview" ? (
          <HpdiOverviewLayout
            key={actionCompletedVersion}
            components={visibleComponents}
            dataSource={dataSource}
            onActionCompleted={handleActionCompleted}
            appId={normalizedApp.appId}
            pageId={activePage.path || activePage.id}
            readOnlyPreview={readOnlyPreview}
            currentMembershipId={currentMembershipId}
            userRoles={userRoles}
            viewport={viewport}
            aiEnabled={aiEnabled}
            resourcePagePaths={Object.fromEntries(
              visiblePages.flatMap((page) =>
                page.components
                  .filter((component) => component.type === "table")
                  .map((component) => [
                    component.resource,
                    page.path || page.id,
                  ]),
              ),
            )}
            zoneAddons={overviewZoneAddons}
            composedOverview={composedOverview}
          />
        ) : activePage.layout === "two_columns" ? (
          <TwoColumnsLayout
            key={actionCompletedVersion}
            components={visibleComponents}
            dataSource={dataSource}
            onActionCompleted={handleActionCompleted}
            appId={normalizedApp.appId}
            pageId={activePage.path || activePage.id}
            readOnlyPreview={readOnlyPreview}
            currentMembershipId={currentMembershipId}
            userRoles={userRoles}
          />
        ) : (
          <SingleLayout
            key={actionCompletedVersion}
            components={visibleComponents}
            dataSource={dataSource}
            onActionCompleted={handleActionCompleted}
            appId={normalizedApp.appId}
            pageId={activePage.path || activePage.id}
            readOnlyPreview={readOnlyPreview}
            currentMembershipId={currentMembershipId}
            userRoles={userRoles}
          />
        )}
      </main>
    </div>
  );
}
