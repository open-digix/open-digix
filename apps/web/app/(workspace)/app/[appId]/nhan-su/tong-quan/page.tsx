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
import { HrOverviewBody } from "./HrOverviewBody";

export default function HrOverview({
  params,
  searchParams,
}: {
  params: Promise<{ appId: string }>;
  searchParams: Promise<{ period?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="page" style={{ display: "grid", gap: 16 }}>
          <header className="page-header">
            <div>
              <div className="eyebrow">NHÂN SỰ</div>
              <h1>Nhân sự</h1>
              <p>Công việc và kỳ đang vận hành trong ứng dụng này.</p>
            </div>
          </header>
          <p role="status">Đang tải tổng quan nhân sự...</p>
        </main>
      }
    >
      <HrOverviewContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function HrOverviewContent({
  params,
  searchParams,
}: {
  params: Promise<{ appId: string }>;
  searchParams: Promise<{ period?: string }>;
}) {
  const { appId } = await params;
  const { period: requestedPeriod } = await searchParams;
  return <HrOverviewBody appId={appId} requestedPeriod={requestedPeriod} />;
}
