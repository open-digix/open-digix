/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import "./workspace.css";
import { Suspense } from "react";
import WorkspaceLayoutContent from "./WorkspaceLayoutContent";

export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div
          className="ws-root"
          style={{ minHeight: "100vh", background: "var(--ws-canvas)" }}
        />
      }
    >
      <WorkspaceLayoutContent>{children}</WorkspaceLayoutContent>
    </Suspense>
  );
}
