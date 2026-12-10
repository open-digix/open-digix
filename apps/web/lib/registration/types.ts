/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

export interface TenantRegistrationAdminInput {
  firstName: string;
  lastName: string;
  email: string;
  username: string;
  password?: string;
}

export interface TenantRegistrationInput {
  tenantName: string;
  tenantSlug: string;
  admin: TenantRegistrationAdminInput;
}

export type RegistrationErrorCode =
  | "TENANT_SLUG_TAKEN"
  | "EMAIL_TAKEN"
  | "USERNAME_TAKEN"
  | "VALIDATION_FAILED"
  | "RATE_LIMITED"
  | "UNAVAILABLE";

export type RegistrationTargetField =
  | "tenantName"
  | "tenantSlug"
  | "firstName"
  | "lastName"
  | "email"
  | "username"
  | "password"
  | "admin"
  | "general";

export interface TenantRegistrationSuccess {
  ok: true;
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  username: string;
}

export interface TenantRegistrationFailure {
  ok: false;
  code: RegistrationErrorCode;
  message: string;
  field: RegistrationTargetField;
  fieldErrors?: Partial<Record<RegistrationTargetField, string>>;
}

export type TenantRegistrationResult =
  | TenantRegistrationSuccess
  | TenantRegistrationFailure;
