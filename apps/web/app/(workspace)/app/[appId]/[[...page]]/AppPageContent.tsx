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

import Link from "next/link";
import { redirect } from "next/navigation";
import { getTenantContext } from "@/lib/api/server";
import { getRuntime, getAppConfigApiMode, listApps } from "@/lib/app-config/client";
import { listIncomingShares } from "@/lib/app-sharing/client";
import type { ListIncomingSharesResult } from "@/lib/app-sharing/types";
import { normalizeApp } from "@/lib/app-runtime/normalize";
import { isPageVisible } from "@/lib/app-runtime/visibility";
import {
  isCrmSeedSlug as checkCrmSeedSlug,
  isErpSeedSlug as checkErpSeedSlug,
  resolveRuntimeTargetAppId,
} from "@/lib/app-runtime/target-app-id";
import AppPageClient from "./AppPageClient";

interface AppPageContentProps {
  params: Promise<{ appId: string; page?: string[] }>;
}

export default async function AppPageContent({ params }: AppPageContentProps) {
  const { appId, page } = await params;
  const isApiMode = getAppConfigApiMode() === "api";
  const crmAppId = process.env.RUNTIME_CRM_APP_ID?.trim();
  const erpAppId = process.env.RUNTIME_ERP_APP_ID?.trim();

  const isErpSeedSlug = checkErpSeedSlug(appId);
  const isCrmSeedSlug = checkCrmSeedSlug(appId);

  // If in API mode and a sample seed slug is requested without env config
  if (isApiMode) {
    if (isErpSeedSlug && !erpAppId) {
      return (
        <div className="page" data-testid="app-not-configured-page">
          <div
            className="panel"
            style={{
              maxWidth: 540,
              margin: "40px auto",
              textAlign: "center",
              padding: 36,
            }}
          >
            <div
              className="info-banner"
              style={{ marginBottom: 16 }}
              role="status"
            >
              <strong>Chưa cấu hình ứng dụng thử</strong>
            </div>
            <p
              style={{
                color: "var(--ws-muted)",
                marginBottom: 24,
                fontSize: 13,
                lineHeight: 1.6,
              }}
            >
              Hệ thống đang chạy ở chế độ API thật (<code>APP_CONFIG_API_MODE=api</code>) nhưng chưa cấu hình biến môi trường <code>RUNTIME_ERP_APP_ID</code> để kết nối ứng dụng ERP trong cơ sở dữ liệu. Vui lòng cấu hình <code>RUNTIME_ERP_APP_ID</code> trong tệp <code>.env</code>.
            </p>
            <Link href="/apps" className="button secondary">
              ← Quay lại danh mục ứng dụng
            </Link>
          </div>
        </div>
      );
    }

    if (isCrmSeedSlug && !crmAppId) {
      return (
        <div className="page" data-testid="app-not-configured-page">
          <div
            className="panel"
            style={{
              maxWidth: 540,
              margin: "40px auto",
              textAlign: "center",
              padding: 36,
            }}
          >
            <div
              className="info-banner"
              style={{ marginBottom: 16 }}
              role="status"
            >
              <strong>Chưa cấu hình ứng dụng thử</strong>
            </div>
            <p
              style={{
                color: "var(--ws-muted)",
                marginBottom: 24,
                fontSize: 13,
                lineHeight: 1.6,
              }}
            >
              Hệ thống đang chạy ở chế độ API thật (<code>APP_CONFIG_API_MODE=api</code>) nhưng chưa cấu hình biến môi trường <code>RUNTIME_CRM_APP_ID</code> để kết nối ứng dụng CRM trong cơ sở dữ liệu. Vui lòng cấu hình <code>RUNTIME_CRM_APP_ID</code> trong tệp <code>.env</code>.
            </p>
            <Link href="/apps" className="button secondary">
              ← Quay lại danh mục ứng dụng
            </Link>
          </div>
        </div>
      );
    }
  }

  const context = await getTenantContext();
  const roles = context?.roles || [];
  const hasBuilderAccess = roles.some((r) =>
    ["designer", "publisher", "tenant_admin"].includes(r),
  );

  const app = await getRuntime(appId, { userRoles: roles });

  if (!app) {
    let isUnpublishedDraft = false;
    try {
      const apps = await listApps();
      const matched = apps.find((a) => a.appId === appId);
      if (matched) {
        const status = (matched.versionStatus || matched.status || "").toLowerCase();
        if (status !== "published") {
          isUnpublishedDraft = true;
        }
      }
    } catch {
      // Ignore lookup failures and show generic not-found/unpublished state
    }

    if (isUnpublishedDraft) {
      return (
        <div className="page" data-testid="app-unpublished-page">
          <div
            className="card"
            style={{
              maxWidth: 520,
              margin: "40px auto",
              textAlign: "center",
              padding: 32,
            }}
          >
            <div
              className="info-banner"
              style={{ marginBottom: 16 }}
              role="status"
            >
              <b>Ứng dụng chưa được xuất bản</b>
            </div>
            <p
              style={{
                color: "var(--ws-muted)",
                marginBottom: 24,
                fontSize: 13,
                lineHeight: 1.6,
              }}
            >
              Ứng dụng này hiện mới ở dạng bản nháp và chưa có phiên bản xuất bản để vận hành.
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
              {hasBuilderAccess && (
                <Link
                  href={`/builder/${appId}`}
                  className="button primary"
                  data-testid="link-back-to-builder"
                >
                  Về trình thiết kế
                </Link>
              )}
              <Link href="/apps" className="button secondary">
                Quay lại danh mục ứng dụng
              </Link>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="page" data-testid="app-not-found-page">
        <div
          className="card"
          style={{
            maxWidth: 480,
            margin: "40px auto",
            textAlign: "center",
            padding: 32,
          }}
        >
          <div
            className="info-banner"
            style={{ marginBottom: 16 }}
            role="alert"
          >
            <b>Không tìm thấy hoặc bạn không có quyền xem</b>
          </div>
          <p
            style={{
              color: "var(--ws-muted)",
              marginBottom: 24,
              fontSize: 13,
              lineHeight: 1.5,
            }}
          >
            Ứng dụng này không tồn tại hoặc tài khoản của bạn chưa được cấp quyền truy cập.
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            {hasBuilderAccess && (
              <Link href="/builder" className="button secondary">
                Về Thiết kế ứng dụng
              </Link>
            )}
            <Link href="/apps" className="button primary">
              Quay lại danh mục ứng dụng
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const normalized = normalizeApp(app);

  // Chọn vai trò phù hợp nhất với quyền của người dùng trong app
  const matchingRole = (normalized.roles || []).find((r) =>
    roles.includes(r.id) ||
    (roles.includes("employee") && (r.id === "buyer" || r.id === "sales")) ||
    (roles.includes("manager") && (r.id === "approver" || r.id === "manager")) ||
    roles.some((userRole) => ["admin", "owner", "tenant_admin", "designer"].includes(userRole))
  );
  const activeRoleId = matchingRole?.id || normalized.roles?.[0]?.id;

  // Lọc các trang được phép hiển thị theo vai trò
  const visiblePages = normalized.pages.filter((p) =>
    isPageVisible(p, normalized, activeRoleId)
  );

  const currentMembershipId = context?.currentMembership?.id;

  const targetAppId = resolveRuntimeTargetAppId({
    appId,
    runtimeAppId: app.appId,
    isApiMode,
    erpAppId,
    crmAppId,
  });

  // Tải danh sách chia sẻ đến app này một lần khi vào runtime
  let initialIncomingShares: ListIncomingSharesResult | undefined;
  try {
    initialIncomingShares = await listIncomingShares(targetAppId);
  } catch {
    initialIncomingShares = undefined;
  }
  const hasIncomingShares = Boolean(
    initialIncomingShares?.supported && initialIncomingShares.shares.length > 0,
  );

  const requestedPageSlug = page?.[0];
  const recordId = page?.[1];
  const isRequestedSharedTab =
    requestedPageSlug === "du-lieu-chia-se" && hasIncomingShares;
  const matchedPage = requestedPageSlug
    ? visiblePages.find((p) => p.path === requestedPageSlug || p.id === requestedPageSlug)
    : undefined;

  // Nếu người dùng nhập trực tiếp URL trang không có quyền xem (và không phải tab chia sẻ hợp lệ), chuyển hướng về trang hợp lệ đầu tiên
  if (requestedPageSlug && !matchedPage && !isRequestedSharedTab && visiblePages.length > 0) {
    redirect(`/app/${appId}/${visiblePages[0].path || visiblePages[0].id}`);
  }

  const activePageId = isRequestedSharedTab
    ? "du-lieu-chia-se"
    : matchedPage
      ? matchedPage.id
      : visiblePages[0]?.id;

  return (
    <AppPageClient
      app={app}
      targetAppId={targetAppId}
      currentMembershipId={currentMembershipId}
      userRoles={roles}
      activePageId={activePageId}
      recordId={recordId}
      roleId={activeRoleId}
      isApiMode={isApiMode}
      initialIncomingShares={initialIncomingShares}
    />
  );
}
