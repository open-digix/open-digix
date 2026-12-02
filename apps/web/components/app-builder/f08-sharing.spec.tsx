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

const mockListSharesAction = vi.fn();
const mockListSourceMaterialsAction = vi.fn();
const mockCreateShareAction = vi.fn();
const mockUpdateShareAction = vi.fn();
const mockRevokeShareAction = vi.fn();
const mockListIncomingSharesAction = vi.fn();
const mockReadSharedMaterialAction = vi.fn();
const mockUpdateSharedNoteAction = vi.fn();
const mockInspectTargetAppAction = vi.fn();
const mockListAppsAction = vi.fn();

vi.mock("../../lib/app-sharing/actions", () => ({
  listSharesAction: (...args: unknown[]) => mockListSharesAction(...args),
  listSourceMaterialsForSharingAction: (...args: unknown[]) =>
    mockListSourceMaterialsAction(...args),
  createShareAction: (...args: unknown[]) => mockCreateShareAction(...args),
  updateShareAction: (...args: unknown[]) => mockUpdateShareAction(...args),
  revokeShareAction: (...args: unknown[]) => mockRevokeShareAction(...args),
  listIncomingSharesAction: (...args: unknown[]) =>
    mockListIncomingSharesAction(...args),
  readSharedMaterialAction: (...args: unknown[]) =>
    mockReadSharedMaterialAction(...args),
  updateSharedNoteAction: (...args: unknown[]) =>
    mockUpdateSharedNoteAction(...args),
  inspectTargetAppForSharingAction: (...args: unknown[]) =>
    mockInspectTargetAppAction(...args),
}));

vi.mock("../../lib/app-config/actions", () => ({
  listAppsAction: (...args: unknown[]) => mockListAppsAction(...args),
}));

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import SharingTab from "./SharingTab";
import SharedDataSection from "../app-runtime/SharedDataSection";
import AppRenderer, { SHARED_DATA_TAB_ID } from "../app-runtime/AppRenderer";
import type {
  AppShare,
  IncomingAppShare,
  SharedMaterialRecord,
} from "../../lib/app-sharing/types";
import type { DataSource, PublishedAppV25 } from "../../lib/app-runtime/types";

const SOURCE_ID = "a1000000-0000-4000-8000-000000000001";
const TARGET_ID = "a1000000-0000-4000-8000-000000000002";
const SHARE_ID = "e1000000-0000-4000-8000-000000000009";
const MAT_1: SharedMaterialRecord = {
  id: "d1000000-0000-4000-8000-000000000001",
  sku: "THEP-H150",
  name: "Thép hình H150 (MẪU THỬ)",
  unit: "Cây",
  note: "Ghi chú ban đầu",
  version: 1,
};

const SAMPLE_SHARE: AppShare = {
  id: SHARE_ID,
  tenantId: "t1",
  sourceApplicationId: SOURCE_ID,
  targetApplicationId: TARGET_ID,
  resourceType: "materials",
  allowedActions: ["read", "write"],
  writeActions: ["update_note"],
  recordScope: { type: "ids", ids: [MAT_1.id] },
  targetRoles: ["sales"],
  status: "active",
  revision: 1,
  createdByMembershipId: "m1",
  approvedByMembershipId: "m1",
  createdAt: "2026-12-02T05:00:00.000Z",
  updatedAt: "2026-12-02T05:00:00.000Z",
  revokedAt: null,
};

const SAMPLE_INCOMING_SHARE: IncomingAppShare = {
  shareId: SHARE_ID,
  sourceApplicationId: SOURCE_ID,
  sourceApplicationName: "ERP Quản lý vật tư mẫu",
  resourceType: "materials",
  allowedActions: ["read", "write"],
  writeActions: ["update_note"],
  recordScope: { type: "ids", ids: [MAT_1.id] },
  revision: 1,
  recordSummaries: [
    {
      id: MAT_1.id,
      sku: MAT_1.sku,
      name: MAT_1.name,
      unit: MAT_1.unit,
      note: MAT_1.note,
      version: MAT_1.version,
    },
  ],
};

