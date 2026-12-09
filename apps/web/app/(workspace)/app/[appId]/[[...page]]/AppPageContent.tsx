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
import { getRuntimeDetailed, listApps } from "@/lib/app-config/client";
import { groupAppVersions } from "@/lib/app-config/app-list";
import { listIncomingShares } from "@/lib/app-sharing/client";
import type { ListIncomingSharesResult } from "@/lib/app-sharing/types";
import { normalizeApp } from "@/lib/app-runtime/normalize";
import { deriveRuntimeAccessRole } from "@/lib/app-runtime/permissions";
import {
  attendancePageView,
} from "@/lib/app-runtime/attendance-pages";
import {
  isDedicatedHrPage,
  isHrLandingOverviewPage,
} from "@/lib/app-runtime/hr-navigation";
import { getPayrollAccessAction } from "@/lib/payroll/actions";
import { listAttendanceApprovalInbox, listAttendancePeriods } from "@/lib/attendance/actions";
import { attendanceUiEnabled } from "@/lib/attendance/availability";
import {
  isCrmSeedSlug as checkCrmSeedSlug,
  isErpSeedSlug as checkErpSeedSlug,
  resolveRuntimeTargetAppId,
} from "@/lib/app-runtime/target-app-id";
import AppPageClient from "./AppPageClient";
import { Suspense } from "react";
import {
  HrModulesCard,
  HrTasksCard,
} from "../nhan-su/tong-quan/HrOverviewCards";

interface AppPageContentProps {
  params: Promise<{ appId: string; page?: string[] }>;
}

