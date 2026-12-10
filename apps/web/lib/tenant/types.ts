/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

export interface MeUser {
  id: string;
  subject: string;
  email: string | null;
  displayName: string | null;
  status: string;
}

export interface MeTenant {
  id: string;
  slug: string;
  name: string;
  status: string;
}

export interface MeMembership {
  id: string;
  status: string;
  tenant: MeTenant;
  roles: string[];
}

export interface MeResponse {
  user: MeUser;
  memberships: MeMembership[];
  activeMembership: MeMembership | null;
}

export interface TenantContext {
  me: MeResponse;
  activeMemberships: MeMembership[];
  currentMembership: MeMembership | null;
  currentTenant: MeTenant | null;
  roles: string[];
  needsTenantSelection: boolean;
}

export const ROLE_LABELS: Record<string, string> = {
  employee: "Nhân viên",
  manager: "Quản lý",
  designer: "Thiết kế",
  publisher: "Xuất bản",
  tenant_admin: "Quản trị doanh nghiệp",
  admin: "Quản trị viên",
  owner: "Chủ sở hữu",
  buyer: "Người mua hàng",
  approver: "Người duyệt",
  warehouse: "Thủ kho",
  sales: "Nhân viên kinh doanh",
  hr_manager: "Quản lý nhân sự",
  hr_employee: "Nhân viên",
  attendance_manager: "Quản lý chấm công",
  attendance_employee: "Nhân viên chấm công",
  viewer: "Người xem",
  payroll_maker: "Người lập lương",
  payroll_approver: "Người duyệt lương",
};

export function getRoleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role;
}
