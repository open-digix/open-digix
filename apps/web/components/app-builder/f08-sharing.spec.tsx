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
}));

vi.mock("../../lib/app-config/actions", () => ({
  listAppsAction: (...args: unknown[]) => mockListAppsAction(...args),
}));

import SharingTab from "./SharingTab";
import SharedDataSection from "../app-runtime/SharedDataSection";
import type { AppShare, SharedMaterialRecord } from "../../lib/app-sharing/types";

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

describe("SharingTab (F08)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListAppsAction.mockResolvedValue([
      { appId: SOURCE_ID, appKey: "erp_sample", name: "ERP Quản lý vật tư mẫu", schemaVersion: "2.5", version: 1, status: "draft" },
      { appId: TARGET_ID, appKey: "crm_sample", name: "CRM Bán hàng mẫu", schemaVersion: "2.5", version: 1, status: "draft" },
    ]);
    mockListSourceMaterialsAction.mockResolvedValue({ ok: true, materials: [MAT_1] });
    mockListSharesAction.mockResolvedValue({ ok: true, shares: [SAMPLE_SHARE] });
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
});

describe("SharedDataSection (F08 runtime app đích)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("hiển thị vật tư theo nhóm nguồn, sửa ghi chú, xử lý 409 và ẩn bản ghi khi 404", async () => {
    mockListIncomingSharesAction.mockResolvedValueOnce({
      ok: true,
      result: {
        supported: true,
        isMock: true,
        shares: [{ share: SAMPLE_SHARE, sourceAppName: "ERP Quản lý vật tư mẫu" }],
      },
    });
    mockReadSharedMaterialAction.mockResolvedValueOnce({
      ok: true,
      material: MAT_1,
    });
    mockUpdateSharedNoteAction
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        error: "Ghi chú đã bị sửa ở nơi khác.",
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        error: "Dữ liệu không còn được chia sẻ.",
      });

    render(<SharedDataSection targetAppId={TARGET_ID} />);

    await waitFor(() => {
      expect(screen.getByTestId("shared-material-row-THEP-H150")).toBeTruthy();
    });
    expect(screen.getByTestId("shared-source-badge").textContent).toContain(
      "Chia sẻ từ ERP Quản lý vật tư mẫu · Có thể sửa ghi chú",
    );

    // Sửa ghi chú -> 409 -> báo xung đột + nút Tải lại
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

    // Bấm lưu tiếp gặp 404 (đã thu hồi) -> ẩn ngay bản ghi, hiện thông báo
    fireEvent.click(screen.getByTestId("btn-save-shared-note"));
    await waitFor(() => {
      expect(screen.queryByTestId("shared-material-row-THEP-H150")).toBeNull();
      expect(screen.getByTestId("shared-data-revoked-notice").textContent).toContain(
        "Dữ liệu không còn được chia sẻ",
      );
    });
  });

  it("hiện thông báo trung thực khi backend chưa hỗ trợ listIncomingShares (chế độ API)", async () => {
    mockListIncomingSharesAction.mockResolvedValueOnce({
      ok: true,
      result: {
        supported: false,
        isMock: false,
        shares: [],
        message: "Backend chưa hỗ trợ liệt kê danh sách dữ liệu được chia sẻ.",
      },
    });

    render(<SharedDataSection targetAppId={TARGET_ID} />);

    await waitFor(() => {
      expect(screen.getByTestId("shared-data-unsupported").textContent).toContain(
        "Backend chưa hỗ trợ",
      );
    });
  });
});
