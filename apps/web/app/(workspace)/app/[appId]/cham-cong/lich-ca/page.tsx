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
  // assignments.read khá rộng: chỉ dùng để mở trang, server vẫn lọc theo bản ghi.
  if (!permissions.includes(SCHEDULE_PERMISSIONS.teamRead)) notFound();
  return (
    <AttendanceSchedule
      key={appId}
      appId={appId}
      today={localDateOf(new Date())}
      canPlan={permissions.includes(SCHEDULE_PERMISSIONS.plan)}
      canChange={permissions.includes(SCHEDULE_PERMISSIONS.change)}
    />
  );
}
