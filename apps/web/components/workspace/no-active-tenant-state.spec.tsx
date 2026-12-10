/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import React from "react";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import NoActiveTenantState from "./NoActiveTenantState";

const tenant = {
  id: "t1",
  slug: "demo-a",
  name: "Doanh nghiệp MẪU THỬ",
  status: "active",
};

describe("NoActiveTenantState", () => {
  it("báo tạm khóa kèm tên doanh nghiệp và có nút đăng xuất", () => {
    render(
      <NoActiveTenantState
        memberships={[{ id: "m1", status: "suspended", tenant, roles: [] }]}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Tài khoản đang bị tạm khóa",
    );
    expect(screen.getByText(/Doanh nghiệp MẪU THỬ/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Đăng xuất" }),
    ).toBeInTheDocument();
  });

  it("báo chưa được cấp quyền khi không còn thành viên nào", () => {
    render(
      <NoActiveTenantState
        memberships={[{ id: "m1", status: "removed", tenant, roles: [] }]}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("chưa được cấp quyền");
  });

  it("báo doanh nghiệp ngừng hoạt động", () => {
    render(
      <NoActiveTenantState
        memberships={[
          {
            id: "m1",
            status: "active",
            tenant: { ...tenant, status: "suspended" },
            roles: [],
          },
        ]}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("tạm ngừng hoạt động");
  });
});
