/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Suspense } from "react";
import type { Metadata } from "next";
import AppsView from "./AppsView";
import WorkspaceLoadingSkeleton from "../../../components/workspace/WorkspaceLoadingSkeleton";

export const metadata: Metadata = {
  title: "Ứng dụng · DigiX",
};

export default function AppsPage() {
  return (
    <Suspense
      fallback={
        <WorkspaceLoadingSkeleton label="Danh sách ứng dụng" />
      }
    >
      <AppsView />
    </Suspense>
  );
}
