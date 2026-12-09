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