describe("SharingTab (F08)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListAppsAction.mockResolvedValue([
      { appId: SOURCE_ID, appKey: "erp_sample", name: "ERP Quản lý vật tư mẫu", schemaVersion: "2.5", version: 1, status: "draft" },
      { appId: TARGET_ID, appKey: "crm_sample", name: "CRM Bán hàng mẫu", schemaVersion: "2.5", version: 1, status: "draft" },
    ]);
    mockListSourceMaterialsAction.mockResolvedValue({ ok: true, materials: [MAT_1] });
    mockListSharesAction.mockResolvedValue({ ok: true, shares: [SAMPLE_SHARE] });
    mockInspectTargetAppAction.mockResolvedValue({
      ok: true,
      prerequisites: {
        appId: TARGET_ID,
        hasMaterialsFeature: true,
        roles: [
          {
            id: "sales",
            name: "Nhân viên kinh doanh",
            permissions: [
              "erp.materials.materials.read",
              "erp.materials.materials.update_note",
            ],
          },
          {
            id: "crm_viewer",
            name: "Xem khách hàng",
            permissions: ["crm.customers.customers.read"],
          },
        ],
      },
    });
  });

  it("ẩn nút tạo / sửa / thu hồi khi không có quyền quản lý chia sẻ", async () => {
    render(
      <SharingTab
        sourceAppId={SOURCE_ID}
        sourceAppName="ERP Quản lý vật tư mẫu"
        canManageSharing={false}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("shares-table")).toBeTruthy();
    });
    expect(screen.getByTestId("sharing-forbidden-notice").textContent).toContain(
      "Bạn không có quyền quản lý chia sẻ của ứng dụng này",
    );
    expect(screen.queryByTestId("btn-create-share")).toBeNull();
    expect(screen.queryByTestId("btn-edit-share-0")).toBeNull();
    expect(screen.queryByTestId("btn-revoke-share-0")).toBeNull();
  });

  it("tạo chia sẻ, xử lý 409 khi sửa và thu hồi có xác nhận hiệu lực ngay", async () => {
    mockCreateShareAction.mockResolvedValueOnce({ ok: true, share: SAMPLE_SHARE });
    mockUpdateShareAction.mockResolvedValueOnce({
      ok: false,
      status: 409,
      code: "APP_SHARE_REVISION_CONFLICT",
      error: "Cấu hình chia sẻ đã bị sửa ở nơi khác.",
    });
    mockRevokeShareAction.mockResolvedValueOnce({
      ok: true,
      share: { ...SAMPLE_SHARE, status: "revoked", revision: 2 },
    });

    const { container } = render(
      <SharingTab
        sourceAppId={SOURCE_ID}
        sourceAppName="ERP Quản lý vật tư mẫu"
        canManageSharing={true}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("shares-table")).toBeTruthy();
    });
    // Không hiện UUID trong bảng
    expect(container.textContent).not.toContain(TARGET_ID);
    expect(container.textContent).not.toContain(SHARE_ID);
    expect(container.textContent).toContain("CRM Bán hàng mẫu");

    // Tạo chia sẻ mới
    fireEvent.click(screen.getByTestId("btn-create-share"));
    fireEvent.click(screen.getByTestId("checkbox-material-THEP-H150"));
    fireEvent.click(screen.getByTestId("radio-perm-write"));
    fireEvent.click(screen.getByTestId("btn-submit-share"));
    await waitFor(() => expect(mockCreateShareAction).toHaveBeenCalledTimes(1));

    // Sửa gặp 409 -> hiện banner xung đột + Tải lại
    fireEvent.click(screen.getByTestId("btn-edit-share-0"));
    fireEvent.click(screen.getByTestId("btn-submit-share"));
    await waitFor(() => {
      expect(screen.getByTestId("sharing-conflict-banner")).toBeTruthy();
    });

    // Thu hồi -> xác nhận nêu rõ hiệu lực ngay
    fireEvent.click(screen.getByTestId("btn-revoke-share-0"));
    expect(document.body.textContent).toContain("hiệu lực ngay");
    fireEvent.click(screen.getByTestId("btn-confirm-revoke-share"));
    await waitFor(() => expect(mockRevokeShareAction).toHaveBeenCalledWith(SHARE_ID, 1));
  });

  it("hiện gợi ý chuyển sang thẻ Xuất bản cho tenant_admin khi nhận 403", async () => {
    const onJumpToPublishTab = vi.fn();
    mockCreateShareAction.mockResolvedValueOnce({
      ok: false,
      status: 403,
      code: "SHARE_APPROVAL_REQUIRED",
      error: "Bạn không có quyền quản lý chia sẻ của ứng dụng này.",
    });

    render(
      <SharingTab
        sourceAppId={SOURCE_ID}
        sourceAppName="ERP Quản lý vật tư mẫu"
        canManageSharing={true}
        isTenantAdmin={true}
        onJumpToPublishTab={onJumpToPublishTab}
      />,
    );

    await waitFor(() => expect(screen.getByTestId("shares-table")).toBeTruthy());

    fireEvent.click(screen.getByTestId("btn-create-share"));
    fireEvent.click(screen.getByTestId("checkbox-material-THEP-H150"));
    fireEvent.click(screen.getByTestId("btn-submit-share"));

    await waitFor(() => {
      expect(screen.getByTestId("sharing-tenant-admin-hint")).toBeTruthy();
      expect(screen.getByTestId("sharing-error-banner").textContent).toContain(
        "Bạn không có quyền quản lý chia sẻ của ứng dụng này",
      );
    });

    fireEvent.click(screen.getByTestId("btn-jump-to-publish-from-sharing"));
    expect(onJumpToPublishTab).toHaveBeenCalledTimes(1);
  });

  it("gợi ý vai trò theo app đích (bỏ designer/publisher), hiện khung lưu ý và cảnh báo thiếu điều kiện không chặn lưu", async () => {
    mockInspectTargetAppAction.mockResolvedValue({
      ok: true,
      prerequisites: {
        appId: TARGET_ID,
        hasMaterialsFeature: false,
        roles: [
          {
            id: "sales",
            name: "Nhân viên kinh doanh",
            permissions: ["crm.customers.customers.read"],
          },
        ],
      },
    });
    mockCreateShareAction.mockResolvedValueOnce({ ok: true, share: SAMPLE_SHARE });

    render(
      <SharingTab
        sourceAppId={SOURCE_ID}
        sourceAppName="ERP Quản lý vật tư mẫu"
        canManageSharing={true}
      />,
    );

    await waitFor(() => expect(screen.getByTestId("shares-table")).toBeTruthy());

    fireEvent.click(screen.getByTestId("btn-create-share"));

    // Khung lưu ý cố định luôn hiện
    expect(screen.getByTestId("share-target-prereq-notice").textContent).toContain(
      "App đích phải bật chức năng Quản lý vật tư",
    );

    // Gợi ý vai trò lấy từ app đích, không có designer / publisher
    await waitFor(() => {
      expect(screen.getByTestId("suggest-role-sales")).toBeTruthy();
      expect(screen.queryByTestId("suggest-role-designer")).toBeNull();
      expect(screen.queryByTestId("suggest-role-publisher")).toBeNull();
    });

    // Hiện cảnh báo cụ thể thiếu chức năng + thiếu quyền đọc (và sửa ghi chú khi bật write)
    fireEvent.click(screen.getByTestId("radio-perm-write"));
    await waitFor(() => {
      const warning = screen.getByTestId("share-target-prereq-warning").textContent || "";
      expect(warning).toContain("chưa bật chức năng Quản lý vật tư");
      expect(warning).toContain("erp.materials.materials.read");
      expect(warning).toContain("erp.materials.materials.update_note");
    });

    // Cảnh báo KHÔNG chặn lưu
    fireEvent.click(screen.getByTestId("checkbox-material-THEP-H150"));
    fireEvent.click(screen.getByTestId("btn-submit-share"));
    await waitFor(() => expect(mockCreateShareAction).toHaveBeenCalledTimes(1));
  });
});

