/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

export interface AppRoleItem {
  code: string;
  name: string;
  isSystem: boolean;
}

export interface AppMembershipItem {
  membershipId: string;
  name: string | null;
  email: string | null;
  roles: string[];
}

export interface ManagedAppRoleResult {
  appId: string;
  membershipId: string;
  roleCode: string;
  status: "assigned" | "revoked";
}

export const APP_MEMBER_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
