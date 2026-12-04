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
import { randomInt, randomUUID } from "node:crypto";
import type {
  CreatedTenantMember,
  CreateTenantMemberInput,
  TenantMemberItem,
  TenantMemberPasswordResult,
  TenantMemberStatus,
  TenantMemberStatusResult,
} from "./types";

/**
 * Kho dữ liệu MẪU THỬ cho chế độ mock. Chỉ dùng dữ liệu bịa, không gọi Keycloak.
 */
interface MockTenantMember extends TenantMemberItem {
  username: string;
}

declare global {
  var __DIGIX_MOCK_TENANT_MEMBERS__:
    Map<string, Map<string, MockTenantMember>> | undefined;
}

const store: Map<
  string,
  Map<string, MockTenantMember>
> = globalThis.__DIGIX_MOCK_TENANT_MEMBERS__ ?? new Map();
globalThis.__DIGIX_MOCK_TENANT_MEMBERS__ = store;

function httpError(status: number, code: string, message: string): Error {
  const err = new Error(message) as Error & { status: number; code: string };
  err.status = status;
  err.code = code;
  return err;
}

function tenantStore(
  tenantId: string,
  currentUser: {
    membershipId: string;
    name?: string | null;
    email?: string | null;
  },
): Map<string, MockTenantMember> {
  let members = store.get(tenantId);
  if (!members) {
    members = new Map();
    const seed: MockTenantMember[] = [
      {
        membershipId: currentUser.membershipId,
        name: currentUser.name || "Quản trị viên (MẪU THỬ)",
        email: currentUser.email || "admin.mau@digix.local",
        status: "active",
        roles: ["tenant_admin"],
        joinedAt: "2026-11-20T08:00:00.000Z",
        username: "admin.mau",
      },
      {
        membershipId: "a1000000-0000-4000-8000-000000000101",
        name: "Trần Thị Mẫu (MẪU THỬ)",
        email: "mau.tran@digix.local",
        status: "active",
        roles: [],
        joinedAt: "2026-11-25T08:00:00.000Z",
        username: "mau.tran",
      },
      {
        membershipId: "a1000000-0000-4000-8000-000000000102",
        name: "Lê Văn Thử (MẪU THỬ)",
        email: "thu.le@digix.local",
        status: "suspended",
        roles: [],
        joinedAt: "2026-11-26T08:00:00.000Z",
        username: "thu.le",
      },
    ];
    for (const member of seed) members.set(member.membershipId, member);
    store.set(tenantId, members);
  }
  return members;
}

function mockPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  let value = "Mau-";
  for (let i = 0; i < 10; i += 1) value += alphabet[randomInt(alphabet.length)];
  return value;
}

function strip(member: MockTenantMember): TenantMemberItem {
  const { username: _username, ...rest } = member;
  void _username;
  return { ...rest, roles: [...rest.roles] };
}

export function listMockTenantMembers(
  tenantId: string,
  currentUser: {
    membershipId: string;
    name?: string | null;
    email?: string | null;
  },
): TenantMemberItem[] {
  return [...tenantStore(tenantId, currentUser).values()]
    .filter((member) => member.status !== "removed")
    .map(strip);
}

export function createMockTenantMember(
  tenantId: string,
  currentUser: {
    membershipId: string;
    name?: string | null;
    email?: string | null;
  },
  input: CreateTenantMemberInput,
): CreatedTenantMember {
  const members = tenantStore(tenantId, currentUser);
  for (const member of members.values()) {
    if (member.email === input.email) {
      throw httpError(409, "EMAIL_TAKEN", "Email is already taken.");
    }
    if (member.username === input.username) {
      throw httpError(409, "USERNAME_TAKEN", "Username is already taken.");
    }
  }
  const member: MockTenantMember = {
    membershipId: randomUUID(),
    name: `${input.lastName} ${input.firstName}`,
    email: input.email,
    status: "active",
    roles: input.role === "tenant_admin" ? ["tenant_admin"] : [],
    joinedAt: new Date().toISOString(),
    username: input.username,
  };
  members.set(member.membershipId, member);
  return {
    member: strip(member),
    username: input.username,
    temporaryPassword: mockPassword(),
  };
}

export function updateMockTenantMemberStatus(
  tenantId: string,
  currentUser: {
    membershipId: string;
    name?: string | null;
    email?: string | null;
  },
  membershipId: string,
  status: Exclude<TenantMemberStatus, "invited">,
): TenantMemberStatusResult {
  if (membershipId === currentUser.membershipId) {
    throw httpError(
      409,
      "CANNOT_CHANGE_OWN_MEMBERSHIP",
      "Cannot change own membership.",
    );
  }
  const members = tenantStore(tenantId, currentUser);
  const member = members.get(membershipId);
  if (!member) throw httpError(404, "MEMBERSHIP_NOT_FOUND", "Not found.");
  if (member.status === "removed") {
    throw httpError(409, "MEMBER_STATUS_LOCKED", "Removed membership.");
  }
  if (member.status === status) return { membershipId, status, changed: false };
  if (member.roles.includes("tenant_admin") && status !== "active") {
    const otherAdmins = [...members.values()].filter(
      (m) =>
        m.membershipId !== membershipId &&
        m.status === "active" &&
        m.roles.includes("tenant_admin"),
    );
    if (otherAdmins.length === 0) {
      throw httpError(409, "LAST_TENANT_ADMIN", "Last admin.");
    }
  }
  member.status = status;
  return { membershipId, status, changed: true };
}

export function resetMockTenantMemberPassword(
  tenantId: string,
  currentUser: {
    membershipId: string;
    name?: string | null;
    email?: string | null;
  },
  membershipId: string,
): TenantMemberPasswordResult {
  if (membershipId === currentUser.membershipId) {
    throw httpError(409, "USE_ACCOUNT_PAGE", "Use account page.");
  }
  const member = tenantStore(tenantId, currentUser).get(membershipId);
  if (!member || member.status === "removed") {
    throw httpError(404, "MEMBERSHIP_NOT_FOUND", "Not found.");
  }
  return { membershipId, temporaryPassword: mockPassword() };
}
