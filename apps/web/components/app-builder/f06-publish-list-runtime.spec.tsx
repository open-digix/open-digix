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

const mockPublishDraftAction = vi.fn();
const mockReconcilePublishAction = vi.fn();
const mockAssignSelfPublisherRoleAction = vi.fn();
const mockListAppsAction = vi.fn();

vi.mock("../../lib/app-config/actions", () => ({
  publishDraftAction: (...args: unknown[]) => mockPublishDraftAction(...args),
  reconcilePublishAction: (...args: unknown[]) => mockReconcilePublishAction(...args),
  assignSelfPublisherRoleAction: (...args: unknown[]) =>
    mockAssignSelfPublisherRoleAction(...args),
  listAppsAction: (...args: unknown[]) => mockListAppsAction(...args),
}));

vi.mock("@/lib/app-config/actions", () => ({
  publishDraftAction: (...args: unknown[]) => mockPublishDraftAction(...args),
  reconcilePublishAction: (...args: unknown[]) => mockReconcilePublishAction(...args),
  assignSelfPublisherRoleAction: (...args: unknown[]) =>
    mockAssignSelfPublisherRoleAction(...args),
  listAppsAction: (...args: unknown[]) => mockListAppsAction(...args),
}));

import PublishTab from "./PublishTab";
import BuilderListView from "../../app/(workspace)/builder/BuilderListView";
import { CATALOG_FIXTURE_FEATURES } from "../../lib/app-config/__fixtures__/catalog";
import type { AppDraftDefinitionV25, AppSummary } from "../../lib/app-config/types";

function makeDraft(): AppDraftDefinitionV25 {
  return {
    schemaVersion: "2.5",
    startingPoint: "erp",
    tenantId: "tenant-1",
    appId: "a1000000-0000-4000-8000-000000000099",
    version: 1,
    name: "ERP Mẫu Xuất Bản",
    features: [{ id: "erp.materials", version: 1 }],
    roles: [{ id: "buyer", permissions: ["erp.materials.read"] }],
    pages: [
      {
        id: "materials",
        label: "Vật tư",
        path: "vat_tu",
        layout: "single",
        menuOrder: 0,
        components: [
          {
            id: "tbl_materials",
            type: "table",
            featureId: "erp.materials",
            resource: "materials",
            zone: "main",
            label: "Danh mục vật tư",
            order: 0,
          },
        ],
      },
    ],
  };
}

