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
import {
  apiCall,
  ApiError,
  getMeCached,
  getTenantContext,
} from "../api/server";
import { getAppConfigApiMode } from "../app-config/client";
import {
  createMockTenantMember,
  listMockTenantMembers,
  resetMockTenantMemberPassword,
  updateMockTenantMemberStatus,
} from "./mock-store";
import type {
  CreatedTenantMember,
  CreateTenantMemberInput,
  TenantMemberItem,
  TenantMemberPasswordResult,
  TenantMemberStatus,
  TenantMemberStatusResult,
} from "./types";
import { TENANT_MEMBER_UUID_REGEX, validateCreateTenantMember } from "./types";

const BASE_PATH = "/v1/tenant/memberships";

function invalid(message: string): ApiError {
  return new ApiError(
    422,
    "INVALID_INPUT",
    message,
    undefined,
    undefined,
    "unprocessable",
  );
}

function assertMembershipId(value: string): string {
  const trimmed = (value || "").trim();
  if (!TENANT_MEMBER_UUID_REGEX.test(trimmed)) {
    throw invalid("Mã thành viên không đúng định dạng.");
  }
  return trimmed;
}

async function getMockActor(): Promise<{
  tenantId: string;
  membershipId: string;
  roles: readonly string[];
  name: string | null;
  email: string | null;
}> {
  const ctx = await getTenantContext();
  let name: string | null = null;
  let email: string | null = null;
  try {
    const me = await getMeCached();
    if (me.ok && me.me?.user) {
      name = me.me.user.displayName ?? null;
      email = me.me.user.email ?? null;
    }
  } catch {
    // Bỏ qua: dùng dữ liệu MẪU THỬ.
  }
  if (!ctx?.currentTenant?.id) {
    return {
      tenantId: "mock-tenant-default",
      membershipId: "mock-membership-default",
      roles: ["tenant_admin"],
      name,
      email,
    };
  }
  return {
    tenantId: ctx.currentTenant.id,
    membershipId: ctx.currentMembership?.id || "mock-membership-default",
    roles: ctx.roles ?? [],
    name,
    email,
  };
}

function requireMockAdmin(roles: readonly string[]): void {
  if (!roles.includes("tenant_admin")) {
    throw new ApiError(
      403,
      "ROLE_REQUIRED",
      "Chỉ quản trị doanh nghiệp mới quản lý được thành viên.",
    );
  }
}

function normalizeMember(raw: Partial<TenantMemberItem>): TenantMemberItem {
  return {
    membershipId: String(raw.membershipId ?? ""),
    name: raw.name ?? null,
    email: raw.email ?? null,
    status: (raw.status ?? "active") as TenantMemberStatus,
    roles: Array.isArray(raw.roles) ? raw.roles.map(String) : [],
    joinedAt: String(raw.joinedAt ?? ""),
  };
}

/** GET /v1/tenant/memberships */
export async function listTenantMembers(): Promise<TenantMemberItem[]> {
  if (getAppConfigApiMode() === "api") {
    const res = await apiCall<{ memberships?: Partial<TenantMemberItem>[] }>(
      BASE_PATH,
    );
    return Array.isArray(res?.memberships)
      ? res.memberships.map(normalizeMember)
      : [];
  }
  const actor = await getMockActor();
  requireMockAdmin(actor.roles);
  return listMockTenantMembers(actor.tenantId, actor);
}

/** POST /v1/tenant/memberships */
export async function createTenantMember(
  input: CreateTenantMemberInput,
): Promise<CreatedTenantMember> {
  const body: CreateTenantMemberInput = {
    lastName: input.lastName.trim(),
    firstName: input.firstName.trim(),
    email: input.email.trim().toLowerCase(),
    username: input.username.trim().toLowerCase(),
    role: input.role,
  };
  const issues = validateCreateTenantMember(body);
  if (Object.keys(issues).length > 0) {
    throw new ApiError(
      422,
      "INVALID_INPUT",
      "Thông tin thành viên chưa hợp lệ.",
      issues,
      undefined,
      "unprocessable",
    );
  }

  if (getAppConfigApiMode() === "api") {
    const res = await apiCall<CreatedTenantMember>(BASE_PATH, {
      method: "POST",
      body,
    });
    return {
      member: normalizeMember(res.member),
      username: res.username,
      temporaryPassword: res.temporaryPassword,
    };
  }
  const actor = await getMockActor();
  requireMockAdmin(actor.roles);
  return createMockTenantMember(actor.tenantId, actor, body);
}

