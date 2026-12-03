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