export default async function AppPageContent({ params }: AppPageContentProps) {
  const { appId, page } = await params;
  const crmAppId = process.env.RUNTIME_CRM_APP_ID?.trim();
  const erpAppId = process.env.RUNTIME_ERP_APP_ID?.trim();

  const isErpSeedSlug = checkErpSeedSlug(appId);
  const isCrmSeedSlug = checkCrmSeedSlug(appId);

  // Slug ứng dụng thử (erp-a, crm-a) cần biến môi trường trỏ tới app thật trong cơ sở dữ liệu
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
            Hệ thống chưa cấu hình biến môi trường{" "}
            <code>RUNTIME_ERP_APP_ID</code> để kết nối ứng dụng ERP trong cơ sở
            dữ liệu. Vui lòng cấu hình <code>RUNTIME_ERP_APP_ID</code> trong tệp{" "}
            <code>.env</code>.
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
            Hệ thống chưa cấu hình biến môi trường{" "}
            <code>RUNTIME_CRM_APP_ID</code> để kết nối ứng dụng CRM trong cơ sở
            dữ liệu. Vui lòng cấu hình <code>RUNTIME_CRM_APP_ID</code> trong tệp{" "}
            <code>.env</code>.
          </p>
          <Link href="/apps" className="button secondary">
            ← Quay lại danh mục ứng dụng
          </Link>
        </div>
      </div>
    );
  }

  const context = await getTenantContext();
  const roles = context?.roles || [];
  const hasBuilderAccess = roles.some((r) =>
    ["designer", "publisher", "tenant_admin"].includes(r),
  );

  const runtimeRes = await getRuntimeDetailed(appId);

  // B11 filters features to visible generic pages. A domain-only role can
  // therefore receive a valid runtime with no pages and no feature entries.
  if (runtimeRes.ok && !page?.length && runtimeRes.app.pages.length === 0) {
    const permissions = runtimeRes.app.effectivePermissions ?? [];
    if (permissions.some((permission) => [
      "hr.payroll.payslips.read", "hr.payroll.periods.read",
      "hr.payroll.rules.read", "hr.payroll.runs.read",
    ].includes(permission))) {
      const payrollAccess = await getPayrollAccessAction(appId);
      if (payrollAccess.ok) redirect(`/app/${appId}/nhan-su/tong-quan`);
    }
    if (attendanceUiEnabled() && permissions.some((permission) => [
      "hr.attendance.requests.approve", "hr.attendance.periods.read",
    ].includes(permission))) {
      const inbox = await listAttendanceApprovalInbox(appId);
      if (inbox.ok || (await listAttendancePeriods(appId)).ok) {
        redirect(`/app/${appId}/nhan-su/tong-quan`);
      }
    }
  }

  if (!runtimeRes.ok) {
    // Domain-only members can have no readable generic runtime page.
    // A domain API must independently confirm access before routing.
    if (!page?.length && runtimeRes.reason === "forbidden") {
      const payrollAccess = await getPayrollAccessAction(appId);
      if (payrollAccess.ok && [
        "hr.payroll.payslips.read",
        "hr.payroll.periods.read",
        "hr.payroll.rules.read",
        "hr.payroll.runs.read",
      ].some((permission) => payrollAccess.data.permissions.includes(permission))) {
        redirect(`/app/${appId}/nhan-su/tong-quan`);
      }
      if (attendanceUiEnabled()) {
        const inbox = await listAttendanceApprovalInbox(appId);
        if (inbox.ok || (await listAttendancePeriods(appId)).ok) {
          redirect(`/app/${appId}/nhan-su/tong-quan`);
        }
      }
    }
    let isUnpublishedDraft = runtimeRes.reason === "unpublished";
    if (!isUnpublishedDraft && runtimeRes.reason === "not_found") {
      try {
        const grouped = groupAppVersions(await listApps());
        const matched = grouped.find((a) => a.appId === appId);
        if (matched && !matched.published) {
          isUnpublishedDraft = true;
        }
      } catch {
        // Ignore lookup failures and show generic not-found/forbidden state
      }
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
              Ứng dụng này hiện mới ở dạng bản nháp và chưa có phiên bản xuất
              bản để vận hành.
            </p>
            <div
              style={{
                display: "flex",
                gap: 10,
                justifyContent: "center",
                flexWrap: "wrap",
              }}
            >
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
            Ứng dụng này không tồn tại hoặc tài khoản của bạn chưa được cấp
            quyền truy cập.
          </p>
          <div
            style={{
              display: "flex",
              gap: 10,
              justifyContent: "center",
              flexWrap: "wrap",
            }}
          >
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

  // B11 không trả roles: dựng vai trò ảo từ các thành phần được phép để màn chi tiết bật đúng nút
  const runtimeApp = runtimeRes.app;
  const hasHrWorkspace = runtimeApp.features.some((feature) =>
    ["hr.employees", "hr.attendance", "hr.payroll"].includes(feature.id),
  );
  const requestedPageSlug = page?.[0];
  const legacyOverview = requestedPageSlug
    ? runtimeApp.pages.find(
        (runtimePage) =>
          (runtimePage.path === requestedPageSlug ||
            runtimePage.id === requestedPageSlug) &&
          isHrLandingOverviewPage(runtimePage),
      )
    : undefined;
  // App trộn HR với ERP/CRM vẫn mở trang chung đầu tiên; chỉ app thuần HR
  // mới vào thẳng Tổng quan nhân sự.
  const hasBusinessFeature = runtimeApp.features.some((feature) =>
    /^(erp|crm)\./.test(feature.id),
  );
  if (
    hasHrWorkspace &&
    ((!requestedPageSlug && !hasBusinessFeature) || legacyOverview)
  ) {
    redirect(`/app/${appId}/nhan-su/tong-quan`);
  }
  // B11 resolves permissions from the current application membership. Use
  // that server-authorized set as the runtime role; the published role
  // definitions are intentionally not returned by B11.
  const appWithRoles =
    Array.isArray(runtimeApp.effectivePermissions)
      ? {
          ...runtimeApp,
          roles: [
            {
              id: "runtime-effective-access",
              permissions: runtimeApp.effectivePermissions,
            },
          ],
        }
      : (runtimeApp.roles ?? []).length > 0
        ? runtimeApp
        : { ...runtimeApp, roles: [deriveRuntimeAccessRole(runtimeApp)] };
  const app = {
    ...appWithRoles,
    pages: appWithRoles.pages.filter(
      (runtimePage) => !isDedicatedHrPage(runtimePage),
    ),
  };
  const normalized = normalizeApp(app);

  // Chọn vai trò phù hợp nhất với quyền của người dùng trong app (dùng cho chế độ mẫu)
  const matchingRole = (normalized.roles || []).find(
    (r) =>
      roles.includes(r.id) ||
      (roles.includes("employee") && (r.id === "buyer" || r.id === "sales")) ||
      (roles.includes("manager") &&
        (r.id === "approver" || r.id === "manager")) ||
      roles.some((userRole) =>
        ["admin", "owner", "tenant_admin", "designer"].includes(userRole),
      ),
  );
  const activeRoleId = matchingRole?.id || normalized.roles?.[0]?.id;

  // Server B11 đã lọc sẵn trang/thành phần theo vai trò -> không lọc lại ở client
  const visiblePages = normalized.pages;

  const currentMembershipId = context?.currentMembership?.id;

  const targetAppId = resolveRuntimeTargetAppId({
    appId,
    runtimeAppId: app.appId,
    isApiMode: true,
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
    initialIncomingShares && initialIncomingShares.items.length > 0,
  );

  const recordId = page?.[1];
  const requestedAttendancePage = requestedPageSlug
    ? runtimeApp.pages.find(
        (runtimePage) =>
          (runtimePage.path === requestedPageSlug ||
            runtimePage.id === requestedPageSlug) &&
          attendancePageView(runtimePage) !== null,
      )
    : undefined;
  if (requestedAttendancePage) {
    redirect(
      `/app/${appId}/cham-cong/${attendancePageView(requestedAttendancePage)}`,
    );
  }
  const requestedPayrollPage = requestedPageSlug
    ? runtimeApp.pages.find(
        (runtimePage) =>
          (runtimePage.path === requestedPageSlug ||
            runtimePage.id === requestedPageSlug) &&
          isDedicatedHrPage(runtimePage) &&
          runtimePage.components[0]?.featureId === "hr.payroll",
      )
    : undefined;
  if (requestedPayrollPage) {
    const resource = requestedPayrollPage.components[0].resource;
    const tab = resource === "rules" ? "rule_sets" : resource === "payslips" ? "my_payslips" : "periods";
    redirect(`/app/${appId}/tien-luong?tab=${tab}`);
  }
  const isRequestedSharedTab =
    requestedPageSlug === "du-lieu-chia-se" && hasIncomingShares;
  const matchedPage = requestedPageSlug
    ? visiblePages.find(
        (p) => p.path === requestedPageSlug || p.id === requestedPageSlug,
      )
    : undefined;

  // Chặn deep link tới trang không có trong runtime (bị ẩn / không có quyền / sai đường dẫn) — không render dữ liệu.
  // Riêng `du-lieu-chia-se` hợp lệ khi app có share đến (F08).
  if (requestedPageSlug && !matchedPage && !isRequestedSharedTab) {
    const firstPage = visiblePages[0];
    const firstPageHref = firstPage
      ? `/app/${appId}/${firstPage.path || firstPage.id}`
      : "/apps";

    return (
      <div className="page" data-testid="app-page-forbidden-screen">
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
            role="alert"
          >
            <b>Bạn không có quyền xem trang này hoặc trang không tồn tại</b>
          </div>
          <p
            style={{
              color: "var(--ws-muted)",
              marginBottom: 24,
              fontSize: 13,
              lineHeight: 1.6,
            }}
          >
            Đường dẫn trang bạn yêu cầu không nằm trong phạm vi hiển thị của ứng
            dụng hoặc tài khoản hiện tại chưa được cấp quyền truy cập.
          </p>
          <div
            style={{
              display: "flex",
              gap: 10,
              justifyContent: "center",
              flexWrap: "wrap",
            }}
          >
            <Link
              href={firstPageHref}
              className="button primary"
              data-testid="btn-back-to-first-page"
            >
              {firstPage ? "Về trang đầu tiên" : "Quay lại danh mục ứng dụng"}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const activePageId = isRequestedSharedTab
    ? "du-lieu-chia-se"
    : matchedPage
      ? matchedPage.id
      : visiblePages[0]?.id;

  if (!requestedPageSlug && !visiblePages.length) {
    if (runtimeApp.features.some((feature) => feature.id === "hr.attendance" || feature.id === "hr.payroll")) {
      redirect(`/app/${appId}/nhan-su/tong-quan`);
    }
  }

  // App trộn ERP/CRM + Nhân sự: trang Tổng quan chung hiện thêm khối Nhân sự
  // (chỉ tải dữ liệu nhân sự khi đang mở đúng trang Tổng quan).
  const activePage = visiblePages.find((item) => item.id === activePageId);
  const showHrOnOverview =
    hasHrWorkspace &&
    hasBusinessFeature &&
    !recordId &&
    activePage?.layout === "hpdi_overview";
  // Thẻ Nhân sự theo HPDI: việc cần xử lý vào vùng H, phân hệ vào vùng D.
  const overviewZoneAddons = showHrOnOverview
    ? {
        H: (
          <Suspense fallback={null}>
            <HrTasksCard
              appId={appId}
              skipAttendanceInbox={activePage.components.some(
                (component) =>
                  component.featureId === "hr.attendance" &&
                  component.type === "my_tasks",
              )}
            />
          </Suspense>
        ),
        D: (
          <Suspense fallback={null}>
            <HrModulesCard appId={appId} />
          </Suspense>
        ),
      }
    : undefined;

  return (
    <AppPageClient
      app={app}
      overviewZoneAddons={overviewZoneAddons}
      targetAppId={targetAppId}
      currentMembershipId={currentMembershipId}
      userRoles={roles}
      activePageId={activePageId}
      recordId={recordId}
      roleId={activeRoleId}
      initialIncomingShares={initialIncomingShares}
    />
  );
}
