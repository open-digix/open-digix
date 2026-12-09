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
vi.mock("server-only", () => ({}));

const mockListRoles = vi.fn();
const mockListSources = vi.fn();
const mockDetail = vi.fn();
const mockSelect = vi.fn();
const mockRevoke = vi.fn();
const mockListFiles = vi.fn();
const mockUploadFile = vi.fn();
const mockSelectFile = vi.fn();
const mockGetAiPolicy = vi.fn();
const mockUpdateAiPolicy = vi.fn();
vi.mock("../../lib/ai-sources/actions", () => ({
  listAiReaderRolesAction: (...a: unknown[]) => mockListRoles(...a),
  listAiSourcesAction: (...a: unknown[]) => mockListSources(...a),
  listAiFilesAction: (...a: unknown[]) => mockListFiles(...a),
  uploadAiFileAction: (...a: unknown[]) => mockUploadFile(...a),
  selectAiFileSourceAction: (...a: unknown[]) => mockSelectFile(...a),
  getAiSourceDetailAction: (...a: unknown[]) => mockDetail(...a),
  selectPublishedConfigSourceAction: (...a: unknown[]) => mockSelect(...a),
  revokeAiSourceAction: (...a: unknown[]) => mockRevoke(...a),
}));
vi.mock("../../lib/assistant/actions", () => ({
  getAiPolicyAction: (...a: unknown[]) => mockGetAiPolicy(...a),
  updateAiPolicyAction: (...a: unknown[]) => mockUpdateAiPolicy(...a),
}));

import RolesTab from "./RolesTab";
import AiSourcesTab from "./AiSourcesTab";
import { CATALOG_FIXTURE_FEATURES } from "../../lib/app-config/__fixtures__/catalog";
import { presetPermissions } from "../../lib/app-config/role-presets";

const APP_ID = "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d";
const BUYER_ROLE_ID = "a1000000-0000-4000-8000-000000000001";
const APPROVER_ROLE_ID = "a1000000-0000-4000-8000-000000000002";
const PUBLISHER_ROLE_ID = "a1000000-0000-4000-8000-000000000003";
const erpFull = CATALOG_FIXTURE_FEATURES.filter((f) => f.domain === "erp");

describe("RolesTab – Quyền hệ thống", () => {
  it("hiển thị giải thích tiếng Việt cho quyền catalog và vẫn tra cứu được mã", () => {
    const employees = CATALOG_FIXTURE_FEATURES.find((feature) => feature.id === "hr.employees")!;
    render(
      <RolesTab
        roles={[{ id: "hr_manager", permissions: [] }]}
        enabledFeatures={[{ id: employees.id, version: employees.version }]}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
        pages={[]}
        canEdit
        onChangeRoles={vi.fn()}
      />,
    );

    const permission = screen.getByTestId("perm-hr_manager-hr.employees.employees.read").closest("label")!;
    expect(permission).toHaveTextContent("Cho phép xem nhân viên.");
    expect(permission).not.toHaveTextContent("hr.employees.employees.read");
    expect(permission.querySelector("small")).toHaveAttribute(
      "title",
      "Mã quyền: hr.employees.employees.read",
    );
  });

  it("giữ mã cho quyền catalog chưa có nhãn tiếng Việt", () => {
    const employees = CATALOG_FIXTURE_FEATURES.find((feature) => feature.id === "hr.employees")!;
    const unknownPermission = "hr.employees.employees.archive";
    render(
      <RolesTab
        roles={[{ id: "hr_manager", permissions: [] }]}
        enabledFeatures={[{ id: employees.id, version: employees.version }]}
        catalogFeatures={[
          {
            ...employees,
            actions: [{ resource: "employees", action: "archive", permission: unknownPermission }],
          },
        ]}
        pages={[]}
        canEdit
        onChangeRoles={vi.fn()}
      />,
    );

    const permission = screen.getByTestId(`perm-hr_manager-${unknownPermission}`).closest("label")!;
    expect(permission.querySelector("small")).toHaveTextContent(unknownPermission);
  });

  it("bật Dùng trợ lý AI cho vai trò mẫu đang tự động, không coi là quyền mồ côi", () => {
    const onChangeRoles = vi.fn();
    const role = {
      id: "buyer",
      permissions: [...presetPermissions("buyer", erpFull), "share.manage"],
    };
    render(
      <RolesTab
        roles={[role]}
        enabledFeatures={erpFull.map((f) => ({ id: f.id, version: f.version }))}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
        pages={[]}
        canEdit
        onChangeRoles={onChangeRoles}
      />,
    );
    expect(screen.getByTestId("system-permissions-group")).toBeInTheDocument();
    expect(screen.queryByTestId("orphan-permissions-group")).toBeNull();
    expect(
      (screen.getByTestId("sysperm-buyer-share.manage") as HTMLInputElement)
        .checked,
    ).toBe(true);

    fireEvent.click(screen.getByTestId("sysperm-buyer-ai.ask"));
    expect(onChangeRoles).toHaveBeenCalledTimes(1);
    expect(onChangeRoles.mock.calls[0][0][0].permissions).toContain("ai.ask");
  });

  it("chỉ đọc khi không có quyền sửa", () => {
    render(
      <RolesTab
        roles={[{ id: "buyer", permissions: [] }]}
        enabledFeatures={[]}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
        pages={[]}
        canEdit={false}
        onChangeRoles={vi.fn()}
      />,
    );
    expect(
      (screen.getByTestId("sysperm-buyer-ai.ask") as HTMLInputElement).disabled,
    ).toBe(true);
    expect(screen.queryByTestId("btn-select-all-system-perms")).toBeNull();
  });

  it("chọn tất cả và bỏ chọn tất cả quyền hệ thống", () => {
    const onChangeRoles = vi.fn();
    render(
      <RolesTab
        roles={[{ id: "buyer", permissions: ["erp.materials.read"] }]}
        enabledFeatures={[]}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
        pages={[]}
        canEdit
        onChangeRoles={onChangeRoles}
      />,
    );
    fireEvent.click(screen.getByTestId("btn-select-all-system-perms"));
    expect(onChangeRoles).toHaveBeenCalledTimes(1);
    const updatedPerms: string[] = onChangeRoles.mock.calls[0][0][0].permissions;
    expect(updatedPerms).toContain("erp.materials.read");
    expect(updatedPerms).toContain("ai.ask");
    expect(updatedPerms).toContain("share.manage");
  });
});

