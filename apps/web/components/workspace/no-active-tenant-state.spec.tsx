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
