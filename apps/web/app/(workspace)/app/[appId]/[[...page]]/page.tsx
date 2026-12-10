/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Suspense } from "react";
import AppPageContent from "./AppPageContent";
import AppPageSkeleton from "./AppPageSkeleton";

interface PageProps {
  params: Promise<{ appId: string; page?: string[] }>;
}

export default function AppPage({ params }: PageProps) {
  return (
    <div className="page" style={{ padding: "0 0 24px" }}>
      <Suspense fallback={<AppPageSkeleton />}>
        <AppPageContent params={params} />
      </Suspense>
    </div>
  );
}
