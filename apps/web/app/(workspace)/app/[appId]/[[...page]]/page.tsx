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

import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTenantContext } from "@/lib/api/server";
import { getRuntime, getAppConfigApiMode } from "@/lib/app-config/client";
import { normalizeApp } from "@/lib/app-runtime/normalize";
import { isPageVisible } from "@/lib/app-runtime/visibility";
import AppPageClient from "./AppPageClient";

interface PageProps {
  params: Promise<{ appId: string; page?: string[] }>;
}

export const metadata: Metadata = {
  title: "Ứng dụng · DigiX",
};

export function AppPageSkeleton() {
  return (
    <div
      className="app-runtime-root"
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        margin: "0 auto",
      }}
      data-testid="app-runtime-skeleton"
    >
      <div className="panel" style={{ padding: "16px 20px", marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
          <div className="skeleton" style={{ width: 180, height: 24, borderRadius: 4 }} />
          <div className="skeleton" style={{ width: 80, height: 20, borderRadius: 12 }} />
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <div className="skeleton" style={{ width: 100, height: 32, borderRadius: 6 }} />
          <div className="skeleton" style={{ width: 120, height: 32, borderRadius: 6 }} />
          <div className="skeleton" style={{ width: 90, height: 32, borderRadius: 6 }} />
        </div>
      </div>
      <div className="panel" style={{ padding: 20 }}>
        <div className="skeleton" style={{ width: 220, height: 20, marginBottom: 16, borderRadius: 4 }} />
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="skeleton" style={{ height: 40, borderRadius: 4 }} />
          <div className="skeleton" style={{ height: 40, borderRadius: 4 }} />
          <div className="skeleton" style={{ height: 40, borderRadius: 4 }} />
          <div className="skeleton" style={{ height: 40, borderRadius: 4 }} />
        </div>
      </div>
    </div>
  );
}

export async function AppPageContent({ params }: PageProps) {
  const { appId, page } = await params;
  const isApiMode = getAppConfigApiMode() === "api";
  const crmAppId = process.env.RUNTIME_CRM_APP_ID?.trim();
  const erpAppId = process.env.RUNTIME_ERP_APP_ID?.trim();

  const isErpApp =
    appId === "11111111-1111-4111-8111-111111111111" ||
    appId === "erp-a" ||
    appId === "erp" ||
    (erpAppId && appId === erpAppId);

  // If in API mode and required seed app ID is not configured
  if (isApiMode) {
    if (isErpApp && !erpAppId) {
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

    if (!isErpApp && !crmAppId) {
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

  const app = await getRuntime(appId, { userRoles: roles });

  if (!app) {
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
          <Link href="/apps" className="button primary">
            Quay lại danh mục ứng dụng
          </Link>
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

  const requestedPageId = page?.[0];
  const recordId = page?.[1];
  const isRequestedAllowed =
    requestedPageId && visiblePages.some((p) => p.id === requestedPageId);

  // Nếu người dùng nhập trực tiếp URL trang không có quyền xem, chuyển hướng về trang hợp lệ đầu tiên
  if (requestedPageId && !isRequestedAllowed && visiblePages.length > 0) {
    redirect(`/app/${appId}/${visiblePages[0].id}`);
  }

  const activePageId = isRequestedAllowed ? requestedPageId : visiblePages[0]?.id;

  const currentMembershipId = context?.currentMembership?.id;

  const targetAppId = isApiMode
    ? isErpApp
      ? erpAppId || appId
      : crmAppId || appId
    : app.appId;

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
    />
  );
}

export default function AppPage({ params }: PageProps) {
  return (
    <div className="page" style={{ padding: "0 0 24px" }}>
      <Suspense fallback={<AppPageSkeleton />}>
        <AppPageContent params={params} />
      </Suspense>
    </div>
  );
}
