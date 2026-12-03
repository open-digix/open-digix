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

import { getTenantContext } from "../api/server";
import {
  assignAppMemberRole,
  listAppMemberships,
  listAppRoles,
  mapAppMemberErrorVi,
  revokeAppRole,
} from "./client";
import type {
  AppMembershipItem,
  AppRoleItem,
  ManagedAppRoleResult,
} from "./types";

export async function listAppRolesAndMembersAction(appId: string): Promise<{
  ok: boolean;
  roles?: AppRoleItem[];
  memberships?: AppMembershipItem[];
  status?: number;
  code?: string;
  error?: string;
}> {
  try {
    const ctx = await getTenantContext();
    if (!ctx) {
      return {
        ok: false,
        status: 401,
        code: "AUTHENTICATION_REQUIRED",
        error: "Yêu cầu đăng nhập.",
      };
    }
    const [roles, memberships] = await Promise.all([
      listAppRoles(appId),
      listAppMemberships(appId),
    ]);
    return { ok: true, roles, memberships };
  } catch (err: unknown) {
    const mapped = mapAppMemberErrorVi(
      err,
      "Không thể tải danh sách thành viên và vai trò của ứng dụng.",
    );
    return {
      ok: false,
      status: mapped.status,
      code: mapped.code,
      error: mapped.message,
    };
  }
}

export async function assignAppMemberRoleAction(
  appId: string,
  membershipId: string,
  roleCode: string,
): Promise<{
  ok: boolean;
  result?: ManagedAppRoleResult;
  status?: number;
  code?: string;
  error?: string;
}> {
  try {
    const ctx = await getTenantContext();
    if (!ctx) {
      return {
        ok: false,
        status: 401,
        code: "AUTHENTICATION_REQUIRED",
        error: "Yêu cầu đăng nhập.",
      };
    }
    const result = await assignAppMemberRole(appId, membershipId, roleCode);
    return { ok: true, result };
  } catch (err: unknown) {
    const mapped = mapAppMemberErrorVi(err, "Không thể gán vai trò cho thành viên.");
    return {
      ok: false,
      status: mapped.status,
      code: mapped.code,
      error: mapped.message,
    };
  }
}

export async function revokeAppMemberRoleAction(
  appId: string,
  membershipId: string,
  roleCode: string,
): Promise<{
  ok: boolean;
  result?: ManagedAppRoleResult;
  status?: number;
  code?: string;
  error?: string;
}> {
  try {
    const ctx = await getTenantContext();
    if (!ctx) {
      return {
        ok: false,
        status: 401,
        code: "AUTHENTICATION_REQUIRED",
        error: "Yêu cầu đăng nhập.",
      };
    }
    const result = await revokeAppRole(appId, membershipId, roleCode);
    return { ok: true, result };
  } catch (err: unknown) {
    const mapped = mapAppMemberErrorVi(err, "Không thể gỡ vai trò khỏi thành viên.");
    return {
      ok: false,
      status: mapped.status,
      code: mapped.code,
      error: mapped.message,
    };
  }
}
