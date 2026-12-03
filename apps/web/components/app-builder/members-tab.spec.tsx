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
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const mockListRolesAndMembers = vi.fn();
const mockAssignRole = vi.fn();
const mockRevokeRole = vi.fn();

vi.mock("../../lib/app-members/actions", () => ({
  listAppRolesAndMembersAction: (...args: unknown[]) =>
    mockListRolesAndMembers(...args),
  assignAppMemberRoleAction: (...args: unknown[]) => mockAssignRole(...args),
  revokeAppMemberRoleAction: (...args: unknown[]) => mockRevokeRole(...args),
}));

import MembersTab from "./MembersTab";

const APP_ID = "5e843f69-13b6-4905-a36c-58361a4d8c63";
const SELF_MEM_ID = "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d";
const OTHER_MEM_ID = "a1000000-0000-4000-8000-000000000011";

describe("MembersTab (#150 Thành viên & vai trò)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListRolesAndMembers.mockResolvedValue({
      ok: true,
      roles: [
        { code: "designer", name: "Designer", isSystem: true },
        { code: "publisher", name: "Publisher", isSystem: true },
        { code: "buyer", name: "Buyer", isSystem: false },
        { code: "custom_auditor", name: "custom_auditor", isSystem: false },
      ],
      memberships: [
        {
          membershipId: SELF_MEM_ID,
          name: "Admin Doanh Nghiệp",
          email: "admin@digix.local",
          roles: ["designer", "publisher"],
        },
        {
          membershipId: OTHER_MEM_ID,
          name: "Nguyễn Minh Quân",
          email: "quan@digix.local",
          roles: ["custom_auditor"],
        },
      ],
    });
  });

  it("hiển thị bảng không lộ membershipId, tìm kiếm, gán vai trò theo 2 nhóm và cảnh báo khi tự gỡ designer/publisher", async () => {
    mockAssignRole.mockResolvedValueOnce({
      ok: true,
      result: {
        appId: APP_ID,
        membershipId: OTHER_MEM_ID,
        roleCode: "buyer",
        status: "assigned",
      },
    });
    mockRevokeRole.mockResolvedValueOnce({
      ok: true,
      result: {
        appId: APP_ID,
        membershipId: SELF_MEM_ID,
        roleCode: "publisher",
        status: "revoked",
      },
    });

    const { container } = render(
      <MembersTab
        appId={APP_ID}
        appName="ERP Vật tư"
        currentMembershipId={SELF_MEM_ID}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("members-table")).toBeTruthy();
    });

    // Không lộ membershipId
    expect(container.textContent).not.toContain(SELF_MEM_ID);
    expect(container.textContent).not.toContain(OTHER_MEM_ID);
    // Vai trò lạ hiện mã gốc
    expect(container.textContent).toContain("custom_auditor");

    // Tìm kiếm theo email
    fireEvent.change(screen.getByTestId("members-search-input"), {
      target: { value: "quan@digix" },
    });
    expect(screen.getAllByRole("row")).toHaveLength(2); // header + 1 dòng

    // Mở hộp gán vai trò cho Nguyễn Minh Quân -> kiểm tra 2 nhóm optgroup
    fireEvent.click(screen.getByTestId("btn-open-assign-role-0"));
    const select = screen.getByTestId("select-app-role-to-assign");
    const optgroups = Array.from(select.querySelectorAll("optgroup")).map((g) =>
      g.getAttribute("label"),
    );
    expect(optgroups).toEqual(["Vai trò nghiệp vụ", "Quyền thiết kế"]);

    fireEvent.change(select, { target: { value: "buyer" } });
    fireEvent.click(screen.getByTestId("btn-confirm-assign-role"));
    await waitFor(() => {
      expect(mockAssignRole).toHaveBeenCalledWith(APP_ID, OTHER_MEM_ID, "buyer");
      expect(screen.getByTestId("members-success-banner").textContent).toContain(
        "Đã gán vai trò",
      );
    });

    // Xóa tìm kiếm để hiện lại Admin và thử tự gỡ publisher -> phải hiện cảnh báo tự gỡ
    fireEvent.change(screen.getByTestId("members-search-input"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("btn-revoke-role-0-publisher"));
    expect(screen.getByTestId("self-revoke-warning").textContent).toContain(
      "mất quyền",
    );

    fireEvent.click(screen.getByTestId("btn-confirm-revoke-role"));
    await waitFor(() => {
      expect(mockRevokeRole).toHaveBeenCalledWith(APP_ID, SELF_MEM_ID, "publisher");
    });
  });

  it("hiện hướng dẫn xuất bản + nút sang thẻ Xuất bản khi chưa có vai trò nghiệp vụ", async () => {
    const onJumpToPublishTab = vi.fn();
    mockListRolesAndMembers.mockResolvedValueOnce({
      ok: true,
      roles: [
        { code: "designer", name: "Designer", isSystem: true },
        { code: "publisher", name: "Publisher", isSystem: true },
      ],
      memberships: [],
    });

    render(
      <MembersTab
        appId={APP_ID}
        appName="App Nháp Mới"
        onJumpToPublishTab={onJumpToPublishTab}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("members-no-business-roles-notice")).toBeTruthy();
    });
    expect(
      screen.getByTestId("members-no-business-roles-notice").textContent,
    ).toContain("Xuất bản ứng dụng để tạo vai trò nghiệp vụ");

    fireEvent.click(screen.getByTestId("btn-jump-to-publish-from-members"));
    expect(onJumpToPublishTab).toHaveBeenCalledTimes(1);
  });
});
