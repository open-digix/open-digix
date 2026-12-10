/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getTenantContext } from "../../../lib/api/server";
import BuilderListView from "./BuilderListView";
import WorkspaceLoadingSkeleton from "../../../components/workspace/WorkspaceLoadingSkeleton";

export const metadata: Metadata = {
  title: "Thiết kế ứng dụng · DigiX",
};

async function BuilderPageContent() {
  await connection();
  const context = await getTenantContext();
  if (!context) {
    redirect("/login");
  }
  return <BuilderListView />;
}

export default function BuilderPage() {
  return (
    <Suspense
      fallback={
        <WorkspaceLoadingSkeleton label="Danh sách bản nháp" />
      }
    >
      <BuilderPageContent />
    </Suspense>
  );
}
