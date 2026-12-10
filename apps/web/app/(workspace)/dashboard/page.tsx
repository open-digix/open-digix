/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import WorkspaceLoadingSkeleton from "../../../components/workspace/WorkspaceLoadingSkeleton";

async function DashboardRedirect() {
  await connection();
  redirect("/apps");
  return null;
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<WorkspaceLoadingSkeleton />}>
      <DashboardRedirect />
    </Suspense>
  );
}
