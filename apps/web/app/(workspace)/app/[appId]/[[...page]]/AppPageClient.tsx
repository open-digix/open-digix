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

"use client";

import { useMemo } from "react";
import type { PublishedAppV25 } from "@/lib/app-runtime/types";
import { MockDataSource } from "@/lib/app-runtime/data-source";
import { ApiDataSource } from "@/lib/app-runtime/api-data-source";
import AppRenderer from "@/components/app-runtime/AppRenderer";

interface AppPageClientProps {
  app: PublishedAppV25;
  activePageId?: string;
  recordId?: string;
  roleId?: string;
  isApiMode?: boolean;
}

export default function AppPageClient({
  app,
  activePageId,
  recordId,
  roleId,
  isApiMode,
}: AppPageClientProps) {
  const dataSource = useMemo(() => {
    if (isApiMode) {
      return new ApiDataSource(app.appId);
    }
    return new MockDataSource();
  }, [isApiMode, app.appId]);

  return (
    <div className="app-runtime-container" data-testid="app-runtime-container">
      <AppRenderer
        app={app}
        dataSource={dataSource}
        activePageId={activePageId}
        recordId={recordId}
        roleId={roleId}
      />
    </div>
  );
}
