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
