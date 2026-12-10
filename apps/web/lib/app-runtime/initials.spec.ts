/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, it, expect } from "vitest";
import { getAppInitials } from "./initials";

describe("getAppInitials (Mục 17, ký hiệu thẻ app)", () => {
  it("lấy chữ cái đầu của 2 từ đầu khi tên có từ 2 từ trở lên", () => {
    expect(getAppInitials("Đề nghị mua sắm")).toBe("ĐN");
    expect(getAppInitials("Khách hàng")).toBe("KH");
    expect(getAppInitials("Quản lý kho vật tư")).toBe("QL");
    expect(getAppInitials("ERP Bán hàng")).toBe("EB");
  });

  it("lấy 2 chữ đầu khi tên chỉ có 1 từ", () => {
    expect(getAppInitials("DigiX")).toBe("DI");
    expect(getAppInitials("ERP")).toBe("ER");
    expect(getAppInitials("crm")).toBe("CR");
    expect(getAppInitials("Kho")).toBe("KH");
  });

  it("xử lý tên rỗng hoặc khoảng trắng thừa", () => {
    expect(getAppInitials("")).toBe("DX");
    expect(getAppInitials("   ")).toBe("DX");
    expect(getAppInitials("  Đề   nghị  ")).toBe("ĐN");
  });
});
