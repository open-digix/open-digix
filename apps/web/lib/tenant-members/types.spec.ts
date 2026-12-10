/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, it, expect } from "vitest";
import { suggestUsernameFromEmail, validateCreateTenantMember } from "./types";

describe("suggestUsernameFromEmail", () => {
  it("bỏ dấu, chữ thường và ký tự lạ", () => {
    expect(suggestUsernameFromEmail("Đặng.Thùy+demo@x.vn")).toBe(
      "dang.thuydemo",
    );
    expect(suggestUsernameFromEmail("12ab@x.vn")).toBe("");
    expect(suggestUsernameFromEmail("9minh@x.vn")).toBe("minh");
  });
});

describe("validateCreateTenantMember", () => {
  const ok = {
    lastName: "Nguyễn",
    firstName: "An",
    email: "an@x.vn",
    username: "an.nguyen",
    role: "member" as const,
  };
  it("chấp nhận dữ liệu hợp lệ", () => {
    expect(validateCreateTenantMember(ok)).toEqual({});
  });
  it("báo lỗi từng ô", () => {
    const errors = validateCreateTenantMember({
      lastName: "",
      firstName: " ",
      email: "x",
      username: "A b",
      role: "member",
    });
    expect(Object.keys(errors).sort()).toEqual([
      "email",
      "firstName",
      "lastName",
      "username",
    ]);
  });
});
