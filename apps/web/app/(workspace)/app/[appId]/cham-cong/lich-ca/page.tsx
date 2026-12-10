/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import AttendanceSchedule from "@/components/attendance/schedule/AttendanceSchedule";
import AttendanceLoadingSkeleton from "@/components/attendance/AttendanceLoadingSkeleton";
import { getRuntimeDetailed } from "@/lib/app-config/client";
import {
  SCHEDULE_PERMISSIONS,
  attendanceScheduleUiEnabled,
} from "@/lib/attendance/schedule/availability";
import { localDateOf } from "@/lib/attendance/schedule/model";

export default function ScheduleTeamPage({
  params,
}: {
  params: Promise<{ appId: string }>;
}) {
  return (
    <Suspense fallback={<AttendanceLoadingSkeleton fullPage label="Lịch ca" />}>
      <ScheduleTeamContent params={params} />
    </Suspense>
  );
}

async function ScheduleTeamContent({ params }: { params: Promise<{ appId: string }> }) {
  // Cờ bật theo container lúc chạy, không phải lúc build.
  await connection();
  if (!attendanceScheduleUiEnabled()) notFound();
  const { appId } = await params;
  const runtime = await getRuntimeDetailed(appId);
  if (!runtime.ok) notFound();
  const permissions = runtime.app.effectivePermissions ?? [];
  // read_team chỉ mở trang; API vẫn kiểm phạm vi đội trên từng bản ghi.
  if (!permissions.includes(SCHEDULE_PERMISSIONS.teamRead)) notFound();
  return (
    <AttendanceSchedule
      key={appId}
      appId={appId}
      today={localDateOf(new Date())}
      canChange={permissions.includes(SCHEDULE_PERMISSIONS.change)}
    />
  );
}