describe("PublishTab (F06)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("vô hiệu hóa nút Xuất bản và nêu rõ lý do khi bản nháp chưa lưu", () => {
    render(
      <PublishTab
        draft={makeDraft()}
        draftStatus="draft"
        lockVersion={2}
        snapshotChecksum="chk-123"
        isDirty={true}
        isSaving={false}
        isValidating={false}
        issues={[]}
        validationValid={null}
        latestPublishedApp={null}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
        canEdit={true}
        canPublish={true}
        isCreatingNewDraft={false}
        onRequestSave={vi.fn(async () => true)}
        onJumpToTab={vi.fn()}
        onPublished={vi.fn()}
        onConflict={vi.fn()}
        onValidationIssues={vi.fn()}
        onCreateNewDraft={vi.fn(async () => {})}
      />,
    );

    const publishBtn = screen.getByTestId("btn-publish-draft") as HTMLButtonElement;
    expect(publishBtn.disabled).toBe(true);
    expect(screen.getByTestId("publish-disabled-reasons").textContent).toContain(
      "Bản nháp có thay đổi chưa lưu",
    );
    expect(screen.getByTestId("first-publish-notice").textContent).toContain(
      "Đây là lần xuất bản đầu tiên",
    );
  });

  it("ẩn nút Xuất bản và thông báo khi không có quyền publisher/tenant_admin", () => {
    render(
      <PublishTab
        draft={makeDraft()}
        draftStatus="draft"
        lockVersion={2}
        snapshotChecksum="chk-123"
        isDirty={false}
        isSaving={false}
        isValidating={false}
        issues={[]}
        validationValid={true}
        latestPublishedApp={null}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
        canEdit={true}
        canPublish={false}
        isCreatingNewDraft={false}
        onRequestSave={vi.fn(async () => true)}
        onJumpToTab={vi.fn()}
        onPublished={vi.fn()}
        onConflict={vi.fn()}
        onValidationIssues={vi.fn()}
        onCreateNewDraft={vi.fn(async () => {})}
      />,
    );

    expect(screen.queryByTestId("btn-publish-draft")).toBeNull();
    expect(screen.getByTestId("publish-forbidden-notice").textContent).toContain(
      "Bạn không có quyền xuất bản",
    );
  });

  it("gửi đúng body expectedChecksum/lockVersion, dùng lại Idempotency-Key khi thử lại, và xử lý đối soát sau 5xx", async () => {
    const onPublished = vi.fn();
    mockPublishDraftAction
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        needsReconcile: true,
        error: "Chưa xác nhận được kết quả xuất bản. Vui lòng bấm Đối soát để kiểm tra và hoàn tất.",
      })
      .mockResolvedValueOnce({
        ok: true,
        published: {
          appId: "a1000000-0000-4000-8000-000000000099",
          version: 1,
          publishedAt: "2026-12-02T05:00:00.000Z",
          checksum: "chk-123",
          lockVersion: 3,
        },
      });
    mockReconcilePublishAction.mockResolvedValueOnce({
      ok: true,
      published: {
        appId: "a1000000-0000-4000-8000-000000000099",
        version: 1,
        publishedAt: "2026-12-02T05:01:00.000Z",
        checksum: "chk-123",
        lockVersion: 3,
      },
    });

    render(
      <PublishTab
        draft={makeDraft()}
        draftStatus="draft"
        lockVersion={2}
        snapshotChecksum="chk-123"
        isDirty={false}
        isSaving={false}
        isValidating={false}
        issues={[]}
        validationValid={true}
        latestPublishedApp={null}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
        canEdit={true}
        canPublish={true}
        isCreatingNewDraft={false}
        onRequestSave={vi.fn(async () => true)}
        onJumpToTab={vi.fn()}
        onPublished={onPublished}
        onConflict={vi.fn()}
        onValidationIssues={vi.fn()}
        onCreateNewDraft={vi.fn(async () => {})}
      />,
    );

    // Lần 1: mở hộp thoại xác nhận -> bấm Xác nhận xuất bản -> nhận 500 needsReconcile
    fireEvent.click(screen.getByTestId("btn-publish-draft"));
    fireEvent.click(screen.getByTestId("btn-confirm-publish"));

    await waitFor(() => {
      expect(screen.getByTestId("publish-reconcile-banner")).toBeTruthy();
    });
    expect(mockPublishDraftAction).toHaveBeenCalledTimes(1);
    const firstCall = mockPublishDraftAction.mock.calls[0][0];
    expect(firstCall.expectedChecksum).toBe("chk-123");
    expect(firstCall.lockVersion).toBe(2);
    expect(firstCall.idempotencyKey).toBeTruthy();

    // Thử bấm Xuất bản lại với cùng snapshot -> phải dùng lại ĐÚNG Idempotency-Key
    fireEvent.click(screen.getByTestId("btn-publish-draft"));
    fireEvent.click(screen.getByTestId("btn-confirm-publish"));

    await waitFor(() => {
      expect(mockPublishDraftAction).toHaveBeenCalledTimes(2);
    });
    const secondCall = mockPublishDraftAction.mock.calls[1][0];
    expect(secondCall.idempotencyKey).toBe(firstCall.idempotencyKey);
    expect(onPublished).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("publish-success-banner").textContent).toContain(
      "Đã xuất bản phiên bản 1 lúc",
    );
    expect(screen.getByTestId("btn-open-published-app").getAttribute("href")).toBe(
      "/app/a1000000-0000-4000-8000-000000000099",
    );
  });

  it("Builder tắt nút trong khung đã xuất bản để không lặp với nút ở header", () => {
    const props = {
      draft: makeDraft(),
      draftStatus: "published",
      lockVersion: 2,
      snapshotChecksum: "chk-123",
      isDirty: false,
      isSaving: false,
      isValidating: false,
      issues: [],
      validationValid: true,
      latestPublishedApp: null,
      catalogFeatures: CATALOG_FIXTURE_FEATURES,
      canEdit: true,
      canPublish: true,
      isCreatingNewDraft: false,
      onRequestSave: vi.fn(async () => true),
      onJumpToTab: vi.fn(),
      onPublished: vi.fn(),
      onConflict: vi.fn(),
      onValidationIssues: vi.fn(),
      onCreateNewDraft: vi.fn(async () => {}),
    };
    const standalone = render(<PublishTab {...props} />);
    expect(screen.getByTestId("btn-open-published-app")).toBeTruthy();
    standalone.unmount();

    render(<PublishTab {...props} showPublishedActions={false} />);
    expect(screen.getByTestId("publish-success-banner")).toBeTruthy();
    expect(screen.queryByTestId("btn-open-published-app")).toBeNull();
    expect(screen.queryByTestId("btn-create-new-draft-from-publish")).toBeNull();
  });

  it("xử lý 409 gọi onConflict và 422 gọi onValidationIssues", async () => {
    const onConflict = vi.fn();
    const onValidationIssues = vi.fn();

    mockPublishDraftAction
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        kind: "conflict",
        error: "Bản nháp đã bị thay đổi ở nơi khác.",
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 422,
        issues: [{ code: "MISSING_ACTION", path: "/pages/0/components/0/action", message: "Thiếu hành động" }],
        error: "Bản nháp còn lỗi cấu hình.",
      });

    render(
      <PublishTab
        draft={makeDraft()}
        draftStatus="draft"
        lockVersion={2}
        snapshotChecksum="chk-123"
        isDirty={false}
        isSaving={false}
        isValidating={false}
        issues={[]}
        validationValid={true}
        latestPublishedApp={null}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
        canEdit={true}
        canPublish={true}
        isCreatingNewDraft={false}
        onRequestSave={vi.fn(async () => true)}
        onJumpToTab={vi.fn()}
        onPublished={vi.fn()}
        onConflict={onConflict}
        onValidationIssues={onValidationIssues}
        onCreateNewDraft={vi.fn(async () => {})}
      />,
    );

    // 409
    fireEvent.click(screen.getByTestId("btn-publish-draft"));
    fireEvent.click(screen.getByTestId("btn-confirm-publish"));
    await waitFor(() => expect(onConflict).toHaveBeenCalledTimes(1));

    // 422
    fireEvent.click(screen.getByTestId("btn-publish-draft"));
    fireEvent.click(screen.getByTestId("btn-confirm-publish"));
    await waitFor(() => expect(onValidationIssues).toHaveBeenCalledTimes(1));
  });

  it("hiện hộp tự cấp vai trò Người xuất bản cho tenant_admin khi gặp 403 và ẩn với người thường", async () => {
    mockPublishDraftAction.mockResolvedValueOnce({
      ok: false,
      status: 403,
      kind: "forbidden",
      code: "FORBIDDEN",
      error: "Bạn không có quyền xuất bản ứng dụng này.",
    });
    mockAssignSelfPublisherRoleAction.mockResolvedValueOnce({ ok: true });

    render(
      <PublishTab
        draft={makeDraft()}
        draftStatus="draft"
        lockVersion={2}
        snapshotChecksum="chk-123"
        isDirty={false}
        isSaving={false}
        isValidating={false}
        issues={[]}
        validationValid={true}
        latestPublishedApp={null}
        catalogFeatures={CATALOG_FIXTURE_FEATURES}
        canEdit={true}
        canPublish={true}
        isTenantAdmin={true}
        isCreatingNewDraft={false}
        onRequestSave={vi.fn(async () => true)}
        onJumpToTab={vi.fn()}
        onPublished={vi.fn()}
        onConflict={vi.fn()}
        onValidationIssues={vi.fn()}
        onCreateNewDraft={vi.fn(async () => {})}
      />,
    );

    // Xuất bản gặp 403 -> hiện hộp tự cấp vai trò cho tenant_admin
    fireEvent.click(screen.getByTestId("btn-publish-draft"));
    fireEvent.click(screen.getByTestId("btn-confirm-publish"));

    await waitFor(() => {
      expect(screen.getByTestId("tenant-admin-grant-publisher-box")).toBeTruthy();
    });
    expect(screen.getByTestId("tenant-admin-grant-publisher-box").textContent).toContain(
      "Bạn là quản trị doanh nghiệp nhưng chưa có vai trò Người xuất bản ở ứng dụng này",
    );

    // Bấm Cấp vai trò -> mở hộp xác nhận -> xác nhận -> gọi action
    fireEvent.click(screen.getByTestId("btn-grant-self-publisher"));
    fireEvent.click(screen.getByTestId("btn-confirm-grant-publisher"));

    await waitFor(() => {
      expect(mockAssignSelfPublisherRoleAction).toHaveBeenCalledWith(
        "a1000000-0000-4000-8000-000000000099",
      );
      expect(screen.getByTestId("grant-publisher-success-banner")).toBeTruthy();
    });
    expect(screen.queryByTestId("tenant-admin-grant-publisher-box")).toBeNull();
  });
});

