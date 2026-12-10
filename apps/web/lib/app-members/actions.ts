/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
