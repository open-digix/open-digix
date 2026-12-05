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

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import RoleVisibilityPicker from "./RoleVisibilityPicker";

const ROLES = [
  { id: "buyer", permissions: [] },
  { id: "approver", permissions: [] },
  { id: "warehouse", permissions: [] },
];

describe("RoleVisibilityPicker", () => {
  it("mac dinh hien lua chon 'Tat ca' va tom tat ai dang thay", () => {
    render(
      <RoleVisibilityPicker
        title="Ai được thấy trang này trên menu?"
        roles={ROLES}
        value={undefined}
        allLabel="Tất cả vai trò"
        isAll={true}
        allValue={undefined}
        effectiveRoleIds={["buyer", "approver", "warehouse"]}
        canEdit={true}
        issueField="page-0-visibleToRoles"
        onChange={() => {}}
      />,
    );
    expect(screen.getByLabelText("Tất cả vai trò")).toBeChecked();
    expect(screen.queryByLabelText("Người mua hàng")).not.toBeInTheDocument();
    expect(screen.getByTestId("page-0-visibleToRoles-summary").textContent).toContain(
      "Đang hiện cho:",
    );
  });

  it("chon 'Chi cac vai tro toi chon' thi giu nguyen danh sach dang thay va hien o chon", () => {
    const onChange = vi.fn();
    render(
      <RoleVisibilityPicker
        title="Ai được thấy thành phần này?"
        roles={ROLES}
        value={undefined}
        allLabel='Mọi vai trò có quyền "Yêu cầu mua: Duyệt"'
        isAll={true}
        allValue={undefined}
        effectiveRoleIds={["approver"]}
        disabledReason={(id) => (id === "approver" ? undefined : "Vai trò này chưa có quyền")}
        canEdit={true}
        issueField="page-0-comp-1-visibleToRoles"
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByLabelText("Chỉ các vai trò tôi chọn"));
    expect(onChange).toHaveBeenCalledWith(["approver"], "custom");
    // Vai trò thiếu quyền bị khoá, kèm lý do
    const buyer = screen.getByLabelText("Người mua hàng");
    expect(buyer).toBeDisabled();
    expect(buyer.closest("label")).toHaveAttribute("title", "Vai trò này chưa có quyền");
  });

  it("khong cho bo vai tro cuoi cung khi dang chon tung vai tro", () => {
    render(
      <RoleVisibilityPicker
        title="Ai được thấy trang này trên menu?"
        roles={ROLES}
        value={["buyer"]}
        allLabel="Tất cả vai trò"
        isAll={false}
        allValue={undefined}
        effectiveRoleIds={["buyer"]}
        canEdit={true}
        issueField="page-0-visibleToRoles"
        onChange={() => {}}
      />,
    );
    expect(screen.getByLabelText("Người mua hàng")).toBeDisabled();
    expect(screen.getByLabelText("Người duyệt")).not.toBeDisabled();
  });
  it("khong ai thay duoc thi noi ro sai o dau", () => {
    render(
      <RoleVisibilityPicker
        title="Ai được thấy thành phần này?"
        roles={ROLES}
        value={undefined}
        allLabel='Mọi vai trò có quyền "Vật tư: Tạo"'
        isAll={true}
        allValue={undefined}
        effectiveRoleIds={[]}
        emptyReason='Chưa vai trò nào có quyền "Vật tư: Tạo". Vào thẻ Vai trò, tick quyền này cho ít nhất 1 vai trò.'
        canEdit={true}
        issueField="page-0-comp-0-visibleToRoles"
        onChange={() => {}}
      />,
    );
    expect(screen.getByTestId("page-0-comp-0-visibleToRoles-summary").textContent).toContain(
      "Vào thẻ Vai trò",
    );
  });

  it("khong giu che do tuy chon cua picker khi chuyen sang trang khac", () => {
    const { rerender } = render(
      <RoleVisibilityPicker
        title="Ai Ä‘Æ°á»£c tháº¥y trang nÃ y trÃªn menu?"
        roles={ROLES}
        value={undefined}
        allLabel="Táº¥t cáº£ vai trÃ²"
        isAll={true}
        allValue={undefined}
        effectiveRoleIds={ROLES.map((role) => role.id)}
        canEdit={true}
        issueField="page-0-visibleToRoles"
        onChange={() => {}}
      />,
    );

    fireEvent.click(screen.getAllByRole("radio")[1]!);

    rerender(
      <RoleVisibilityPicker
        title="Ai Ä‘Æ°á»£c tháº¥y trang nÃ y trÃªn menu?"
        roles={ROLES}
        value={undefined}
        allLabel="Táº¥t cáº£ vai trÃ²"
        isAll={true}
        allValue={undefined}
        effectiveRoleIds={ROLES.map((role) => role.id)}
        canEdit={true}
        issueField="page-1-visibleToRoles"
        onChange={() => {}}
      />,
    );

    const radios = screen.getAllByRole("radio");
    expect(radios[0]).toBeChecked();
    expect(radios[1]).not.toBeChecked();
  });

  it("giu radio tuy chon khi danh sach trung voi danh sach tu dong", () => {
    render(
      <RoleVisibilityPicker
        title="Ai Ä‘Æ°á»£c tháº¥y thÃ nh pháº§n nÃ y?"
        roles={ROLES}
        value={["approver"]}
        visibilityMode="custom"
        allLabel='Má»i vai trÃ² cÃ³ quyá»n "YÃªu cáº§u mua: Duyá»‡t"'
        isAll={true}
        allValue={["approver"]}
        effectiveRoleIds={["approver"]}
        canEdit={true}
        issueField="page-0-comp-1-visibleToRoles"
        onChange={() => {}}
      />,
    );

    const radios = screen.getAllByRole("radio");
    expect(radios[0]).not.toBeChecked();
    expect(radios[1]).toBeChecked();
  });
});