describe("AppRenderer tab Dữ liệu được chia sẻ (F08 review fix)", () => {
  const sampleApp: PublishedAppV25 = {
    schemaVersion: "2.5",
    tenantId: "t1",
    appId: TARGET_ID,
    version: 1,
    name: "CRM Bán hàng",
    features: [{ id: "crm.customers", version: 1 }],
    roles: [{ id: "sales", permissions: ["crm.customers.customers.read"] }],
    pages: [
      {
        id: "customers",
        label: "Khách hàng",
        path: "khach_hang",
        layout: "single",
        components: [
          {
            id: "tbl_cust",
            type: "table",
            featureId: "crm.customers",
            resource: "customers",
            zone: "main",
          },
        ],
      },
    ],
  };

  const dummyDataSource: DataSource = {
    isMock: true,
    list: vi.fn(async () => ({ items: [] })),
    get: vi.fn(async () => null),
    submit: vi.fn(async () => ({ success: true })),
    runAction: vi.fn(async () => ({ success: true })),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("không hiện tab khi app không có chia sẻ đang hoạt động", () => {
    const { rerender } = render(
      <AppRenderer
        app={sampleApp}
        roleId="sales"
        dataSource={dummyDataSource}
        initialIncomingShares={{ isMock: true, items: [] }}
      />,
    );
    expect(screen.queryByTestId("tab-shared-data")).toBeNull();

    rerender(
      <AppRenderer
        app={sampleApp}
        roleId="sales"
        dataSource={dummyDataSource}
        initialIncomingShares={undefined}
      />,
    );
    expect(screen.queryByTestId("tab-shared-data")).toBeNull();
  });

  it("hiện tab khi có share hoạt động, đồng bộ URL khi bấm và giữ đúng tab khi F5", async () => {
    mockListIncomingSharesAction.mockResolvedValue({
      ok: true,
      result: {
        isMock: true,
        items: [SAMPLE_INCOMING_SHARE],
      },
    });

    const { rerender } = render(
      <AppRenderer
        app={sampleApp}
        roleId="sales"
        dataSource={dummyDataSource}
        activePageId="customers"
        initialIncomingShares={{
          isMock: true,
          items: [SAMPLE_INCOMING_SHARE],
        }}
      />,
    );

    const sharedTab = screen.getByTestId("tab-shared-data");
    expect(sharedTab).toBeTruthy();

    fireEvent.click(sharedTab);
    expect(mockPush).toHaveBeenCalledWith(`/app/${TARGET_ID}/${SHARED_DATA_TAB_ID}`);

    // Mô phỏng F5 tại /app/<targetId>/du-lieu-chia-se (server truyền activePageId="du-lieu-chia-se")
    rerender(
      <AppRenderer
        app={sampleApp}
        roleId="sales"
        dataSource={dummyDataSource}
        activePageId={SHARED_DATA_TAB_ID}
        initialIncomingShares={{
          isMock: true,
          items: [SAMPLE_INCOMING_SHARE],
        }}
      />,
    );

    expect(screen.getByTestId("tab-shared-data").getAttribute("aria-selected")).toBe("true");
    await waitFor(() => {
      expect(screen.getByTestId("shared-data-section")).toBeTruthy();
    });
  });
});

describe("SharedDataSection (F08 runtime app đích)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("hiển thị bảng ngay từ recordSummaries (không gọi N lần read), xử lý 409 tải lại version và ẩn bản ghi khi 404 SHARED_RESOURCE_NOT_FOUND", async () => {
    mockListIncomingSharesAction.mockResolvedValueOnce({
      ok: true,
      result: {
        isMock: false,
        items: [SAMPLE_INCOMING_SHARE],
      },
    });
    mockReadSharedMaterialAction.mockResolvedValueOnce({
      ok: true,
      material: { ...MAT_1, note: "Ghi chú mới từ nơi khác", version: 2 },
    });
    mockUpdateSharedNoteAction
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        code: "VERSION_CONFLICT",
        error: "Ghi chú đã bị sửa ở nơi khác.",
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        code: "SHARED_RESOURCE_NOT_FOUND",
        error: "Dữ liệu không còn được chia sẻ",
      });

    render(<SharedDataSection targetAppId={TARGET_ID} />);

    await waitFor(() => {
      expect(screen.getByTestId("shared-material-row-THEP-H150")).toBeTruthy();
    });
    // Không gọi readSharedMaterialAction khi mới tải bảng (dùng thẳng recordSummaries)
    expect(mockReadSharedMaterialAction).not.toHaveBeenCalled();
    expect(screen.getByTestId("shared-source-badge").textContent).toContain(
      "Chia sẻ từ ERP Quản lý vật tư mẫu · Có thể sửa ghi chú",
    );

    // Sửa ghi chú -> 409 -> báo xung đột + nút Tải lại phiên bản mới gọi readSharedMaterialAction
    fireEvent.click(screen.getByTestId("btn-edit-shared-note-THEP-H150"));
    fireEvent.change(screen.getByTestId("textarea-shared-note"), {
      target: { value: "Ghi chú mới" },
    });
    fireEvent.click(screen.getByTestId("btn-save-shared-note"));
    await waitFor(() => {
      expect(screen.getByTestId("shared-note-error").textContent).toContain(
        "Ghi chú đã bị sửa ở nơi khác",
      );
      expect(screen.getByTestId("btn-reload-after-note-conflict")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("btn-reload-after-note-conflict"));
    await waitFor(() => {
      expect(mockReadSharedMaterialAction).toHaveBeenCalledWith(
        TARGET_ID,
        SHARE_ID,
        MAT_1.id,
      );
    });

    // Bấm lưu tiếp gặp 404 SHARED_RESOURCE_NOT_FOUND -> ẩn ngay bản ghi, hiện thông báo
    fireEvent.click(screen.getByTestId("btn-save-shared-note"));
    await waitFor(() => {
      expect(screen.queryByTestId("shared-material-row-THEP-H150")).toBeNull();
      expect(screen.getByTestId("shared-data-revoked-notice").textContent).toContain(
        "Dữ liệu không còn được chia sẻ",
      );
    });
  });
});
