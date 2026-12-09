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

import { Fragment, useEffect, useLayoutEffect, useState, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useRuntimeMeta } from "./RuntimeMetaProvider";
import { normalizeApp } from "../../lib/app-runtime/normalize";
import { buildSurfaceUrl } from "../../lib/surface";
import { useSurface } from "./SurfaceProvider";
import { getPageIcon } from "../../lib/app-runtime/page-icon";
import PageIcon from "../common/PageIcon";
import packageJson from "../../package.json";
import { attendancePageView } from "../../lib/app-runtime/attendance-pages";
import { hasSystemPermission } from "../../lib/app-runtime/permissions";
import {
  isDedicatedHrPage,
  isEmployeePage,
} from "../../lib/app-runtime/hr-navigation";
import { ensureOverviewPage } from "../../lib/app-runtime/overview/compose";

interface SidebarProps {
  roles: string[];
  isOpen: boolean;
  onClose: () => void;
  isPinned?: boolean;
  isPeek?: boolean;
  onTogglePin?: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  onFocusIn?: () => void;
  onFocusOut?: (e: React.FocusEvent<HTMLElement>) => void;
  onShowTip?: (text: string, target: HTMLElement) => void;
  onHideTip?: () => void;
}

const DOMAIN_GROUPS: Array<{ key: string; label: string | null }> = [
  // Trang Tổng quan (HPDI) đứng đầu, không cần tiêu đề nhóm.
  { key: "overview", label: null },
  { key: "erp", label: "MUA HÀNG & KHO" },
  { key: "crm", label: "BÁN HÀNG" },
  { key: "other", label: "CHUNG" },
];

type SidebarPage = ReturnType<typeof normalizeApp>["pages"][number];

/** Chia trang theo mảng nghiệp vụ (giống nhóm NHÂN SỰ), giữ thứ tự trong từng nhóm. */
function groupPagesByDomain(pages: SidebarPage[]) {
  const domainOf = (page: SidebarPage) => {
    if (page.layout === "hpdi_overview") return "overview";
    const domains = new Set(
      page.components
        .map((component) => component.featureId?.split(".")[0])
        .filter((domain): domain is string => Boolean(domain)),
    );
    if (domains.size !== 1) return "other";
    const [domain] = [...domains];
    return domain === "erp" || domain === "crm" ? domain : "other";
  };
  return DOMAIN_GROUPS.map((group) => ({
    ...group,
    pages: pages.filter((page) => domainOf(page) === group.key),
  })).filter((group) => group.pages.length > 0);
}

