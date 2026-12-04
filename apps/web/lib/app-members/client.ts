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

import "server-only";
import { apiCall, ApiError, getTenantContext } from "../api/server";
import { assignAppRole } from "../app-config/client";
import type {
  AppMembershipItem,
  AppRoleItem,
  ManagedAppRoleResult,
} from "./types";
import { APP_MEMBER_UUID_REGEX } from "./types";

export function assertValidMemberUuid(value: string, label = "Mã định danh"): string {
  const trimmed = (value || "").trim();
  if (!APP_MEMBER_UUID_REGEX.test(trimmed)) {
    throw new ApiError(
      422,
      "INVALID_INPUT",
      `${label} không đúng định dạng UUID.`,
      undefined,
      undefined,
      "unprocessable",
    );
  }
  return trimmed;
}

async function requireTenant(): Promise<void> {
  const ctx = await getTenantContext();
  if (!ctx?.currentTenant?.id) {
    throw new ApiError(
      401,
      "AUTHENTICATION_REQUIRED",
      "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
    );
  }
}

export function mapAppMemberErrorVi(
  err: unknown,
  fallback = "Không thể thực hiện thao tác quản lý thành viên. Vui lòng thử lại.",
): { status?: number; code: string; message: string } {
  const obj = err as { status?: number; code?: string; message?: string };
  const status = obj?.status;
  const code = obj?.code || "APP_MEMBER_ERROR";

  if (status === 401) {
    return {
      status: 401,
      code: "AUTHENTICATION_REQUIRED",
      message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
    };
  }
  if (status === 403 || code === "FORBIDDEN") {
    return {
      status: 403,
      code: "FORBIDDEN",
      message:
        "Chỉ quản trị doanh nghiệp mới có quyền quản lý thành viên và vai trò của ứng dụng.",
    };
  }
  if (status === 404) {
    if (code === "MEMBERSHIP_NOT_FOUND") {
      return {
        status: 404,
        code,
        message: "Không tìm thấy thành viên đang hoạt động trong doanh nghiệp.",
      };
    }
    if (code === "APP_ROLE_ASSIGNMENT_NOT_FOUND") {
      return {
        status: 404,
        code,
        message: "Thành viên hiện không còn giữ vai trò này.",
      };
    }
    return {
      status: 404,
      code,
      message: "Không tìm thấy ứng dụng hoặc thành viên tương ứng.",
    };
  }
  if (status === 409 || code === "APP_ROLE_ALREADY_ASSIGNED") {
    return {
      status: 409,
      code: "APP_ROLE_ALREADY_ASSIGNED",
      message: "Thành viên đã có vai trò này.",
    };
  }
  if (status === 422 || code === "APP_ROLE_NOT_FOUND" || code === "INVALID_INPUT") {
    return {
      status: 422,
      code,
      message:
        code === "APP_ROLE_NOT_FOUND"
          ? "Vai trò này chưa có trên ứng dụng. Hãy xuất bản ứng dụng để đồng bộ vai trò."
          : "Dữ liệu vai trò hoặc thành viên chưa hợp lệ.",
    };
  }
  return { status, code, message: fallback };
}

/**
 * GET /v1/apps/:appId/roles
 */
export async function listAppRoles(appId: string): Promise<AppRoleItem[]> {
  await requireTenant();

  const validAppId = assertValidMemberUuid(appId, "Mã ứng dụng");
  const res = await apiCall<{ roles?: AppRoleItem[] } | AppRoleItem[]>(
    `/v1/apps/${encodeURIComponent(validAppId)}/roles`,
  );
  if (Array.isArray(res)) return res;
  return Array.isArray(res?.roles) ? res.roles : [];
}

/**
 * GET /v1/apps/:appId/memberships
 */
export async function listAppMemberships(
  appId: string,
): Promise<AppMembershipItem[]> {
  await requireTenant();

  const validAppId = assertValidMemberUuid(appId, "Mã ứng dụng");
  const res = await apiCall<
    { memberships?: AppMembershipItem[] } | AppMembershipItem[]
  >(`/v1/apps/${encodeURIComponent(validAppId)}/memberships`);
  if (Array.isArray(res)) return res;
  return Array.isArray(res?.memberships) ? res.memberships : [];
}

/**
 * PUT /v1/apps/:appId/memberships/:membershipId/roles
 * Dùng lại `assignAppRole` từ F06 (409 APP_ROLE_ALREADY_ASSIGNED coi như thành công).
 */
export async function assignAppMemberRole(
  appId: string,
  membershipId: string,
  roleCode: string,
): Promise<ManagedAppRoleResult> {
  const normalizedRole = (roleCode || "").trim();
  if (!normalizedRole) {
    throw new ApiError(422, "INVALID_INPUT", "Vui lòng chọn vai trò cần gán.");
  }

  return assignAppRole(appId, membershipId, normalizedRole);
}

/**
 * DELETE /v1/apps/:appId/memberships/:membershipId/roles (body `{ roleCode }`)
 */
export async function revokeAppRole(
  appId: string,
  membershipId: string,
  roleCode: string,
): Promise<ManagedAppRoleResult> {
  const normalizedRole = (roleCode || "").trim();
  if (!normalizedRole) {
    throw new ApiError(422, "INVALID_INPUT", "Vui lòng chọn vai trò cần gỡ.");
  }

  const validAppId = assertValidMemberUuid(appId, "Mã ứng dụng");
  const validMembershipId = assertValidMemberUuid(
    membershipId,
    "Mã thành viên",
  );
  return apiCall<ManagedAppRoleResult>(
    `/v1/apps/${encodeURIComponent(validAppId)}/memberships/${encodeURIComponent(validMembershipId)}/roles`,
    {
      method: "DELETE",
      body: { roleCode: normalizedRole },
    },
  );
}
