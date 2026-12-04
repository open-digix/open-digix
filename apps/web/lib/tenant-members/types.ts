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

export type TenantMemberStatus = "invited" | "active" | "suspended" | "removed";
export type TenantMemberRole = "member" | "tenant_admin";

export interface TenantMemberItem {
  membershipId: string;
  name: string | null;
  email: string | null;
  status: TenantMemberStatus;
  /** Vai trò cấp doanh nghiệp, ví dụ `tenant_admin`. */
  roles: string[];
  joinedAt: string;
}

export interface CreateTenantMemberInput {
  /** Họ (và tên đệm). */
  lastName: string;
  /** Tên. */
  firstName: string;
  email: string;
  username: string;
  role: TenantMemberRole;
}

export interface CreatedTenantMember {
  member: TenantMemberItem;
  username: string;
  /** Chỉ hiển thị một lần cho quản trị; không lưu, không log. */
  temporaryPassword: string;
}

export interface TenantMemberStatusResult {
  membershipId: string;
  status: TenantMemberStatus;
  changed: boolean;
}

export interface TenantMemberPasswordResult {
  membershipId: string;
  temporaryPassword: string;
}

export interface TenantMemberActionResult<T> {
  ok: boolean;
  data?: T;
  status?: number;
  code?: string;
  error?: string;
  /** Lỗi theo từng ô của form thêm thành viên. */
  fieldErrors?: Partial<Record<keyof CreateTenantMemberInput, string>>;
}

export const TENANT_MEMBER_STATUS_LABELS: Record<TenantMemberStatus, string> = {
  invited: "Chờ kích hoạt",
  active: "Đang hoạt động",
  suspended: "Tạm khóa",
  removed: "Đã gỡ",
};

export const TENANT_MEMBER_USERNAME_REGEX = /^[a-z][a-z0-9._-]{2,63}$/;
export const TENANT_MEMBER_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const TENANT_MEMBER_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Gợi ý tên đăng nhập từ phần trước @ của email. */
export function suggestUsernameFromEmail(email: string): string {
  const local = (email.split("@")[0] ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "");
  const trimmed = local.replace(/^[^a-z]+/, "").slice(0, 64);
  return trimmed.length >= 3 ? trimmed : "";
}

/**
 * Kiểm tra form ở phía web trước khi gửi (backend vẫn kiểm tra lại).
 */
export function validateCreateTenantMember(
  input: CreateTenantMemberInput,
): Partial<Record<keyof CreateTenantMemberInput, string>> {
  const errors: Partial<Record<keyof CreateTenantMemberInput, string>> = {};
  if (!input.lastName.trim()) errors.lastName = "Vui lòng nhập họ.";
  if (!input.firstName.trim()) errors.firstName = "Vui lòng nhập tên.";
  if (`${input.lastName.trim()} ${input.firstName.trim()}`.length > 160) {
    errors.firstName = "Họ và tên tối đa 160 ký tự.";
  }
  const email = input.email.trim().toLowerCase();
  if (!email) errors.email = "Vui lòng nhập email.";
  else if (!TENANT_MEMBER_EMAIL_REGEX.test(email) || email.length > 320) {
    errors.email = "Email chưa đúng định dạng.";
  }
  const username = input.username.trim().toLowerCase();
  if (!username) errors.username = "Vui lòng nhập tên đăng nhập.";
  else if (!TENANT_MEMBER_USERNAME_REGEX.test(username)) {
    errors.username =
      "Tên đăng nhập 3–64 ký tự, bắt đầu bằng chữ thường, chỉ gồm chữ thường, số, dấu chấm, gạch dưới hoặc gạch ngang.";
  }
  if (input.role !== "member" && input.role !== "tenant_admin") {
    errors.role = "Vai trò không hợp lệ.";
  }
  return errors;
}
