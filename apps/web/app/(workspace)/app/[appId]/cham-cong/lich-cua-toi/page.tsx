/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import MySchedule from "@/components/attendance/schedule/MySchedule";
import AttendanceLoadingSkeleton from "@/components/attendance/AttendanceLoadingSkeleton";
import { attendanceScheduleUiEnabled } from "@/lib/attendance/schedule/availability";
import { localDateOf } from "@/lib/attendance/schedule/model";

export default function MySchedulePage({
  params,
}: {
  params: Promise<{ appId: string }>;
}) {
  return (
    <Suspense fallback={<AttendanceLoadingSkeleton fullPage label="Lịch của tôi" />}>
      <MyScheduleContent params={params} />
    </Suspense>
  );
}

async function MyScheduleContent({ params }: { params: Promise<{ appId: string }> }) {
  await connection();
  if (!attendanceScheduleUiEnabled()) notFound();
  const { appId } = await params;
  // Chỉ dữ liệu của chính người đăng nhập: API /schedule/me tự kiểm tra.
  return (
    <main className="page">
      <MySchedule key={appId} appId={appId} today={localDateOf(new Date())} />
    </main>
  );
}
