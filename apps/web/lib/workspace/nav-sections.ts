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

import { normalizeApp } from "../app-runtime/normalize";
import type { PublishedAppV25 } from "../app-runtime/types";
import { attendancePageView } from "../app-runtime/attendance-pages";
import { getPageIcon, type PageIconName } from "../app-runtime/page-icon";
import { PAYROLL_VIEW_ITEMS, payrollHref } from "../payroll/navigation";
import { SCHEDULE_PERMISSIONS } from "../attendance/schedule/availability";

export interface NavSectionChild {
  id: string;
  label: string;
  href: string;
  icon: PageIconName;
  active: boolean;
}

export interface NavSectionConfig {
  id: "attendance" | "payroll";
  parentLabel: string;
  parentHref: string;
  parentIcon: PageIconName;
  parentActive: boolean;
  hasActiveChild: boolean;
  childrenAriaLabel: string;
  listClassName: string;
  children: NavSectionChild[];
  extraLinks: NavSectionChild[];
}

function matchesRoute(pathname: string, href: string, matchPrefix = false): boolean {
  if (pathname === href) return true;
  if (matchPrefix && pathname.startsWith(`${href}/`)) return true;
  return false;
}

export function buildAttendanceNavSection(options: {
  appId: string;
  app: PublishedAppV25;
  pathname: string;
  effectivePermissions?: string[];
  /** Cờ ATTENDANCE_SCHEDULE_UI_ENABLED (server quyết định, gửi qua runtime meta). */
  scheduleEnabled?: boolean;
}): NavSectionConfig {
  const { appId, app, pathname, effectivePermissions, scheduleEnabled } = options;
  const parentHref = `/app/${appId}/cham-cong`;
  const hasActiveChild = pathname.startsWith(`${parentHref}/`);
  const parentActive = pathname === parentHref;

  const children: NavSectionChild[] = normalizeApp(app).pages.flatMap((page) => {
    const view = attendancePageView(page);
    if (!view) return [];
    const href = `/app/${appId}/cham-cong/${view}`;
    return [
      {
        id: page.id,
        label: page.label || page.id,
        href,
        icon: getPageIcon(page),
        active: pathname === href,
      },
    ];
  });

  const extraLinks: NavSectionChild[] = [];
  // Lịch ca theo ngày: chỉ hiện khi cờ bật và có đúng quyền mà trang/API kiểm tra
  // (dùng chung SCHEDULE_PERMISSIONS để link không dẫn tới trang 404).
  if (scheduleEnabled) {
    if (effectivePermissions?.includes(SCHEDULE_PERMISSIONS.teamRead)) {
      const href = `/app/${appId}/cham-cong/lich-ca`;
      extraLinks.push({ id: "lich-ca", label: "Lịch ca", href, icon: "calendar", active: pathname === href });
    }
    if (effectivePermissions?.includes(SCHEDULE_PERMISSIONS.selfRead)) {
      const href = `/app/${appId}/cham-cong/lich-cua-toi`;
      extraLinks.push({ id: "lich-cua-toi", label: "Lịch của tôi", href, icon: "calendar-check", active: pathname === href });
    }
  }
  if (effectivePermissions?.includes("hr.attendance.requests.approve")) {
    const approvalsHref = `/app/${appId}/cham-cong/approvals`;
    extraLinks.push({
      id: "approvals",
      label: "Việc cần duyệt",
      href: approvalsHref,
      icon: "check",
      active: pathname === approvalsHref,
    });
  }

  return {
    id: "attendance",
    parentLabel: "Chấm công",
    parentHref,
    parentIcon: "timer",
    parentActive,
    hasActiveChild,
    childrenAriaLabel: "Các trang Chấm công",
    listClassName: "nav-attendance-pages nav-subpages",
    children,
    extraLinks,
  };
}

export function buildPayrollNavSection(options: {
  appId: string;
  pathname: string;
  effectivePermissions?: string[];
}): NavSectionConfig {
  const { appId, pathname, effectivePermissions } = options;
  const parentHref = `/app/${appId}/tien-luong`;
  const hasActiveChild = pathname.startsWith(`${parentHref}/`);
  const parentActive = pathname === parentHref;

  const children: NavSectionChild[] = PAYROLL_VIEW_ITEMS.filter((item) =>
    effectivePermissions?.includes(item.permission),
  ).map((item) => {
    const href = payrollHref(appId, item.tab);
    const active = matchesRoute(
      pathname,
      href,
      item.tab === "rule_sets",
    );
    return {
      id: item.tab,
      label: item.label,
      href,
      icon: item.icon,
      active,
    };
  });

  return {
    id: "payroll",
    parentLabel: "Tiền lương",
    parentHref,
    parentIcon: "coins",
    parentActive,
    hasActiveChild,
    childrenAriaLabel: "Các trang Tiền lương",
    listClassName: "nav-payroll-pages nav-subpages",
    children,
    extraLinks: [],
  };
}
