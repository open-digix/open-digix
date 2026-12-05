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
import { getMeCached } from "../../../../../lib/api/server";
import { listRuntimeApps } from "../../../../../lib/app-config/client";
import type { AiAppOption } from "../../../../../lib/assistant/types";
import AssistantView from "../../../../../components/assistant/AssistantView";

export const metadata: Metadata = {
  title: "Trợ lý AI · DigiX",
};

interface AppAssistantPageProps {
  params: Promise<{ appId: string }>;
}

async function AppAssistantPageContent({
  params,
}: {
  params: Promise<{ appId: string }>;
}) {
  const { appId } = await params;
  const trimmedAppId = (appId || "").trim();
  let userName = "bạn";
  let initialApps: AiAppOption[] = [];

  try {
    const meResult = await getMeCached();
    if (meResult.ok && meResult.me?.user) {
      userName = meResult.me.user.displayName || "bạn";
    }

    const runtimeApps = await listRuntimeApps();
    const matched = runtimeApps.find((a) => a.appId === trimmedAppId);
    if (matched) {
      initialApps = [
        {
          id: matched.appId,
          name: matched.name,
          version: matched.version,
          key: matched.appKey,
        },
      ];
    }
  } catch {
    initialApps = [];
  }

  if (initialApps.length === 0 && trimmedAppId) {
    initialApps = [
      {
        id: trimmedAppId,
        name: "Ứng dụng đang mở",
      },
    ];
  }

  return (
    <AssistantView
      userName={userName}
      initialApps={initialApps}
      lockedAppId={trimmedAppId}
    />
  );
}

export default function AppAssistantPage({ params }: AppAssistantPageProps) {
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
      <AppAssistantPageContent params={params} />
    </Suspense>
  );
}
