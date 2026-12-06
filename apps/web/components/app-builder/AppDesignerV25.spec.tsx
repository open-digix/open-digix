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
import AppDesignerV25 from "./AppDesignerV25";
import { CATALOG_FIXTURE_FEATURES } from "../../lib/app-config/__fixtures__/catalog";
import * as actions from "../../lib/app-config/actions";
import type { AppDraftDefinitionV25 } from "../../lib/app-config/types";

const mockPush = vi.fn();
const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
  }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("../../lib/app-config/actions", () => ({
  saveDraftV25Action: vi.fn(),
  validateDraftAction: vi.fn(),
  getDraftV25Action: vi.fn(),
  previewDraftAction: vi.fn(),
}));

const sampleDraft: AppDraftDefinitionV25 = {
  schemaVersion: "2.5",
  startingPoint: "erp",
  tenantId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  appId: "11111111-1111-4111-8111-111111111111",
  version: 1,
  name: "Ứng dụng ERP F05",
  features: [
    { id: "erp.materials", version: 1 },
    { id: "erp.purchase_requests", version: 1 },
  ],
  roles: [
    {
      id: "buyer",
      permissions: [
        "erp.materials.materials.read",
        "erp.purchase_requests.requests.create",
        "erp.purchase_requests.requests.read",
      ],
    },
  ],
  pages: [
    {
      id: "trang_1",
      label: "Yêu cầu mua",
      path: "yeu_cau_mua",
      layout: "two_columns",
      menuOrder: 0,
      components: [
        {
          id: "tp_1",
          type: "table",
          featureId: "erp.materials",
          resource: "materials",
          zone: "main",
          order: 0,
        },
      ],
    },
  ],
};

