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
    <Suspense fallback={<p role="status">Đang tải phân hệ Chấm công...</p>}>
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
