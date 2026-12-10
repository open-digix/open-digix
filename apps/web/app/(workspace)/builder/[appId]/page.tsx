/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Suspense } from "react";
import type { Metadata } from "next";
import BuilderAppPageContent, {
  type BuilderAppPageProps,
} from "./BuilderAppPageContent";
import WorkspaceLoadingSkeleton from "../../../../components/workspace/WorkspaceLoadingSkeleton";

export const metadata: Metadata = {
  title: "Thiết kế ứng dụng · DigiX",
};

export default function BuilderAppPage(props: BuilderAppPageProps) {
  return (
    <Suspense
      fallback={
        <WorkspaceLoadingSkeleton label="Cấu hình ứng dụng" />
      }
    >
      <BuilderAppPageContent {...props} />
    </Suspense>
  );
}
