/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getRuntimeDetailed } from "../../../../../../lib/app-config/client";
import { attendanceUiEnabled } from "../../../../../../lib/attendance/availability";
import { payrollTabFromView } from "../../../../../../lib/payroll/navigation";
import PayrollWorkspace from "../../../../../../components/payroll/PayrollWorkspace";
import AttendanceLoadingSkeleton from "../../../../../../components/attendance/AttendanceLoadingSkeleton";

interface AppPayrollViewPageProps {
  params: Promise<{ appId: string; view: string }>;
  searchParams: Promise<{ tab?: string; period?: string; run?: string }>;
}

async function AppPayrollViewContent({ params, searchParams }: AppPayrollViewPageProps) {
  const [{ appId, view }, { tab, period, run }] = await Promise.all([params, searchParams]);
  const mappedTab = payrollTabFromView(view);
  if (!mappedTab) notFound();

  const effectiveTab = view === "ky-luong" && tab === "run_detail" ? "run_detail" : mappedTab;
  const trimmedAppId = (appId || "").trim();

  let appName = "Ứng dụng";
  let hasPayrollFeature = false;
  let hasAttendanceFeature = false;

  try {
    const runtimeRes = await getRuntimeDetailed(trimmedAppId);
    if (runtimeRes.ok) {
      appName = runtimeRes.app.name || "Ứng dụng";
      hasPayrollFeature = true;
      hasAttendanceFeature =
        attendanceUiEnabled() &&
        runtimeRes.app.features.some((f) => f.id === "hr.attendance");
    } else if (runtimeRes.reason === "forbidden") {
      hasPayrollFeature = true;
    }
  } catch {
    hasPayrollFeature = false;
  }

  return (
    <PayrollWorkspace
      key={`${trimmedAppId}:${effectiveTab}:${period ?? ""}:${run ?? ""}`}
      appId={trimmedAppId}
      appName={appName}
      hasPayrollFeature={hasPayrollFeature}
      hasAttendanceFeature={hasAttendanceFeature}
      initialTab={effectiveTab}
      initialPeriodId={period}
      initialRunId={run}
    />
  );
}

export default function AppPayrollViewPage({ params, searchParams }: AppPayrollViewPageProps) {
  return (
    <Suspense fallback={<AttendanceLoadingSkeleton fullPage label="Tiền lương" />}>
      <AppPayrollViewContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
