/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

"use server";

import type {
  TenantRegistrationInput,
  TenantRegistrationResult,
  RegistrationErrorCode,
  RegistrationTargetField,
} from "./types";
import { getRegistrationErrorMessage } from "./messages";

export async function registerTenantAction(
  input: TenantRegistrationInput,
): Promise<TenantRegistrationResult> {
  const internalUrl = process.env.API_INTERNAL_URL ?? "http://localhost:3001";
  try {
    const res = await fetch(`${internalUrl}/v1/public/tenant-registrations`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        tenantName: input.tenantName,
        tenantSlug: input.tenantSlug,
        admin: {
          firstName: input.admin.firstName,
          lastName: input.admin.lastName,
          email: input.admin.email,
          username: input.admin.username,
          password: input.admin.password,
        },
      }),
      cache: "no-store",
    });

    if (res.ok) {
      const data = await res.json();
      return {
        ok: true,
        tenantId: data.tenantId ?? "tenant-" + input.tenantSlug,
        tenantSlug: data.tenantSlug ?? input.tenantSlug,
        tenantName: input.tenantName,
        username: data.username ?? input.admin.username,
      };
    }

    if (res.status === 429) {
      const mapping = getRegistrationErrorMessage("RATE_LIMITED");
      return {
        ok: false,
        code: "RATE_LIMITED",
        message: mapping.message,
        field: "general",
      };
    }

    if (res.status >= 500) {
      const mapping = getRegistrationErrorMessage("UNAVAILABLE");
      return {
        ok: false,
        code: "UNAVAILABLE",
        message: mapping.message,
        field: "general",
      };
    }

    const errJson = await res.json().catch(() => ({}));
    const code = (errJson?.error?.code as RegistrationErrorCode) || "UNAVAILABLE";
    const mapping = getRegistrationErrorMessage(code);

    // Xử lý VALIDATION_FAILED với error.issues: [{ path, message }]
    if (code === "VALIDATION_FAILED" && Array.isArray(errJson?.error?.issues)) {
      const fieldErrors: Partial<Record<RegistrationTargetField, string>> = {};
      const genericMsg = "Giá trị chưa hợp lệ, vui lòng kiểm tra lại.";
      for (const issue of errJson.error.issues) {
        const path = issue?.path;
        if (path === "/tenantName") fieldErrors.tenantName = genericMsg;
        else if (path === "/tenantSlug") fieldErrors.tenantSlug = genericMsg;
        else if (path === "/admin") fieldErrors.admin = "Thông tin tài khoản quản trị chưa hợp lệ.";
        else if (path === "/admin/firstName") fieldErrors.firstName = genericMsg;
        else if (path === "/admin/lastName") fieldErrors.lastName = genericMsg;
        else if (path === "/admin/email") fieldErrors.email = genericMsg;
        else if (path === "/admin/username") fieldErrors.username = genericMsg;
        else if (path === "/admin/password") fieldErrors.password = genericMsg;
      }

      const firstField = Object.keys(fieldErrors)[0] as RegistrationTargetField | undefined;
      return {
        ok: false,
        code: "VALIDATION_FAILED",
        message: mapping.message,
        field: firstField || "general",
        fieldErrors: Object.keys(fieldErrors).length > 0 ? fieldErrors : undefined,
      };
    }

    return {
      ok: false,
      code,
      message: mapping.message,
      field: mapping.field,
    };
  } catch {
    const mapping = getRegistrationErrorMessage("UNAVAILABLE");
    return {
      ok: false,
      code: "UNAVAILABLE",
      message: mapping.message,
      field: mapping.field,
    };
  }
}