/** PATCH /v1/tenant/memberships/:membershipId */
export async function updateTenantMemberStatus(
  membershipId: string,
  status: "active" | "suspended" | "removed",
): Promise<TenantMemberStatusResult> {
  const id = assertMembershipId(membershipId);
  if (!["active", "suspended", "removed"].includes(status)) {
    throw invalid("Trạng thái không hợp lệ.");
  }
  if (getAppConfigApiMode() === "api") {
    return apiCall<TenantMemberStatusResult>(
      `${BASE_PATH}/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: { status },
      },
    );
  }
  const actor = await getMockActor();
  requireMockAdmin(actor.roles);
  return updateMockTenantMemberStatus(actor.tenantId, actor, id, status);
}

/** POST /v1/tenant/memberships/:membershipId/reset-password */
export async function resetTenantMemberPassword(
  membershipId: string,
): Promise<TenantMemberPasswordResult> {
  const id = assertMembershipId(membershipId);
  if (getAppConfigApiMode() === "api") {
    return apiCall<TenantMemberPasswordResult>(
      `${BASE_PATH}/${encodeURIComponent(id)}/reset-password`,
      { method: "POST" },
    );
  }
  const actor = await getMockActor();
  requireMockAdmin(actor.roles);
  return resetMockTenantMemberPassword(actor.tenantId, actor, id);
}

const CODE_MESSAGES: Record<string, string> = {
  EMAIL_TAKEN: "Email này đã có tài khoản trong hệ thống.",
  USERNAME_TAKEN: "Tên đăng nhập này đã được dùng.",
  CANNOT_CHANGE_OWN_MEMBERSHIP: "Bạn không thể tự khóa hoặc gỡ chính mình.",
  LAST_TENANT_ADMIN:
    "Doanh nghiệp phải còn ít nhất một quản trị đang hoạt động.",
  MEMBER_STATUS_LOCKED: "Thành viên này đã bị gỡ, không thể thay đổi.",
  USE_ACCOUNT_PAGE:
    "Hãy đổi mật khẩu của bạn ở trang tài khoản (menu tài khoản → Đổi mật khẩu).",
  MEMBER_SHARED_ACCOUNT:
    "Tài khoản này còn thuộc doanh nghiệp khác nên không thể đặt lại từ đây. Người dùng tự đổi ở trang tài khoản.",
  MEMBER_EXTERNAL_IDENTITY:
    "Thành viên đăng nhập bằng nhà cung cấp ngoài, không đặt lại mật khẩu ở đây được.",
  MEMBERSHIP_NOT_FOUND: "Không tìm thấy thành viên trong doanh nghiệp.",
  PASSWORD_POLICY_REJECTED:
    "Hệ thống đăng nhập từ chối mật khẩu tạm. Vui lòng thử lại.",
  INVALID_TENANT_MEMBER_INPUT: "Thông tin thành viên chưa hợp lệ.",
};

export function mapTenantMemberErrorVi(
  err: unknown,
  fallback = "Không thể thực hiện thao tác với thành viên. Vui lòng thử lại.",
): { status?: number; code: string; message: string } {
  const obj = err as { status?: number; code?: string };
  const status = obj?.status;
  const code = obj?.code || "TENANT_MEMBER_ERROR";
  if (status === 401) {
    return {
      status,
      code: "AUTHENTICATION_REQUIRED",
      message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
    };
  }
  if (status === 403) {
    return {
      status,
      code,
      message: "Chỉ quản trị doanh nghiệp mới quản lý được thành viên.",
    };
  }
  if (CODE_MESSAGES[code])
    return { status, code, message: CODE_MESSAGES[code] };
  if (status === 404) {
    return {
      status,
      code,
      message:
        "Máy chủ chưa hỗ trợ quản lý thành viên doanh nghiệp. Hãy cập nhật API.",
    };
  }
  if (status === 422 || status === 400) {
    return { status, code, message: "Thông tin thành viên chưa hợp lệ." };
  }
  if (status === 503) {
    return {
      status,
      code,
      message:
        "Dịch vụ tài khoản tạm thời không phản hồi. Vui lòng thử lại sau.",
    };
  }
  return { status, code, message: fallback };
}