export default function Sidebar({
  roles,
  isOpen,
  onClose,
  isPinned = false,
  isPeek = false,
  onTogglePin,
  onMouseEnter,
  onMouseLeave,
  onFocusIn,
  onFocusOut,
  onShowTip,
  onHideTip,
}: SidebarProps) {
  const pathname = usePathname();
  const { surface, controlUrl } = useSurface();

  // App routing detection
  const matchApp = pathname.match(/^\/app\/([^/]+)/);
  const currentAppId = matchApp ? matchApp[1] : null;
  const isInsideApp = Boolean(currentAppId);

  const isAppsActive =
    (pathname === "/apps" || pathname.startsWith("/apps/")) && !isInsideApp;
  const isBuilderActive = pathname.startsWith("/builder");

  const canAccessBuilder = roles.some((r) =>
    ["designer", "publisher", "tenant_admin", "admin", "owner"].includes(r),
  );

  const runtimeMeta = useRuntimeMeta(currentAppId);
  const currentApp = runtimeMeta?.app ?? null;

  const hasPayrollFeature = Boolean(
    currentApp?.features?.some((f) => f.id === "hr.payroll"),
  );
  const hasAttendanceFeature = Boolean(
    runtimeMeta?.attendanceEnabled !== false &&
    currentApp?.features?.some((f) => f.id === "hr.attendance"),
  );
  const isAttendanceChildActive = Boolean(
    currentAppId &&
    pathname.startsWith(`/app/${currentAppId}/cham-cong/`),
  );
  const isAppPayrollActive = Boolean(
    currentAppId &&
    (pathname === `/app/${currentAppId}/tien-luong` ||
      pathname.startsWith(`/app/${currentAppId}/tien-luong/`)),
  );
  const isAppAssistantActive = Boolean(
    currentAppId &&
    (pathname === `/app/${currentAppId}/tro-ly` ||
      pathname.startsWith(`/app/${currentAppId}/tro-ly/`)),
  );
  // B11 không trả roles: coi như được dùng trợ lý (giống nút nổi Trợ lý AI).
  const canAskAi = Boolean(
    currentApp &&
    (!Array.isArray(currentApp.roles) ||
      currentApp.roles.length === 0 ||
      currentApp.roles.some((role) => hasSystemPermission(role, "ai.ask"))),
  );

  const controlAppsHref = buildSurfaceUrl(controlUrl, "/apps");

  const [isSpinning, setIsSpinning] = useState(false);
  const markRef = useRef<SVGSVGElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const [activeIconPosition, setActiveIconPosition] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [hasMoreBelow, setHasMoreBelow] = useState(false);
  const isExpanded = Boolean(isPinned || isPeek || isOpen);
  const wasExpandedRef = useRef<boolean>(isExpanded);

  useEffect(() => {
    const el = markRef.current;
    if (!el) return;
    const handleEnd = () => setIsSpinning(false);
    el.addEventListener("animationend", handleEnd);
    return () => {
      el.removeEventListener("animationend", handleEnd);
    };
  }, []);

  useEffect(() => {
    if (!wasExpandedRef.current && isExpanded) {
      setIsSpinning(true);
    }
    wasExpandedRef.current = isExpanded;
  }, [isExpanded]);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const selectedIcon = nav.querySelector<SVGSVGElement>(
      '.nav-link[aria-current="page"] svg',
    );
    const icon =
      selectedIcon?.getBoundingClientRect().width
        ? selectedIcon
        : pathname.includes("/cham-cong/")
          ? nav.querySelector<SVGSVGElement>(
              `a[href="/app/${currentAppId}/cham-cong"] svg`,
            )
          : selectedIcon;
    if (!icon) {
      setActiveIconPosition(null);
      return;
    }
    const updatePosition = () => {
      const navRect = nav.getBoundingClientRect();
      const iconRect = icon.getBoundingClientRect();
      // Chỉ báo nằm trong vùng cuộn của nav -> cộng phần đã cuộn.
      const x =
        iconRect.left - navRect.left + nav.scrollLeft + iconRect.width / 2 - 17;
      const y =
        iconRect.top - navRect.top + nav.scrollTop + iconRect.height / 2 - 17;
      setActiveIconPosition((previous) =>
        previous?.x === x && previous.y === y ? previous : { x, y },
      );
    };
    updatePosition();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updatePosition);
      return () => window.removeEventListener("resize", updatePosition);
    }
    const observer = new ResizeObserver(updatePosition);
    observer.observe(nav);
    observer.observe(icon);
    return () => observer.disconnect();
  }, [pathname, currentApp, currentAppId, isExpanded, surface]);

  // Thanh cuộn bị ẩn: theo dõi còn mục bên dưới để hiện dấu hiệu cuộn.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const update = () =>
      setHasMoreBelow(nav.scrollHeight - nav.scrollTop - nav.clientHeight > 4);
    update();
    nav.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(nav);
    if (nav.firstElementChild) observer?.observe(nav.firstElementChild);
    return () => {
      nav.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      observer?.disconnect();
    };
  }, [pathname, currentApp, isExpanded, surface]);

  const isActive = (path: string) => {
    return pathname === path || pathname.startsWith(path + "/");
  };

  const handleTipEnter =
    (text: string) =>
    (e: React.MouseEvent<HTMLElement> | React.FocusEvent<HTMLElement>) => {
      onShowTip?.(text, e.currentTarget);
    };

  return (
    <aside
      className={`sidebar ${isOpen ? "open" : ""} ${isPeek ? "peek" : ""}`}
      id="sidebar"
      aria-label="Điều hướng chính"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onFocus={onFocusIn}
      onBlur={onFocusOut}
    >
      <div className="brand-header">
        {surface === "app" ? (
          <a
            className="brand"
            href={controlAppsHref}
            aria-label="Về danh mục ứng dụng DigiX Lab"
            onClick={onClose}
          >
            <svg
              ref={markRef}
              className={`brand-mark ${isSpinning ? "spin" : ""}`}
              viewBox="106 106 300 300"
              aria-hidden="true"
              onAnimationEnd={() => setIsSpinning(false)}
            >
              <path d="M136 120H200L240 200V232H208L136 160Z" fill="#FFFFFF" />
              <path d="M376 120V184L296 240H264V208L336 120Z" fill="#2DD4BF" />
              <path d="M376 392H312L272 312V280H304L376 352Z" fill="#FFFFFF" />
              <path d="M136 392V328L216 272H248V304L176 392Z" fill="#FFFFFF" />
            </svg>
            <Image
              className="brand-wordmark"
              src="/brand/digix-wordmark-dark.svg"
              width={104}
              height={49}
              alt=""
              aria-hidden="true"
              priority
            />
          </a>
        ) : (
          <Link
            className="brand"
            href="/apps"
            aria-label="Về danh mục ứng dụng DigiX Lab"
            onClick={onClose}
          >
            <svg
              ref={markRef}
              className={`brand-mark ${isSpinning ? "spin" : ""}`}
              viewBox="106 106 300 300"
              aria-hidden="true"
              onAnimationEnd={() => setIsSpinning(false)}
            >
              <path d="M136 120H200L240 200V232H208L136 160Z" fill="#FFFFFF" />
              <path d="M376 120V184L296 240H264V208L336 120Z" fill="#2DD4BF" />
              <path d="M376 392H312L272 312V280H304L376 352Z" fill="#FFFFFF" />
              <path d="M136 392V328L216 272H248V304L176 392Z" fill="#FFFFFF" />
            </svg>
            <Image
              className="brand-wordmark"
              src="/brand/digix-wordmark-dark.svg"
              width={104}
              height={49}
              alt=""
              aria-hidden="true"
              priority
            />
          </Link>
        )}
        <button
          type="button"
          className="pin-btn js-pin"
          aria-label={isPinned ? "Bỏ ghim thanh bên" : "Ghim thanh bên"}
          aria-pressed={isPinned}
          onClick={onTogglePin}
          title={isPinned ? "Bỏ ghim (tự thu gọn)" : "Ghim thanh bên"}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="4" width="18" height="16" rx="3" />
            <path d="M9 4v16" />
            <path
              className="pin-btn-arrow"
              d={isPinned ? "M16 9l-3 3 3 3" : "M14 9l3 3-3 3"}
            />
          </svg>
        </button>
      </div>

      <nav className="side-nav" id="side-nav" ref={navRef}>
        {activeIconPosition && (
          <span
            className="nav-active-indicator"
            aria-hidden="true"
            style={{
              transform: `translate(${activeIconPosition.x}px, ${activeIconPosition.y}px)`,
            }}
          />
        )}
        {/* Nhóm ứng dụng hiện tại (nếu đang trong /app/[appId]) */}
        {currentAppId && currentApp && (
          <div className="nav-app-group">
            {(() => {
              const normalized = normalizeApp(ensureOverviewPage(currentApp));
              const hasHr = currentApp.features?.some((feature) =>
                ["hr.employees", "hr.attendance", "hr.payroll"].includes(feature.id),
              );
              const menuPages = normalized.pages.filter(
                (page) => !isDedicatedHrPage(page),
              );
              const employeePages = hasHr
                ? menuPages.filter(isEmployeePage)
                : [];
              const otherPages = menuPages.filter(
                (page) => !employeePages.includes(page),
              );
              const groups = groupPagesByDomain(otherPages);
              return groups.map((group) => (
                <Fragment key={group.key}>
                  {group.label && (
                    <div className="nav-group-label">{group.label}</div>
                  )}
                  {group.pages.map((page) => {
                    // Trang đầu tiên theo thứ tự gốc là trang mặc định của app.
                    const index = otherPages.indexOf(page);
                    const pageSlug = page.path || page.id;
                    const pageHref = `/app/${currentAppId}/${pageSlug}`;
                    const pageTitle = page.label || page.id;
                    const isPageActive =
                      pathname === pageHref ||
                      pathname === `/app/${currentAppId}/${page.id}` ||
                      (pathname === `/app/${currentAppId}` && index === 0);

                    return (
                      <Link
                        key={page.id}
                        href={pageHref}
                        className={`nav-link ${isPageActive ? "active" : ""}`}
                        aria-current={isPageActive ? "page" : undefined}
                        data-tip={pageTitle}
                        onClick={onClose}
                        onMouseEnter={handleTipEnter(pageTitle)}
                        onMouseLeave={onHideTip}
                        onFocus={handleTipEnter(pageTitle)}
                        onBlur={onHideTip}
                      >
                        <PageIcon name={getPageIcon(page)} />
                        <span className="lbl">{pageTitle}</span>
                      </Link>
                    );
                  })}
                </Fragment>
              ));
            })()}
            {(hasAttendanceFeature || hasPayrollFeature ||
              currentApp.features?.some((feature) => feature.id === "hr.employees")) && (
              <div className="nav-group-label">NHÂN SỰ</div>
            )}
            {normalizeApp(ensureOverviewPage(currentApp)).pages
              .filter((page) =>
                isEmployeePage(page) &&
                !isDedicatedHrPage(page),
              )
              .map((page) => {
                const href = `/app/${currentAppId}/${page.path || page.id}`;
                const active = pathname === href;
                return (
                  <Link
                    key={page.id}
                    href={href}
                    className={`nav-link ${active ? "active" : ""}`}
                    aria-current={active ? "page" : undefined}
                    onClick={onClose}
                  >
                    <PageIcon name={getPageIcon(page)} />
                    <span className="lbl">{page.label || page.id}</span>
                  </Link>
                );
              })}
            {hasAttendanceFeature && (
              <>
                <Link
                  href={`/app/${currentAppId}/cham-cong`}
                   className={`nav-link ${pathname === `/app/${currentAppId}/cham-cong` ? "active" : ""} ${isAttendanceChildActive ? "has-active-child" : ""}`}
                   aria-current={
                     pathname === `/app/${currentAppId}/cham-cong`
                      ? "page"
                      : undefined
                  }
                  data-tip="Chấm công"
                  onClick={onClose}
                  onMouseEnter={handleTipEnter("Chấm công")}
                  onMouseLeave={onHideTip}
                  onFocus={handleTipEnter("Chấm công")}
                  onBlur={onHideTip}
                >
                  <PageIcon name="timer" />
                  <span className="lbl">Chấm công</span>
                </Link>
                <div
                  className="nav-attendance-pages"
                  aria-label="Các trang Chấm công"
                >
                  {normalizeApp(currentApp).pages.flatMap((page) => {
                    const view = attendancePageView(page);
                    if (!view) return [];
                    const active =
                       pathname === `/app/${currentAppId}/cham-cong/${view}`;
                     const href = `/app/${currentAppId}/cham-cong/${view}`;
                    const title = page.label || page.id;
                    return [
                      <Link
                        key={page.id}
                        href={href}
                        className={`nav-link ${active ? "active" : ""}`}
                        aria-current={active ? "page" : undefined}
                        data-tip={title}
                        onClick={onClose}
                        onMouseEnter={handleTipEnter(title)}
                        onMouseLeave={onHideTip}
                        onFocus={handleTipEnter(title)}
                        onBlur={onHideTip}
                      >
                        <PageIcon name={getPageIcon(page)} />
                        <span className="lbl">{title}</span>
                      </Link>,
                    ];
                  })}
                </div>
                {currentApp.effectivePermissions?.includes("hr.attendance.requests.approve") && (
                  <Link
                    href={`/app/${currentAppId}/cham-cong/approvals`}
                    className={`nav-link ${pathname === `/app/${currentAppId}/cham-cong/approvals` ? "active" : ""}`}
                    aria-current={pathname === `/app/${currentAppId}/cham-cong/approvals` ? "page" : undefined}
                    onClick={onClose}
                  >
                    <PageIcon name="check" />
                    <span className="lbl">Việc cần duyệt</span>
                  </Link>
                )}
              </>
            )}
            {hasPayrollFeature && (
              <Link
                href={`/app/${currentAppId}/tien-luong`}
                className={`nav-link ${isAppPayrollActive ? "active" : ""}`}
                aria-current={isAppPayrollActive ? "page" : undefined}
                data-tip="Tiền lương"
                onClick={onClose}
                onMouseEnter={handleTipEnter("Tiền lương")}
                onMouseLeave={onHideTip}
                onFocus={handleTipEnter("Tiền lương")}
                onBlur={onHideTip}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  aria-hidden="true"
                >
                  <rect x="2" y="5" width="20" height="14" rx="2" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
                <span className="lbl">Tiền lương</span>
              </Link>
            )}
            {canAskAi && (
              <Link
                href={`/app/${currentAppId}/tro-ly`}
                className={`nav-link nav-assistant-link ${isAppAssistantActive ? "active" : ""}`}
                aria-current={isAppAssistantActive ? "page" : undefined}
                data-tip="Trợ lý AI"
                onClick={onClose}
                onMouseEnter={handleTipEnter("Trợ lý AI")}
                onMouseLeave={onHideTip}
                onFocus={handleTipEnter("Trợ lý AI")}
                onBlur={onHideTip}
              >
                <svg
                  viewBox="106 106 300 300"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="16"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M136 120H200L240 200V232H208L136 160Z" />
                  <path d="M376 120V184L296 240H264V208L336 120Z" />
                  <path d="M376 392H312L272 312V280H304L376 352Z" />
                  <path d="M136 392V328L216 272H248V304L176 392Z" />
                </svg>
                <span className="lbl">Trợ lý AI</span>
              </Link>
            )}
          </div>
        )}

        {surface !== "app" && (
          <>
            {/* Nhóm HỆ THỐNG */}
            <div className="nav-group-label">HỆ THỐNG</div>
            <Link
              href="/apps"
              className={`nav-link ${isAppsActive ? "active" : isInsideApp ? "in-app" : ""}`}
              aria-current={isAppsActive ? "page" : undefined}
              data-tip="Ứng dụng"
              onClick={onClose}
              onMouseEnter={handleTipEnter("Ứng dụng")}
              onMouseLeave={onHideTip}
              onFocus={handleTipEnter("Ứng dụng")}
              onBlur={onHideTip}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden="true"
              >
                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="14" width="7" height="7" rx="1.5" />
                <rect x="3" y="14" width="7" height="7" rx="1.5" />
              </svg>
              <span className="lbl">Ứng dụng</span>
              {isInsideApp && (
                <span
                  className="in-app-indicator"
                  title="Đang mở ứng dụng"
                  aria-hidden="true"
                />
              )}
            </Link>

            {/* Thiết kế ứng dụng - chỉ cho designer, publisher, tenant_admin, admin, owner */}
            {canAccessBuilder && (
              <Link
                href="/builder"
                className={`nav-link ${isBuilderActive ? "active" : ""}`}
                aria-current={isBuilderActive ? "page" : undefined}
                data-tip="Thiết kế ứng dụng"
                onClick={onClose}
                onMouseEnter={handleTipEnter("Thiết kế ứng dụng")}
                onMouseLeave={onHideTip}
                onFocus={handleTipEnter("Thiết kế ứng dụng")}
                onBlur={onHideTip}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  aria-hidden="true"
                >
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <path d="M3 9h18M9 21V9" />
                </svg>
                <span className="lbl">Thiết kế ứng dụng</span>
              </Link>
            )}

            <Link
              href="/settings"
              className={`nav-link ${isActive("/settings") ? "active" : ""}`}
              aria-current={isActive("/settings") ? "page" : undefined}
              data-tip="Cài đặt"
              onClick={onClose}
              onMouseEnter={handleTipEnter("Cài đặt")}
              onMouseLeave={onHideTip}
              onFocus={handleTipEnter("Cài đặt")}
              onBlur={onHideTip}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
              <span className="lbl">Cài đặt</span>
            </Link>
          </>
        )}
      </nav>

      {/* Báo còn chức năng bên dưới (thanh cuộn đã ẩn). */}
      <div className="side-nav-more" hidden={!hasMoreBelow}>
        <button
          type="button"
          className="side-nav-more-btn"
          aria-label="Còn chức năng bên dưới, cuộn xuống"
          title="Còn chức năng bên dưới"
          onClick={() =>
            navRef.current?.scrollBy({
              top: Math.max(120, (navRef.current?.clientHeight ?? 0) * 0.6),
              behavior: "smooth",
            })
          }
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </div>

      <div className="side-dock">
        {surface === "app" && (
          <nav className="side-system-nav" aria-label="Điều hướng hệ thống">
            <div className="nav-group-label">HỆ THỐNG</div>
            <a
              href={controlAppsHref}
              className="nav-link"
              data-tip="Về trang quản lý"
              onClick={onClose}
              onMouseEnter={handleTipEnter("Về trang quản lý")}
              onMouseLeave={onHideTip}
              onFocus={handleTipEnter("Về trang quản lý")}
              onBlur={onHideTip}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden="true"
              >
                <path d="M19 12H5" />
                <polyline points="12 19 5 12 12 5" />
              </svg>
              <span className="lbl">Về trang quản lý</span>
            </a>
          </nav>
        )}

        <div className="side-bottom">
          <div className="side-foot">DigiX Lab v{packageJson.version}</div>
        </div>
      </div>
    </aside>
  );
}
