/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import React from "react";
import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import XemMauPage from "./page";

describe("XemMauPage", () => {
  it("render thanh điều khiển xem mẫu, dropdown chọn fixture và vai trò", () => {
    render(<XemMauPage />);

    expect(screen.getByText("Xem mẫu giao diện ứng dụng")).toBeDefined();
    expect(screen.getByLabelText("Chọn mẫu thử")).toBeDefined();
    expect(screen.getByLabelText("Chọn vai trò người dùng")).toBeDefined();
    expect(screen.getByRole("button", { name: /máy tính/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /điện thoại/i })).toBeDefined();
  });

  it("thay đổi fixture khi chọn từ dropdown", () => {
    render(<XemMauPage />);

    const fixtureSelect = screen.getByLabelText("Chọn mẫu thử");
    fireEvent.change(fixtureSelect, { target: { value: "crm-a" } });

    // Tên app đổi thành Khách hàng của đội kinh doanh
    expect(screen.getByText("Khách hàng của đội kinh doanh")).toBeDefined();
  });

  it("chuyển đổi viewport giữa máy tính và điện thoại (375px)", () => {
    render(<XemMauPage />);

    const phoneBtn = screen.getByRole("button", { name: /điện thoại/i });
    fireEvent.click(phoneBtn);

    const appRoot = screen.getByTestId("app-renderer-root");
    expect(appRoot.getAttribute("data-viewport")).toBe("375");
  });
});
