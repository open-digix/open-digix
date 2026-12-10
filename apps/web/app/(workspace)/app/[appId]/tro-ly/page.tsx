/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Suspense } from "react";
import { getMeCached } from "../../../../../lib/api/server";
import { listRuntimeApps } from "../../../../../lib/app-config/client";
import type { AiAppOption } from "../../../../../lib/assistant/types";
import AssistantView from "../../../../../components/assistant/AssistantView";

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
            <p style={{ color: "var(--ws-muted)" }}>Đang khởi tạo Digi...</p>
          </div>
        </div>
      }
    >
      <AppAssistantPageContent params={params} />
    </Suspense>
  );
}
