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
  assignMockAppRole,
  getMockPublishedVersion,
  hasMockAppRole,
} from "../app-config/mock-store";
import { getRoleLabel } from "../tenant/types";
import type {
  AppMembershipItem,
  AppRoleItem,
  ManagedAppRoleResult,
} from "./types";

interface MockMemberRecord {
  membershipId: string;
  name: string;
  email: string;
  rolesByApp: Map<string, Set<string>>;
}

declare global {
  var __DIGIX_MOCK_APP_MEMBERS__:
    | Map<string, Map<string, MockMemberRecord>>
    | undefined;
}

const mockMembersStore: Map<string, Map<string, MockMemberRecord>> =
  globalThis.__DIGIX_MOCK_APP_MEMBERS__ ?? new Map();

globalThis.__DIGIX_MOCK_APP_MEMBERS__ = mockMembersStore;

const ERP_SEED_ID = "11111111-1111-4111-8111-111111111111";
const CRM_SEED_ID = "22222222-2222-4222-8222-222222222222";

function createHttpError(status: number, code: string, message: string): Error {
  const err = new Error(message);
  (err as unknown as { status: number; code: string }).status = status;
  (err as unknown as { code: string }).code = code;
  return err;
}

function getTenantMembers(
  tenantId: string,
  currentUser?: { membershipId: string; name?: string | null; email?: string | null },
): Map<string, MockMemberRecord> {
  let members = mockMembersStore.get(tenantId);
  if (!members) {
    members = new Map<string, MockMemberRecord>();
    members.set("m1000000-0000-4000-8000-000000000001", {
      membershipId: "m1000000-0000-4000-8000-000000000001".replace("m", "a"),
      name: "Nguyễn Minh Quân (MẪU THỬ)",
      email: "quan.mau@digix.local",
      rolesByApp: new Map([
        [ERP_SEED_ID, new Set(["buyer"])],
        [CRM_SEED_ID, new Set(["sales"])],
      ]),
    });
    // Đảm bảo key khớp membershipId chuẩn UUID
    const quanId = "a1000000-0000-4000-8000-000000000011";
    const vyId = "a1000000-0000-4000-8000-000000000012";
    const namId = "a1000000-0000-4000-8000-000000000013";
    members.clear();
    members.set(quanId, {
      membershipId: quanId,
      name: "Nguyễn Minh Quân (MẪU THỬ)",
      email: "quan.mau@digix.local",
      rolesByApp: new Map([
        [ERP_SEED_ID, new Set(["buyer"])],
        [CRM_SEED_ID, new Set(["sales"])],
      ]),
    });
    members.set(vyId, {
      membershipId: vyId,
      name: "Trần Thảo Vy (MẪU THỬ)",
      email: "vy.mau@digix.local",
      rolesByApp: new Map([[ERP_SEED_ID, new Set(["approver"])]]),
    });
    members.set(namId, {
      membershipId: namId,
      name: "Lê Hoàng Nam (MẪU THỬ)",
      email: "nam.mau@digix.local",
      rolesByApp: new Map(),
    });
    mockMembersStore.set(tenantId, members);
  }

  if (currentUser?.membershipId && !members.has(currentUser.membershipId)) {
    members.set(currentUser.membershipId, {
      membershipId: currentUser.membershipId,
      name: currentUser.name
        ? `${currentUser.name} (MẪU THỬ)`
        : "Quản trị viên hiện tại (MẪU THỬ)",
      email: currentUser.email || "admin.mau@digix.local",
      rolesByApp: new Map([
        [ERP_SEED_ID, new Set(["designer", "publisher"])],
        [CRM_SEED_ID, new Set(["designer", "publisher"])],
      ]),
    });
  }

  return members;
}