describe("AiSourcesTab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListSources.mockResolvedValue({ ok: true, data: [] });
    mockListFiles.mockResolvedValue({ ok: true, data: [] });
    mockGetAiPolicy.mockResolvedValue({
      ok: true,
      data: {
        tenantId: "tenant-a",
        enabled: false,
        provider: "cloudflare",
        allowRuntimeData: false,
        allowFiles: false,
        allowPublishedConfig: false,
        updatedAt: "",
      },
    });
    mockDetail.mockResolvedValue({ ok: true, data: null });
    window.sessionStorage.clear();
    mockListRoles.mockResolvedValue({
      ok: true,
      data: [
        {
          id: BUYER_ROLE_ID,
          code: "buyer",
          name: "Người mua",
          isSystem: false,
        },
        {
          id: APPROVER_ROLE_ID,
          code: "approver",
          name: "Người duyệt",
          isSystem: false,
        },
        {
          id: PUBLISHER_ROLE_ID,
          code: "publisher",
          name: "publisher",
          isSystem: true,
        },
      ],
    });
  });

  it("báo cần xuất bản khi chưa có phiên bản đã xuất bản", () => {
    render(
      <AiSourcesTab
        appId={APP_ID}
        appName="ERP"
        publishedVersion={null}
        isTenantAdmin
        onJumpToTab={vi.fn()}
      />,
    );
    expect(screen.getByTestId("ai-sources-unpublished")).toBeInTheDocument();
    expect(mockListRoles).not.toHaveBeenCalled();
  });

  it("chọn vai trò đọc, thêm cấu hình đã xuất bản làm nguồn rồi thu hồi", async () => {
    mockSelect.mockResolvedValueOnce({
      ok: true,
      data: {
        sourceId: "b2000000-0000-4000-8000-000000000001",
        jobId: "j",
        applicationVersionId: "v",
      },
    });
    mockRevoke.mockResolvedValueOnce({
      ok: true,
      data: {
        sourceId: "b2000000-0000-4000-8000-000000000001",
        status: "revoked",
      },
    });
    render(
      <AiSourcesTab
        appId={APP_ID}
        appName="ERP"
        publishedVersion={3}
        isTenantAdmin
        onJumpToTab={vi.fn()}
      />,
    );

    await screen.findByTestId("ai-reader-role-buyer");
    // Vai trò hệ thống Xuất bản vẫn được chọn (quản trị hay mang vai trò này khi hỏi thử)
    expect(
      screen.getByTestId("ai-reader-role-publisher").closest("label"),
    ).toHaveTextContent("Xuất bản");
    fireEvent.click(screen.getByTestId("ai-reader-role-approver"));
    fireEvent.click(screen.getByTestId("btn-add-published-config-source"));

    await waitFor(() => expect(mockSelect).toHaveBeenCalledTimes(1));
    const [appId, roleIds, key] = mockSelect.mock.calls[0];
    expect(appId).toBe(APP_ID);
    expect(roleIds).toEqual([BUYER_ROLE_ID, PUBLISHER_ROLE_ID]);
    expect(String(key).length).toBeGreaterThanOrEqual(8);
    expect(await screen.findByTestId("ai-sources-success")).toBeInTheDocument();
    expect(screen.getByTestId("ai-source-row-0")).toHaveTextContent(
      "Cấu hình đã xuất bản v3",
    );

    fireEvent.click(screen.getByTestId("btn-revoke-ai-source-0"));
    fireEvent.click(await screen.findByTestId("btn-confirm-revoke-ai-source"));
    await waitFor(() =>
      expect(mockRevoke).toHaveBeenCalledWith(
        APP_ID,
        "b2000000-0000-4000-8000-000000000001",
        expect.any(String),
      ),
    );
    expect(await screen.findByText("Đã thu hồi")).toBeInTheDocument();
  });

  it("hiện lỗi thiếu quyền Quản lý nguồn AI", async () => {
    mockSelect.mockResolvedValueOnce({
      ok: false,
      status: 403,
      code: "APP_PERMISSION_REQUIRED",
      error: 'Vai trò của bạn trong ứng dụng chưa có quyền "Quản lý nguồn AI".',
    });
    render(
      <AiSourcesTab
        appId={APP_ID}
        appName="ERP"
        publishedVersion={1}
        isTenantAdmin
        onJumpToTab={vi.fn()}
      />,
    );
    await screen.findByTestId("ai-reader-role-buyer");
    fireEvent.click(screen.getByTestId("btn-add-published-config-source"));
    expect(await screen.findByTestId("ai-sources-error")).toHaveTextContent(
      "Quản lý nguồn AI",
    );
  });

  it("xem chi tiết nguồn và các chunk đã lập chỉ mục", async () => {
    const sourceId = "b2000000-0000-4000-8000-000000000001";
    mockListSources.mockResolvedValueOnce({
      ok: true,
      data: [
        {
          sourceId,
          applicationVersionId: "v",
          kind: "file",
          version: 3,
          status: "active",
          authRevision: 1,
          selectedByMembershipId: "m",
          createdAt: "2026-12-05T10:00:00.000Z",
          updatedAt: "2026-12-05T10:00:00.000Z",
          readerRoles: [{ id: BUYER_ROLE_ID, code: "buyer", name: "Buyer" }],
          latestJob: {
            status: "succeeded",
            generation: 1,
            attempts: 1,
            errorCode: null,
          },
        },
      ],
    });
    mockDetail.mockResolvedValueOnce({
      ok: true,
      data: {
        sourceId,
        applicationVersionId: "v",
        kind: "file",
        version: 3,
        status: "active",
        authRevision: 1,
        selectedByMembershipId: "m",
        createdAt: "2026-12-05T10:00:00.000Z",
        updatedAt: "2026-12-05T10:00:00.000Z",
        readerRoles: [{ id: BUYER_ROLE_ID, code: "buyer", name: "Buyer" }],
        latestJob: {
          status: "succeeded",
          generation: 1,
          attempts: 1,
          errorCode: null,
        },
        storedFileId: "file-a",
        contentHash: "a".repeat(64),
        chunkCount: 1,
        chunks: [
          {
            id: "chunk-a",
            ordinal: 0,
            contentHash: "b".repeat(64),
            preview: "Nội dung chunk thử nghiệm",
          },
        ],
      },
    });

    render(
      <AiSourcesTab
        appId={APP_ID}
        appName="ERP"
        publishedVersion={3}
        isTenantAdmin
        onJumpToTab={vi.fn()}
      />,
    );

    await screen.findByTestId("ai-source-row-0");
    fireEvent.click(screen.getByTestId("btn-detail-ai-source-0"));

    expect(await screen.findByTestId("ai-source-detail")).toHaveTextContent(
      "Nội dung chunk thử nghiệm",
    );
    expect(mockDetail).toHaveBeenCalledWith(APP_ID, sourceId);
  });
});
