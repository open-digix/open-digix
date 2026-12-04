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
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";

const mockList = vi.fn();
const mockCreate = vi.fn();
const mockUpdate = vi.fn();
const mockReset = vi.fn();

vi.mock("../../lib/tenant-members/actions", () => ({
  listTenantMembersAction: (...args: unknown[]) => mockList(...args),
  createTenantMemberAction: (...args: unknown[]) => mockCreate(...args),
  updateTenantMemberStatusAction: (...args: unknown[]) => mockUpdate(...args),
  resetTenantMemberPasswordAction: (...args: unknown[]) => mockReset(...args),
}));

import TenantMembersPanel from "./TenantMembersPanel";

const SELF = "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d";
const OTHER = "a1000000-0000-4000-8000-000000000011";

const rows = [
  {
    membershipId: SELF,
    name: "Quản trị MẪU THỬ",
    email: "admin@digix.local",
    status: "active",
    roles: ["tenant_admin"],
    joinedAt: "x",
  },
  {
    membershipId: OTHER,
    name: "Nhân viên MẪU THỬ",
    email: "nv@digix.local",
    status: "active",
    roles: [],
    joinedAt: "x",
  },
];

describe("TenantMembersPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockList.mockResolvedValue({ ok: true, data: rows });
  });

  it("hiện danh sách, không có nút thao tác cho chính mình", async () => {
    render(<TenantMembersPanel currentMembershipId={SELF} />);
    const table = await screen.findByTestId("tenant-members-table");
    expect(within(table).getByText("Quản trị doanh nghiệp")).toBeTruthy();
    expect(within(table).getAllByText("Thành viên").length).toBeGreaterThan(1);
    expect(screen.queryByTestId("btn-suspend-member-0")).toBeNull();
    expect(screen.getByTestId("btn-suspend-member-1")).toBeTruthy();
    expect(screen.queryByText(SELF)).toBeNull();
  });

  it("thêm thành viên, gợi ý tên đăng nhập và hiện mật khẩu tạm một lần", async () => {
    mockCreate.mockResolvedValueOnce({
      ok: true,
      data: {
        member: {
          membershipId: "new",
          name: "Trần Mẫu",
          email: "mau.tran@x.vn",
          status: "active",
          roles: [],
          joinedAt: "x",
        },
        username: "mau.tran",
        temporaryPassword: "Mau-TamThoi-23",
      },
    });
    render(<TenantMembersPanel currentMembershipId={SELF} />);
    await screen.findByTestId("tenant-members-table");

    fireEvent.click(screen.getByTestId("btn-open-add-member"));
    fireEvent.change(screen.getByLabelText("Họ và tên đệm"), {
      target: { value: "Trần" },
    });
    fireEvent.change(screen.getByLabelText("Tên"), {
      target: { value: "Mẫu" },
    });
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "Mau.Tran@x.vn" },
    });
    expect(
      (screen.getByLabelText("Tên đăng nhập") as HTMLInputElement).value,
    ).toBe("mau.tran");

    fireEvent.click(screen.getByTestId("btn-submit-add-member"));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(mockCreate.mock.calls[0][0]).toEqual({
      lastName: "Trần",
      firstName: "Mẫu",
      email: "Mau.Tran@x.vn",
      username: "mau.tran",
      role: "member",
    });
    expect(
      await screen.findByTestId("temporary-password-value"),
    ).toHaveTextContent("Mau-TamThoi-23");

    fireEvent.click(screen.getByTestId("btn-close-temporary-password"));
    await waitFor(() =>
      expect(screen.queryByTestId("temporary-password-value")).toBeNull(),
    );
  });

  it("chặn gửi khi form thiếu thông tin", async () => {
    render(<TenantMembersPanel currentMembershipId={SELF} />);
    await screen.findByTestId("tenant-members-table");
    fireEvent.click(screen.getByTestId("btn-open-add-member"));
    fireEvent.click(screen.getByTestId("btn-submit-add-member"));
    expect(await screen.findByText("Vui lòng nhập email.")).toBeTruthy();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("hiện lỗi email trùng ngay dưới ô email", async () => {
    mockCreate.mockResolvedValueOnce({
      ok: false,
      code: "EMAIL_TAKEN",
      error: "Email này đã có tài khoản trong hệ thống.",
      fieldErrors: { email: "Email này đã có tài khoản trong hệ thống." },
    });
    render(<TenantMembersPanel currentMembershipId={SELF} />);
    await screen.findByTestId("tenant-members-table");
    fireEvent.click(screen.getByTestId("btn-open-add-member"));
    fireEvent.change(screen.getByLabelText("Họ và tên đệm"), {
      target: { value: "Lê" },
    });
    fireEvent.change(screen.getByLabelText("Tên"), {
      target: { value: "Thử" },
    });
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "nhanvien@digix.local" },
    });
    fireEvent.click(screen.getByTestId("btn-submit-add-member"));
    expect(
      await screen.findAllByText("Email này đã có tài khoản trong hệ thống."),
    ).toHaveLength(2);
  });

  it("tạm khóa sau khi xác nhận và tải lại danh sách", async () => {
    mockUpdate.mockResolvedValueOnce({
      ok: true,
      data: { membershipId: OTHER, status: "suspended", changed: true },
    });
    render(<TenantMembersPanel currentMembershipId={SELF} />);
    await screen.findByTestId("tenant-members-table");
    fireEvent.click(screen.getByTestId("btn-suspend-member-1"));
    const confirm = await screen.findByTestId("btn-confirm-member-action");
    expect(confirm.className).toContain("danger");
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(mockUpdate).toHaveBeenCalledWith(OTHER, "suspended"),
    );
    expect(
      await screen.findByTestId("tenant-members-success"),
    ).toHaveTextContent("Đã tạm khóa Nhân viên MẪU THỬ.");
    expect(mockList).toHaveBeenCalledTimes(2);
  });

  it("đặt lại mật khẩu hiện mật khẩu tạm, lỗi thì hiện thông báo", async () => {
    mockReset.mockResolvedValueOnce({
      ok: true,
      data: { membershipId: OTHER, temporaryPassword: "Mau-Moi-456" },
    });
    render(<TenantMembersPanel currentMembershipId={SELF} />);
    await screen.findByTestId("tenant-members-table");
    fireEvent.click(screen.getByTestId("btn-reset-password-1"));
    const resetConfirm = await screen.findByTestId("btn-confirm-member-action");
    expect(resetConfirm.className).toContain("primary");
    fireEvent.click(resetConfirm);
    expect(
      await screen.findByTestId("temporary-password-value"),
    ).toHaveTextContent("Mau-Moi-456");
    fireEvent.click(screen.getByTestId("btn-close-temporary-password"));

    mockReset.mockResolvedValueOnce({
      ok: false,
      code: "MEMBER_SHARED_ACCOUNT",
      error: "Tài khoản này còn thuộc doanh nghiệp khác",
    });
    fireEvent.click(screen.getByTestId("btn-reset-password-1"));
    fireEvent.click(await screen.findByTestId("btn-confirm-member-action"));
    expect(await screen.findByTestId("tenant-members-error")).toHaveTextContent(
      "doanh nghiệp khác",
    );
  });

  it("báo lỗi khi tải danh sách thất bại", async () => {
    mockList.mockResolvedValueOnce({
      ok: false,
      error: "Chỉ quản trị doanh nghiệp mới quản lý được thành viên.",
    });
    render(<TenantMembersPanel currentMembershipId={SELF} />);
    expect(await screen.findByTestId("tenant-members-error")).toHaveTextContent(
      "Chỉ quản trị",
    );
  });
});
