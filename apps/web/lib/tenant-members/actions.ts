/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

"use server";

import { ApiError } from "../api/server";
import {
  createTenantMember,
  listTenantMembers,
  mapTenantMemberErrorVi,
  resetTenantMemberPassword,
  updateTenantMemberStatus,
} from "./client";
import type {
  CreatedTenantMember,
  CreateTenantMemberInput,
  TenantMemberActionResult,
  TenantMemberItem,
  TenantMemberPasswordResult,
  TenantMemberStatusResult,
} from "./types";

function fail<T>(err: unknown, fallback: string): TenantMemberActionResult<T> {
  const mapped = mapTenantMemberErrorVi(err, fallback);
  const result: TenantMemberActionResult<T> = {
    ok: false,
    status: mapped.status,
    code: mapped.code,
    error: mapped.message,
  };
  if (
    err instanceof ApiError &&
    err.code === "INVALID_INPUT" &&
    err.details &&
    typeof err.details === "object"
  ) {
    result.fieldErrors =
      err.details as TenantMemberActionResult<T>["fieldErrors"];
  }
  if (mapped.code === "EMAIL_TAKEN")
    result.fieldErrors = { email: mapped.message };
  if (mapped.code === "USERNAME_TAKEN")
    result.fieldErrors = { username: mapped.message };
  return result;
}

export async function listTenantMembersAction(): Promise<
  TenantMemberActionResult<TenantMemberItem[]>
> {
  try {
    return { ok: true, data: await listTenantMembers() };
  } catch (err) {
    return fail(err, "Không thể tải danh sách thành viên doanh nghiệp.");
  }
}

export async function createTenantMemberAction(
  input: CreateTenantMemberInput,
): Promise<TenantMemberActionResult<CreatedTenantMember>> {
  try {
    return { ok: true, data: await createTenantMember(input) };
  } catch (err) {
    return fail(err, "Không thể thêm thành viên.");
  }
}

export async function updateTenantMemberStatusAction(
  membershipId: string,
  status: "active" | "suspended" | "removed",
): Promise<TenantMemberActionResult<TenantMemberStatusResult>> {
  try {
    return {
      ok: true,
      data: await updateTenantMemberStatus(membershipId, status),
    };
  } catch (err) {
    return fail(err, "Không thể cập nhật trạng thái thành viên.");
  }
}

export async function resetTenantMemberPasswordAction(
  membershipId: string,
): Promise<TenantMemberActionResult<TenantMemberPasswordResult>> {
  try {
    return { ok: true, data: await resetTenantMemberPassword(membershipId) };
  } catch (err) {
    return fail(err, "Không thể đặt lại mật khẩu.");
  }
}