export function listMockAppRoles(
  tenantId: string,
  appId: string,
): AppRoleItem[] {
  const systemRoles: AppRoleItem[] = [
    { code: "designer", name: "Người thiết kế", isSystem: true },
    { code: "publisher", name: "Người xuất bản", isSystem: true },
  ];

  // Vai trò nghiệp vụ lấy từ roles[] của bản ĐÃ XUẤT BẢN (giống syncApplicationRoles ở PR #149)
  const published = getMockPublishedVersion(tenantId, appId, 1);
  if (!published || !Array.isArray(published.roles)) {
    return systemRoles;
  }

  const businessRoles: AppRoleItem[] = [];
  const seen = new Set<string>(["designer", "publisher"]);
  for (const r of published.roles) {
    const code = (r?.id || "").trim();
    if (!code || seen.has(code)) continue;
    seen.add(code);
    businessRoles.push({
      code,
      name: getRoleLabel(code),
      isSystem: false,
    });
  }

  return [...systemRoles, ...businessRoles];
}

export function listMockAppMemberships(
  tenantId: string,
  appId: string,
  currentUser?: { membershipId: string; name?: string | null; email?: string | null },
): AppMembershipItem[] {
  const members = getTenantMembers(tenantId, currentUser);
  const result: AppMembershipItem[] = [];

  for (const m of members.values()) {
    const roleSet = new Set(m.rolesByApp.get(appId) ?? []);
    if (hasMockAppRole(tenantId, appId, m.membershipId, "publisher")) {
      roleSet.add("publisher");
    }
    if (hasMockAppRole(tenantId, appId, m.membershipId, "designer")) {
      roleSet.add("designer");
    }
    result.push({
      membershipId: m.membershipId,
      name: m.name,
      email: m.email,
      roles: [...roleSet].sort(),
    });
  }

  return result.sort((a, b) => (a.name || "").localeCompare(b.name || "", "vi"));
}

export function assignMockMemberRole(
  tenantId: string,
  appId: string,
  membershipId: string,
  roleCode: string,
  currentUser?: { membershipId: string; name?: string | null; email?: string | null },
): ManagedAppRoleResult {
  const members = getTenantMembers(tenantId, currentUser);
  const member = members.get(membershipId);
  if (!member) {
    throw createHttpError(
      404,
      "MEMBERSHIP_NOT_FOUND",
      "Không tìm thấy thành viên đang hoạt động trong doanh nghiệp.",
    );
  }
  const availableRoles = listMockAppRoles(tenantId, appId);
  if (!availableRoles.some((r) => r.code === roleCode)) {
    throw createHttpError(
      422,
      "APP_ROLE_NOT_FOUND",
      "Vai trò này chưa tồn tại trên ứng dụng. Hãy xuất bản ứng dụng để đồng bộ vai trò.",
    );
  }

  let roleSet = member.rolesByApp.get(appId);
  if (!roleSet) {
    roleSet = new Set<string>();
    member.rolesByApp.set(appId, roleSet);
  }
  roleSet.add(roleCode);

  // Đồng bộ với app-config mock store cho designer/publisher
  assignMockAppRole(tenantId, appId, membershipId, roleCode);

  return {
    appId,
    membershipId,
    roleCode,
    status: "assigned",
  };
}

export function revokeMockMemberRole(
  tenantId: string,
  appId: string,
  membershipId: string,
  roleCode: string,
  currentUser?: { membershipId: string; name?: string | null; email?: string | null },
): ManagedAppRoleResult {
  const members = getTenantMembers(tenantId, currentUser);
  const member = members.get(membershipId);
  if (!member) {
    throw createHttpError(
      404,
      "MEMBERSHIP_NOT_FOUND",
      "Không tìm thấy thành viên đang hoạt động trong doanh nghiệp.",
    );
  }
  const availableRoles = listMockAppRoles(tenantId, appId);
  if (!availableRoles.some((r) => r.code === roleCode)) {
    throw createHttpError(
      422,
      "APP_ROLE_NOT_FOUND",
      "Vai trò này chưa tồn tại trên ứng dụng.",
    );
  }

  const roleSet = member.rolesByApp.get(appId);
  if (!roleSet || !roleSet.has(roleCode)) {
    throw createHttpError(
      404,
      "APP_ROLE_ASSIGNMENT_NOT_FOUND",
      "Thành viên hiện không có vai trò này.",
    );
  }
  roleSet.delete(roleCode);

  return {
    appId,
    membershipId,
    roleCode,
    status: "revoked",
  };
}
