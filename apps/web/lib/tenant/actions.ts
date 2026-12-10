/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getMeCached } from "../api/server";

export async function selectTenantAction(tenantId: string): Promise<void> {
  const meResult = await getMeCached();
  if (!meResult.ok) {
    redirect("/login");
  }
  const me = meResult.me;

  const active = me.memberships.find(
    (m) =>
      m.tenant.id === tenantId &&
      m.status === "active" &&
      m.tenant.status === "active",
  );

  if (!active) {
    const cookieStore = await cookies();
    cookieStore.delete("ws-tenant");
    redirect("/dashboard");
  }

  const cookieStore = await cookies();
  cookieStore.set("ws-tenant", tenantId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  });

  redirect("/dashboard");
}
