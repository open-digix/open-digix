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
    <Suspense fallback={<p role="status">Đang tải phân hệ Chấm công...</p>}>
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
