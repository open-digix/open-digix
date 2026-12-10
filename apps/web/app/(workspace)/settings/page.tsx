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
import SettingsView from "./SettingsView";
import WorkspaceLoadingSkeleton from "../../../components/workspace/WorkspaceLoadingSkeleton";

export const metadata: Metadata = {
  title: "Cài đặt · DigiX",
};

async function SettingsPageContent() {
  await connection();
  const context = await getTenantContext();
  if (!context) {
    redirect("/login");
  }
  const roles = context.roles ?? [];
  return (
    <SettingsView
      isTenantAdmin={roles.includes("tenant_admin")}
      currentMembershipId={context.currentMembership?.id ?? null}
    />
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <WorkspaceLoadingSkeleton label="Cài đặt" />
      }
    >
      <SettingsPageContent />
    </Suspense>
  );
}