describe("AppDesignerV25 (F05 Trinh thiet ke & Xem truoc)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("dien san trang va vai tro khi luu ban nhap moi chua co cau hinh", async () => {
    vi.mocked(actions.saveDraftV25Action).mockResolvedValueOnce({
      ok: true,
      newLockVersion: 2,
    });
    render(
      <AppDesignerV25
        initialDraft={{ ...sampleDraft, roles: [], pages: [] }}
        initialLockVersion={1}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
      />,
    );

    fireEvent.click(screen.getByTestId("btn-save-draft"));
    await waitFor(() => expect(actions.saveDraftV25Action).toHaveBeenCalled());
    const definition = vi.mocked(actions.saveDraftV25Action).mock.calls[0]![0].definition;
    expect(definition.roles.map((role) => role.id)).toEqual(["buyer", "approver", "warehouse"]);
    expect(definition.pages.map((page) => page.id)).toEqual(["tong-quan", "vat-tu", "yeu-cau-mua"]);
    expect(definition.pages[0].layout).toBe("hpdi_overview");
  });

  it("hien thi 4 the chinh va an chi tiet ky thuat trong o thu gon", () => {
    render(
      <AppDesignerV25
        initialDraft={sampleDraft}
        initialLockVersion={1}
        initialSnapshotChecksum="chk123"
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
      />,
    );

    expect(screen.getByTestId("tab-features")).toBeInTheDocument();
    expect(screen.getByTestId("tab-pages")).toBeInTheDocument();
    expect(screen.getByTestId("tab-roles")).toBeInTheDocument();
    expect(screen.getByTestId("tab-preview")).toBeInTheDocument();

    const details = screen.getByTestId("technical-details-disclosure") as HTMLDetailsElement;
    expect(details.open).toBe(false);
  });

  it("them, doi ten, tu goi y duong dan va xoa trang (co hop xac nhan)", () => {
    render(
      <AppDesignerV25
        initialDraft={sampleDraft}
        initialLockVersion={1}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
      />,
    );

    fireEvent.click(screen.getByTestId("tab-pages"));
    fireEvent.click(screen.getByTestId("btn-add-page"));

    const labelInput = screen.getByLabelText(/Tên trang trên menu/i) as HTMLInputElement;
    fireEvent.change(labelInput, { target: { value: "Kho vật tư" } });

    const pathInput = screen.getByLabelText(/Đường dẫn trang/i) as HTMLInputElement;
    expect(pathInput.value).toBe("kho_vat_tu");

    // Xóa trang vừa thêm -> hiện hộp xác nhận
    fireEvent.click(screen.getByTestId("btn-delete-page-1"));
    expect(screen.getByText(/Xóa trang "Kho vật tư"/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Xóa trang" }));
    expect(screen.queryByTestId("page-list-item-1")).not.toBeInTheDocument();
  });

  it("them thanh phan chi cho phep chon chuc nang da bat va loai ho tro tu catalog", () => {
    render(
      <AppDesignerV25
        initialDraft={sampleDraft}
        initialLockVersion={1}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
      />,
    );

    fireEvent.click(screen.getByTestId("tab-pages"));
    fireEvent.click(screen.getByTestId("btn-add-component"));

    // Thành phần mới (index 1)
    const featSelect = document.getElementById("comp-feat-1") as HTMLSelectElement;
    const optionValues = Array.from(featSelect.options).map((o) => o.value);
    expect(optionValues).toEqual(["erp.materials", "erp.purchase_requests"]);
    expect(optionValues).not.toContain("crm.customers");
  });

  it("luu lai vai tro duoc xem cua trang vao payload", async () => {
    vi.mocked(actions.saveDraftV25Action).mockResolvedValueOnce({
      ok: true,
      newLockVersion: 2,
    });

    render(
      <AppDesignerV25
        initialDraft={sampleDraft}
        initialLockVersion={1}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
      />,
    );

    fireEvent.click(screen.getByTestId("tab-pages"));
    fireEvent.click(screen.getAllByRole("radio")[1]!);
    fireEvent.click(screen.getByTestId("btn-save-draft"));

    await waitFor(() => {
      expect(actions.saveDraftV25Action).toHaveBeenCalled();
    });

    const saveInput = vi.mocked(actions.saveDraftV25Action).mock.calls[0]?.[0];
    expect(saveInput.definition.pages[0]?.visibleToRoles).toEqual(["buyer"]);
    expect(saveInput.definition.pages[0]?.visibilityMode).toBe("custom");
  });

  it("xu ly 409 conflict: hien thong bao va nut Tai lai khong ghi de", async () => {
    vi.mocked(actions.saveDraftV25Action).mockResolvedValueOnce({
      ok: false,
      status: 409,
      kind: "conflict",
      code: "VERSION_CONFLICT",
      error: "Bản nháp đã bị sửa ở nơi khác.",
    });
    vi.mocked(actions.getDraftV25Action).mockResolvedValueOnce({
      ok: true,
      draft: { ...sampleDraft, name: "ERP Phiên Bản Mới" },
      lockVersion: 4,
    });

    render(
      <AppDesignerV25
        initialDraft={sampleDraft}
        initialLockVersion={1}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
      />,
    );

    fireEvent.click(screen.getByTestId("btn-save-draft"));

    await waitFor(() => {
      expect(screen.getByTestId("conflict-banner")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("btn-reload-draft"));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "ERP Phiên Bản Mới" })).toBeInTheDocument();
    });
  });

  it("xu ly 422 va bam vao loi nhay dung the/trang/thanh phan/truong theo path", async () => {
    vi.mocked(actions.saveDraftV25Action).mockResolvedValueOnce({
      ok: false,
      status: 422,
      code: "DRAFT_VALIDATION_FAILED",
      issues: [
        {
          code: "COMPONENT_FEATURE_DISABLED",
          path: "/pages/0/components/0/featureId",
          message: "Component feature is not enabled.",
        },
      ],
    });

    render(
      <AppDesignerV25
        initialDraft={sampleDraft}
        initialLockVersion={1}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
      />,
    );

    // Đang ở thẻ Chức năng, bấm Lưu -> nhận 422
    fireEvent.click(screen.getByTestId("btn-save-draft"));

    await waitFor(() => {
      expect(screen.getByTestId("validation-issues-panel")).toBeInTheDocument();
    });

    expect(
      screen.getByText(/Thành phần đang dùng chức năng chưa được bật/i),
    ).toBeInTheDocument();

    // Bấm vào lỗi -> chuyển sang thẻ Trang & menu và mở đúng thành phần 0
    fireEvent.click(screen.getByTestId("issue-item-0"));

    await waitFor(() => {
      expect(screen.getByTestId("designer-pages-tab")).toBeInTheDocument();
      const featSelect = document.getElementById("comp-feat-0");
      expect(featSelect).toBeInTheDocument();
    });
  });

  it("the Xem truoc goi previewDraftAction va render bang AppRenderer chi xem, chuyen duoc khung 375px", async () => {
    vi.mocked(actions.previewDraftAction).mockResolvedValue({
      ok: true,
      preview: {
        appId: sampleDraft.appId,
        version: 1,
        mode: "preview",
        roleId: "buyer",
        viewport: "desktop",
        snapshotChecksum: "chk123",
        snapshot: {
          schemaVersion: "2.5",
          name: sampleDraft.name,
          features: sampleDraft.features,
          pages: sampleDraft.pages,
        },
        sampleData: {
          label: "Dữ liệu thử - chỉ xem",
          readOnly: true,
          records: [],
        },
      },
    });

    render(
      <AppDesignerV25
        initialDraft={sampleDraft}
        initialLockVersion={1}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
      />,
    );

    fireEvent.click(screen.getByTestId("tab-preview"));

    await waitFor(() => {
      expect(actions.previewDraftAction).toHaveBeenCalledWith({
        appId: sampleDraft.appId,
        roleId: "buyer",
        viewport: "desktop",
        version: 1,
      });
    });

    expect(screen.getByTestId("preview-readonly-banner")).toHaveTextContent(
      "XEM TRƯỚC – dữ liệu thử, chỉ xem",
    );

    // Chuyển sang khung Điện thoại 375px
    fireEvent.click(screen.getByTestId("preview-viewport-mobile"));
    await waitFor(() => {
      expect(screen.getByTestId("preview-stage")).toHaveAttribute("data-viewport", "mobile");
    });

    // Lỗi 1: trong xem trước không có link <a href="/app/..."> nào để lọt điều hướng, nhưng ô tìm kiếm vẫn dùng được
    const previewStage = screen.getByTestId("preview-stage");
    expect(previewStage.querySelectorAll('a[href^="/app/"]').length).toBe(0);
    const searchInput = previewStage.querySelector('input[type="text"]') as HTMLInputElement | null;
    expect(searchInput).not.toBeNull();
    expect(searchInput?.disabled).toBe(false);
  });

  it("Loi 2: tat chuc nang dang duoc dung mo hop xac nhan, dong y tu go quyen va giu thanh phan", () => {
    const draftWithRequestComp: AppDraftDefinitionV25 = {
      ...sampleDraft,
      pages: [
        {
          ...sampleDraft.pages[0],
          components: [
            {
              id: "tp_req",
              type: "form",
              featureId: "erp.purchase_requests",
              resource: "requests",
              action: "create",
              zone: "main",
              order: 0,
            },
          ],
        },
      ],
    };

    render(
      <AppDesignerV25
        initialDraft={draftWithRequestComp}
        initialLockVersion={1}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
      />,
    );

    const prCheckbox = screen.getByRole("checkbox", { name: "Yêu cầu mua hàng" }) as HTMLInputElement;
    expect(prCheckbox.checked).toBe(true);

    // Bỏ chọn -> mở hộp xác nhận liệt kê thành phần và quyền vai trò
    fireEvent.click(prCheckbox);
    const dialogBody = screen.getByTestId("confirm-disable-feature-body");
    expect(dialogBody.textContent).toContain("Yêu cầu mua");
    expect(dialogBody.textContent).toContain("Người mua hàng");

    // Bấm Hủy -> giữ nguyên
    fireEvent.click(screen.getByRole("button", { name: "Hủy" }));
    expect(prCheckbox.checked).toBe(true);

    // Bỏ chọn lại và xác nhận tắt + gỡ quyền
    fireEvent.click(prCheckbox);
    fireEvent.click(screen.getByTestId("btn-confirm-disable-feature"));
    expect(prCheckbox.checked).toBe(false);

    // Kiểm tra thẻ Vai trò: quyền Yêu cầu mua đã được tự gỡ, chỉ còn 1 quyền Vật tư
    fireEvent.click(screen.getByTestId("tab-roles"));
    expect(screen.getByTestId("role-item-buyer").textContent).toContain("1 quyền đã cấp");
  });

  it("Loi 2 & 3: gom loi quyen mo coi thanh 1 dong tieng Viet, bam nhay dung nut Go trong nhom Quyen cua chuc nang da tat", async () => {
    const draftWithOrphanPerms: AppDraftDefinitionV25 = {
      ...sampleDraft,
      features: [{ id: "erp.materials", version: 1 }], // đã tắt erp.purchase_requests nhưng role còn quyền cũ
    };

    vi.mocked(actions.saveDraftV25Action).mockResolvedValueOnce({
      ok: false,
      status: 422,
      code: "DRAFT_VALIDATION_FAILED",
      issues: [
        {
          code: "UNKNOWN_PERMISSION",
          path: "/roles/0/permissions/1",
          message: "Permission erp.purchase_requests.requests.create is not available.",
        },
        {
          code: "UNKNOWN_PERMISSION",
          path: "/roles/0/permissions/2",
          message: "Permission erp.purchase_requests.requests.read is not available.",
        },
      ],
    });

    render(
      <AppDesignerV25
        initialDraft={draftWithOrphanPerms}
        initialLockVersion={1}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
      />,
    );

    fireEvent.click(screen.getByTestId("btn-save-draft"));

    await waitFor(() => {
      expect(screen.getByTestId("validation-issues-panel")).toBeInTheDocument();
    });

    // 2 lỗi cùng vai trò + cùng mã được gom thành 1 dòng, dùng nhãn tiếng Việt, không lộ "buyer" hay mã quyền thô
    const issuesPanel = screen.getByTestId("validation-issues-panel");
    expect(screen.getAllByTestId(/^issue-item-/)).toHaveLength(1);
    expect(issuesPanel.textContent).toContain("Vai trò Người mua hàng");
    expect(issuesPanel.textContent).toContain("Yêu cầu mua: tạo");
    expect(issuesPanel.textContent).toContain("Yêu cầu mua: xem");
    expect(issuesPanel.textContent).not.toContain("buyer");
    expect(issuesPanel.textContent).not.toContain("erp.purchase_requests.requests.create");

    // Bấm vào lỗi -> chuyển sang thẻ Vai trò, hiện nhóm "Quyền của chức năng đã tắt" và có nút Gỡ tất cả
    fireEvent.click(screen.getByTestId("issue-item-0"));
    await waitFor(() => {
      expect(screen.getByTestId("orphan-permissions-group")).toBeInTheDocument();
      expect(screen.getByTestId("btn-remove-orphan-1")).toBeInTheDocument();
    });

    // Bấm "Gỡ tất cả" -> nhóm quyền mồ côi biến mất
    fireEvent.click(screen.getByTestId("btn-remove-all-orphan-perms"));
    expect(screen.queryByTestId("orphan-permissions-group")).not.toBeInTheDocument();
  });
});