describe("BuilderListView (F06)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("hiển thị đủ mọi trạng thái bằng tiếng Việt, không hiện UUID và đủ nút ngữ cảnh", async () => {
    const apps: AppSummary[] = [
      {
        appId: "11111111-1111-4111-8111-111111111111",
        appKey: "app_pub",
        name: "App Đã Xuất Bản",
        schemaVersion: "2.5",
        startingPoint: "erp",
        version: 2,
        status: "published",
        versionStatus: "published",
        updatedAt: "2026-12-02T04:00:00.000Z",
      },
      {
        appId: "22222222-2222-4222-8222-222222222222",
        appKey: "app_draft",
        name: "App Bản Nháp",
        schemaVersion: "2.5",
        startingPoint: "crm",
        version: 1,
        status: "draft",
        versionStatus: "draft",
      },
      {
        appId: "33333333-3333-4333-8333-333333333333",
        appKey: "app_failed",
        name: "App Lỗi Xuất Bản",
        schemaVersion: "2.5",
        startingPoint: "blank",
        version: 1,
        status: "failed",
        versionStatus: "failed",
      },
      {
        appId: "44444444-4444-4444-8444-444444444444",
        appKey: "app_recon",
        name: "App Đang Đối Soát",
        schemaVersion: "2.5",
        startingPoint: "erp",
        version: 1,
        status: "reconciliation_required",
        versionStatus: "reconciliation_required",
      },
    ];
    mockListAppsAction.mockResolvedValueOnce(apps);

    const { container } = render(<BuilderListView />);

    await waitFor(() => {
      expect(screen.getByTestId("builder-app-status-app_pub").textContent).toBe("Đã xuất bản");
    });

    expect(screen.getByTestId("builder-app-status-app_draft").textContent).toBe("Bản nháp");
    expect(screen.getByTestId("builder-app-status-app_failed").textContent).toBe("Xuất bản lỗi");
    expect(screen.getByTestId("builder-app-status-app_recon").textContent).toBe("Đang đối soát");

    // Không hiển thị UUID ra text người dùng đọc
    expect(container.textContent).not.toContain("11111111-1111-4111-8111-111111111111");
    expect(container.textContent).not.toContain("22222222-2222-4222-8222-222222222222");

    // Nút ngữ cảnh
    expect(screen.getByTestId("btn-open-app-app_pub")).toBeTruthy();
    expect(screen.queryByTestId("btn-open-app-app_draft")).toBeNull();
    expect(screen.getByTestId("btn-reconcile-app_failed")).toBeTruthy();
    expect(screen.getByTestId("btn-reconcile-app_recon")).toBeTruthy();
    expect(screen.getByTestId("btn-continue-design-app_pub")).toBeTruthy();
    expect(screen.getByTestId("btn-continue-design-app_draft")).toBeTruthy();
  });
});
