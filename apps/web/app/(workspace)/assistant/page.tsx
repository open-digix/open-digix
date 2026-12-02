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
import { getMeCached, getTenantContext } from "../../../lib/api/server";
import { listRuntimeApps } from "../../../lib/app-config/client";
import { getAssistantServerApiMode } from "../../../lib/assistant/server";
import { MOCK_APPS, MOCK_INITIAL_HISTORY } from "../../../lib/assistant/client";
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
  const isApiMode = getAssistantServerApiMode() === "api";
  let userName = "Dung";
  let canManageSources = !isApiMode;
  let initialApps: AiAppOption[] = isApiMode ? [] : MOCK_APPS;

  try {
    const meResult = await getMeCached();
    if (meResult.ok && meResult.me?.user) {
      userName = meResult.me.user.displayName || "bạn";
    }

    const tenantContext = await getTenantContext();
    if (tenantContext?.currentMembership) {
      const roles = tenantContext.currentMembership.roles || [];
      canManageSources =
        !isApiMode &&
        (roles.includes("admin") ||
          roles.includes("owner") ||
          roles.includes("tenant_admin") ||
          roles.includes("ai.sources.manage"));
    }

    const runtimeApps = await listRuntimeApps();
    if (runtimeApps.length > 0 || isApiMode) {
      initialApps = runtimeApps.map((a) => ({
        id: a.appId,
        name: a.name,
        version: a.version,
        key: a.appKey,
        hasSources: isApiMode
          ? true
          : a.appId === "11111111-1111-4111-8111-111111111111" ||
            a.startingPoint === "erp",
      }));
    }
  } catch {
    if (!isApiMode) {
      initialApps = MOCK_APPS;
    }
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
        hasSources: true,
      },
      ...initialApps,
    ];
  }

  return (
    <AssistantView
      userName={userName}
      canManageSources={canManageSources}
      isApiMode={isApiMode}
      initialApps={initialApps}
      initialSelectedAppId={trimmedReqId || undefined}
      initialHistory={isApiMode ? [] : MOCK_INITIAL_HISTORY}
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
