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
import { render, screen, fireEvent } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("../../lib/app-config/actions", () => ({
  saveDraftV25Action: vi.fn(async () => ({ ok: true, newLockVersion: 2 })),
  validateDraftAction: vi.fn(async () => ({ ok: true, valid: true, issues: [] })),
  getDraftV25Action: vi.fn(async () => ({ ok: true })),
  createDraftVersionAction: vi.fn(async () => ({ ok: true })),
  previewDraftAction: vi.fn(async () => ({ ok: true })),
  publishDraftAction: vi.fn(async () => ({ ok: true })),
  reconcilePublishAction: vi.fn(async () => ({ ok: true })),
  assignSelfPublisherRoleAction: vi.fn(async () => ({ ok: true })),
}));

import AppDesignerV25 from "./AppDesignerV25";
import { CATALOG_FIXTURE_FEATURES } from "../../lib/app-config/__fixtures__/catalog";
import type { AppDraftDefinitionV25 } from "../../lib/app-config/types";

function makeDraft(overrides?: Partial<AppDraftDefinitionV25>): AppDraftDefinitionV25 {
  return {
    schemaVersion: "2.5",
    startingPoint: "erp",
    tenantId: "t1",
    appId: "a1000000-0000-4000-8000-000000000001",
    version: 1,
    name: "ERP Test 136",
    features: [
      { id: "erp.materials", version: 1 },
      { id: "erp.purchase_requests", version: 1 },
      { id: "erp.inventory", version: 1 },
    ],
    roles: [],
    pages: [],
    ...overrides,
  };
}

describe("F05 Issue #136 – Thứ tự thẻ và vai trò tự động điền quyền", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("đặt thẻ Vai trò trước thẻ Trang & menu", () => {
    render(
      <AppDesignerV25
        initialDraft={makeDraft()}
        initialLockVersion={1}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
        canEdit={true}
        canPublish={true}
      />,
    );

    const tabs = screen.getAllByRole("tab").map((el) => el.getAttribute("data-testid"));
    expect(tabs).toEqual([
      "tab-features",
      "tab-roles",
      "tab-pages",
      "tab-preview",
      "tab-publish",
      "tab-sharing",
      "tab-ai",
    ]);
  });

  it("vai trò có sẵn tự điền & khóa checkbox, tự cập nhật khi tắt chức năng, và mở khóa khi bấm Tùy chỉnh quyền", () => {
    render(
      <AppDesignerV25
        initialDraft={makeDraft()}
        initialLockVersion={1}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
        canEdit={true}
        canPublish={true}
      />,
    );

    // Chuyển sang thẻ Vai trò -> thêm Người mua hàng (buyer)
    fireEvent.click(screen.getByTestId("tab-roles"));
    fireEvent.click(screen.getByTestId("add-preset-role-buyer"));

    expect(screen.getByTestId("role-auto-preset-badge").textContent).toContain(
      "Tự động theo vai trò mẫu",
    );

    const stockCheckbox = screen.getByTestId(
      "perm-buyer-erp.inventory.stock.read",
    ) as HTMLInputElement;
    expect(stockCheckbox.checked).toBe(true);
    expect(stockCheckbox.disabled).toBe(true);

    // Quay lại thẻ Chức năng -> tắt Quản lý kho (erp.inventory)
    fireEvent.click(screen.getByTestId("tab-features"));
    const invCheckbox = screen.getByLabelText(/Quản lý kho/i) as HTMLInputElement;
    fireEvent.click(invCheckbox);
    // Hộp xác nhận tắt chức năng -> bấm Tắt chức năng và gỡ quyền
    fireEvent.click(screen.getByTestId("btn-confirm-disable-feature"));

    // Sang thẻ Vai trò -> quyền tồn kho đã tự gỡ, vai trò vẫn ở chế độ tự động
    fireEvent.click(screen.getByTestId("tab-roles"));
    expect(screen.queryByTestId("perm-buyer-erp.inventory.stock.read")).toBeNull();
    expect(screen.getByTestId("role-auto-preset-badge")).toBeTruthy();

    // Bấm "Tùy chỉnh quyền" -> mở khóa checkbox để tick tay
    fireEvent.click(screen.getByTestId("btn-customize-role-perms"));
    expect(screen.getByTestId("role-custom-badge").textContent).toContain("Tùy chỉnh");
    const matReadCheckbox = screen.getByTestId(
      "perm-buyer-erp.materials.materials.read",
    ) as HTMLInputElement;
    expect(matReadCheckbox.disabled).toBe(false);
  });

  it("vai trò tự thêm cho tick tay ngay và nháp cũ có quyền khác mẫu không bị ghi đè", () => {
    render(
      <AppDesignerV25
        initialDraft={makeDraft({
          roles: [{ id: "buyer", permissions: ["erp.materials.materials.read"] }],
        })}
        initialLockVersion={1}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
        canEdit={true}
      />,
    );

    fireEvent.click(screen.getByTestId("tab-roles"));

    // Nháp cũ với buyer chỉ có 1 quyền -> hiện Tùy chỉnh, checkbox mở, không tự ghi đè
    expect(screen.getByTestId("role-custom-badge")).toBeTruthy();
    const reqReadCheckbox = screen.getByTestId(
      "perm-buyer-erp.purchase_requests.requests.read",
    ) as HTMLInputElement;
    expect(reqReadCheckbox.checked).toBe(false);
    expect(reqReadCheckbox.disabled).toBe(false);

    // Thêm vai trò tự đặt -> cho phép tick tay ngay
    fireEvent.change(screen.getByLabelText("Hoặc thêm vai trò khác"), {
      target: { value: "ke_toan_kho" },
    });
    fireEvent.click(screen.getByTestId("btn-add-custom-role"));
    const customRoleCheckbox = screen.getByTestId(
      "perm-ke_toan_kho-erp.materials.materials.read",
    ) as HTMLInputElement;
    expect(customRoleCheckbox.checked).toBe(false);
    expect(customRoleCheckbox.disabled).toBe(false);
    fireEvent.click(customRoleCheckbox);
    expect(customRoleCheckbox.checked).toBe(true);

    // Thêm Thủ kho -> tiêu đề hiển thị đúng nhãn tiếng Việt "Phân quyền cho: Thủ kho"
    fireEvent.click(screen.getByTestId("add-preset-role-warehouse"));
    expect(screen.getByText("Phân quyền cho: Thủ kho")).toBeTruthy();
  });
});
