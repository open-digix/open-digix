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
