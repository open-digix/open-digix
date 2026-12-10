/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Suspense } from "react";
import { redirect } from "next/navigation";
import AttendanceRoute from "./AttendanceRoute";
import { ATTENDANCE_VIEWS } from "@/lib/app-runtime/attendance-pages";
import AttendanceLoadingSkeleton from "../../../../../components/attendance/AttendanceLoadingSkeleton";

export default function AttendancePage({
  params,
  searchParams,
}: {
  params: Promise<{ appId: string }>;
  searchParams: Promise<{ view?: string; period?: string }>;
}) {
  return (
    <Suspense fallback={<AttendanceLoadingSkeleton fullPage />}>
      <AttendanceContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function AttendanceContent({
  params,
  searchParams,
}: {
  params: Promise<{ appId: string }>;
  searchParams: Promise<{ view?: string; period?: string }>;
}) {
  const [{ appId }, { view, period }] = await Promise.all([params, searchParams]);
  if (view && ATTENDANCE_VIEWS.some((candidate) => candidate === view)) {
    redirect(`/app/${appId}/cham-cong/${view}${view === "periods" && period
      ? `?period=${encodeURIComponent(period)}` : ""}`);
  }
  return (
    <Suspense fallback={<AttendanceLoadingSkeleton fullPage />}>
      <AttendanceRoute appId={appId} />
    </Suspense>
  );
}
