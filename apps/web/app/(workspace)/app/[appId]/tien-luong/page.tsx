/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getRuntimeDetailed } from "../../../../../lib/app-config/client";
import { attendanceUiEnabled } from "../../../../../lib/attendance/availability";
import { isValidLegacyPayrollTab, payrollHref } from "../../../../../lib/payroll/navigation";
import PayrollWorkspace from "../../../../../components/payroll/PayrollWorkspace";
import AttendanceLoadingSkeleton from "../../../../../components/attendance/AttendanceLoadingSkeleton";

interface AppPayrollPageProps {
  params: Promise<{ appId: string }>;
  searchParams: Promise<{ tab?: string; period?: string; run?: string }>;
}

async function AppPayrollPageContent({
  params,
  searchParams,
}: {
  params: Promise<{ appId: string }>;
  searchParams: Promise<{ tab?: string; period?: string; run?: string }>;
}) {
  const [{ appId }, { tab, period, run }] = await Promise.all([params, searchParams]);
  const trimmedAppId = (appId || "").trim();

  if (isValidLegacyPayrollTab(tab)) {
    redirect(payrollHref(trimmedAppId, tab, period, run));
  }

  let appName = "Ứng dụng";
  let hasPayrollFeature = false;
  let hasAttendanceFeature = false;

  try {
    const runtimeRes = await getRuntimeDetailed(trimmedAppId);
    if (runtimeRes.ok) {
      appName = runtimeRes.app.name || "Ứng dụng";
      // Nhân viên (employee) không có quyền đọc bảng nên features trong runtime có thể đã bị lọc;
      // cho phép gọi tiếp trang Tiền lương nếu app tồn tại để /payslips/me tự kiểm tra 404 khi chưa bật hr.payroll.
      hasPayrollFeature = true;
      hasAttendanceFeature =
        attendanceUiEnabled() &&
        runtimeRes.app.features.some((f) => f.id === "hr.attendance");
    } else if (runtimeRes.reason === "forbidden") {
      // Tài khoản thuộc app (ví dụ employee không có quyền trang nào) vẫn có thể mở /payslips/me
      hasPayrollFeature = true;
    }
  } catch {
    hasPayrollFeature = false;
  }

  return (
    <PayrollWorkspace
      key={`${trimmedAppId}:${tab ?? ""}:${period ?? ""}:${run ?? ""}`}
      appId={trimmedAppId}
      appName={appName}
      hasPayrollFeature={hasPayrollFeature}
      hasAttendanceFeature={hasAttendanceFeature}
      initialTab={tab}
      initialPeriodId={period}
      initialRunId={run}
    />
  );
}

export default function AppPayrollPage({ params, searchParams }: AppPayrollPageProps) {
  return (
    <Suspense
      fallback={
        <AttendanceLoadingSkeleton fullPage label="Tiền lương" />
      }
    >
      <AppPayrollPageContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
