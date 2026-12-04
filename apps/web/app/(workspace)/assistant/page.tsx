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
import type { Metadata } from "next";
import { getMeCached } from "../../../lib/api/server";
import { listRuntimeApps } from "../../../lib/app-config/client";
import type { AiAppOption } from "../../../lib/assistant/types";
import { ASSISTANT_UUID_REGEX } from "../../../lib/assistant/types";
import AssistantView from "../../../components/assistant/AssistantView";

export const metadata: Metadata = {
  title: "Trợ lý · DigiX",
};

interface AssistantPageProps {
  searchParams?: Promise<{ appId?: string }>;
}

async function AssistantPageContent({
  searchParams,
}: {
  searchParams?: Promise<{ appId?: string }>;
}) {
  const resolved = searchParams ? await searchParams : undefined;
  const requestedAppId = resolved?.appId;
  let userName = "bạn";
  let initialApps: AiAppOption[] = [];

  try {
    const meResult = await getMeCached();
    if (meResult.ok && meResult.me?.user) {
      userName = meResult.me.user.displayName || "bạn";
    }

    const runtimeApps = await listRuntimeApps();
    initialApps = runtimeApps.map((a) => ({
      id: a.appId,
      name: a.name,
      version: a.version,
      key: a.appKey,
    }));
  } catch {
    initialApps = [];
  }

  // Cho phép mở trực tiếp /assistant?appId=<uuid> (ví dụ kiểm thử app chưa xuất bản)
  const trimmedReqId = (requestedAppId || "").trim();
  if (
    trimmedReqId &&
    ASSISTANT_UUID_REGEX.test(trimmedReqId) &&
    !initialApps.some((a) => a.id === trimmedReqId)
  ) {
    initialApps = [
      {
        id: trimmedReqId,
        name: "Ứng dụng đang chọn",
      },
      ...initialApps,
    ];
  }

  return (
    <AssistantView
      userName={userName}
      initialApps={initialApps}
      initialSelectedAppId={trimmedReqId || undefined}
    />
  );
}

export default function AssistantPage({ searchParams }: AssistantPageProps) {
  return (
    <Suspense
      fallback={
        <div className="page" style={{ padding: 24 }}>
          <div className="panel" style={{ padding: 32, textAlign: "center" }}>
            <p style={{ color: "var(--ws-muted)" }}>Đang khởi tạo trợ lý AI...</p>
          </div>
        </div>
      }
    >
      <AssistantPageContent searchParams={searchParams} />
    </Suspense>
  );
}
