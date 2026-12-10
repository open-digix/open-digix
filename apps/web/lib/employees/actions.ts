/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

"use server";

import { apiCall } from "@/lib/api/server";
import { listAppRoles } from "@/lib/app-members/client";

export async function listEmployeeRolesAction(appId: string) {
  try {
    return { ok: true as const, roles: await listAppRoles(appId) };
  } catch {
    return { ok: false as const, roles: [], error: "Không thể tải danh sách vai trò của ứng dụng." };
  }
}

export async function listEmployeeApproversAction(appId: string) {
  try {
    const data = await apiCall<{ memberships: { membershipId: string; name: string | null; email: string | null }[] }>(
      `/v1/apps/${encodeURIComponent(appId)}/employees/approvers`,
    );
    return { ok: true as const, memberships: data.memberships };
  } catch {
    return { ok: false as const, memberships: [], error: "Không thể tải danh sách người duyệt." };
  }
}
