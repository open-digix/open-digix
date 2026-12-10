/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Suspense } from "react";
import AttendanceRoute from "../AttendanceRoute";
import AttendanceLoadingSkeleton from "../../../../../../components/attendance/AttendanceLoadingSkeleton";

export default function AttendanceViewPage({
  params,
  searchParams,
}: {
  params: Promise<{ appId: string; view: string }>;
  searchParams: Promise<{ period?: string }>;
}) {
  return (
    <Suspense fallback={<AttendanceLoadingSkeleton fullPage />}>
      <AttendanceView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function AttendanceView({
  params,
  searchParams,
}: {
  params: Promise<{ appId: string; view: string }>;
  searchParams: Promise<{ period?: string }>;
}) {
  const [{ appId, view }, { period }] = await Promise.all([params, searchParams]);
  return (
    <Suspense fallback={<AttendanceLoadingSkeleton fullPage />}>
      <AttendanceRoute appId={appId} requestedView={view} initialPeriodId={period} />
    </Suspense>
  );
}
