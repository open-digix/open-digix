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

const mockSuggestAction = vi.fn();
const mockSaveDraftV25Action = vi.fn();
const mockGetDraftV25Action = vi.fn();
const mockValidateDraftAction = vi.fn();

vi.mock("../../lib/assistant/actions", () => ({
  suggestAction: (...args: unknown[]) => mockSuggestAction(...args),
}));

vi.mock("../../lib/app-config/actions", () => ({
  saveDraftV25Action: (...args: unknown[]) => mockSaveDraftV25Action(...args),
  getDraftV25Action: (...args: unknown[]) => mockGetDraftV25Action(...args),
  validateDraftAction: (...args: unknown[]) => mockValidateDraftAction(...args),
  createDraftVersionAction: vi.fn(),
  previewDraftAction: vi.fn(),
  publishDraftAction: vi.fn(),
  reconcilePublishAction: vi.fn(),
  assignAppRoleAction: vi.fn(),
  listAppsAction: vi.fn(async () => []),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import AppDesignerV25 from "./AppDesignerV25";
import type {
  AppDraftDefinitionV25,
  CatalogFeature,
} from "../../lib/app-config/types";

const BASE_DRAFT: AppDraftDefinitionV25 = {
  schemaVersion: "2.5",
  tenantId: "11111111-1111-4111-8111-111111111110",
  appId: "5e843f69-13b6-4905-a36c-58361a4d8c63",
  name: "ERP QA",
  version: 1,
  startingPoint: "erp",
  features: [{ id: "erp.materials", version: 1 }],
  roles: [
    {
      id: "buyer",
      permissions: ["erp.materials.materials.read"],
    },
  ],
  pages: [
    {
      id: "p_materials",
      label: "Vật tư",
      path: "vat_tu",
      layout: "single",
      menuOrder: 1,
      components: [
        {
          id: "tbl_materials",
          type: "table",
          label: "Danh sách vật tư",
          featureId: "erp.materials",
          resource: "materials",
          action: "read",
          zone: "main",
          order: 1,
        },
      ],
    },
  ],
};

const CATALOG: CatalogFeature[] = [
  {
    id: "erp.materials",
    version: 1,
    domain: "erp",
    dependencies: [],
    resources: ["materials"],
    actions: [
      {
        resource: "materials",
        action: "read",
        permission: "erp.materials.materials.read",
      },
    ],
    permissions: ["erp.materials.materials.read"],
    components: ["table", "metric"],
    status: "supported",
    label: "Quản lý vật tư",
    description: "Quản lý vật tư",
  },
];

describe("Builder AI suggestions (F09 / B13b)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("thông báo bản nháp hợp lệ mà không gọi AI", async () => {
    mockSaveDraftV25Action.mockResolvedValue({
      ok: true,
      newLockVersion: 3,
      snapshotChecksum: "a".repeat(64),
      issues: [],
    });

    render(
      <AppDesignerV25
        initialDraft={BASE_DRAFT}
        initialDraftStatus="draft"
        initialLockVersion={3}
        catalogFeatures={CATALOG}
        canEdit={true}
      />,
    );

    fireEvent.click(screen.getByTestId("btn-save-draft"));
    await waitFor(() => {
      expect(
        screen.getByText("Đã lưu và kiểm tra bản nháp hợp lệ."),
      ).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("btn-ai-suggest"));
    expect(mockSuggestAction).not.toHaveBeenCalled();
    expect(screen.getByText(
      "Bản nháp hiện tại đã hợp lệ, không có lỗi cần gợi ý bằng AI.",
    )).toBeTruthy();
  });

  it("hiện khác biệt & nguồn khi suggested, Bỏ qua không ghi gì, Áp dụng gọi saveDraftV25Action và xử lý 409", async () => {
    const suggestedDef: AppDraftDefinitionV25 = structuredClone(BASE_DRAFT);
    suggestedDef.pages[0].components.push({
      id: "ai_metric_1",
      type: "metric",
      label: "Tổng số vật tư",
      featureId: "erp.materials",
      resource: "materials",
      action: "read",
      zone: "main",
      order: 2,
    });

    mockSuggestAction.mockResolvedValue({
      ok: true,
      response: {
        status: "suggested",
        snapshotChecksum: "a".repeat(64),
        lockVersion: 3,
        suggestion: suggestedDef as unknown as Record<string, unknown>,
        patch: [],
        citations: [
          {
            sourceType: "own",
            sourceKind: "file",
            sourceId: "src-1",
            sourceVersion: 2,
            chunkRef: "sec-1",
            appId: BASE_DRAFT.appId,
            title: "Tài liệu nghiệp vụ kho",
          },
        ],
      },
    });

    render(
      <AppDesignerV25
        initialDraft={BASE_DRAFT}
        initialDraftStatus="draft"
        initialLockVersion={3}
        catalogFeatures={CATALOG}
        canEdit={true}
      />,
    );

    // Bấm Gợi ý bằng AI -> mở hộp xem trước khác biệt + nguồn
    fireEvent.click(screen.getByTestId("btn-ai-suggest"));
    await waitFor(() => {
      expect(screen.getByTestId("ai-suggestion-modal")).toBeTruthy();
    });
    expect(mockSuggestAction).toHaveBeenCalledWith(BASE_DRAFT.appId, 1, {
      definition: BASE_DRAFT,
      baseLockVersion: 3,
    });
    expect(screen.getByTestId("ai-suggestion-diff").textContent).toContain(
      "Tổng số vật tư",
    );
    expect(screen.getByTestId("ai-suggestion-citations").textContent).toContain(
      "Tài liệu nghiệp vụ kho",
    );

    // Bấm Bỏ qua -> đóng modal, KHÔNG gọi saveDraftV25Action
    fireEvent.click(screen.getByTestId("btn-dismiss-ai-suggestion"));
    expect(screen.queryByTestId("ai-suggestion-modal")).toBeNull();
    expect(mockSaveDraftV25Action).not.toHaveBeenCalled();

    // Mở lại và bấm Áp dụng gặp 409 -> hiện thông báo xung đột + nút Tải lại bản nháp
    mockSaveDraftV25Action.mockResolvedValueOnce({
      ok: false,
      status: 409,
      kind: "conflict",
      error: "Bản nháp đã bị sửa ở nơi khác.",
    });

    fireEvent.click(screen.getByTestId("btn-ai-suggest"));
    await waitFor(() => expect(screen.getByTestId("ai-suggestion-modal")).toBeTruthy());
    fireEvent.click(screen.getByTestId("btn-apply-ai-suggestion"));

    await waitFor(() => {
      expect(mockSaveDraftV25Action).toHaveBeenCalledWith(
        expect.objectContaining({
          appId: BASE_DRAFT.appId,
          version: 1,
          lockVersion: 3,
        }),
      );
      expect(screen.getByTestId("ai-suggestion-apply-error").textContent).toContain(
        "thay đổi ở nơi khác",
      );
      expect(screen.getByTestId("btn-reload-ai-suggestion-conflict")).toBeTruthy();
    });
  });

  it("hiện thông báo đúng khi unavailable/disabled hoặc 403, không đổi nháp", async () => {
    mockSuggestAction.mockResolvedValueOnce({
      ok: true,
      response: {
        status: "unavailable",
        reason: "disabled",
        retryable: false,
        citations: [],
      },
    });

    render(
      <AppDesignerV25
        initialDraft={BASE_DRAFT}
        initialDraftStatus="draft"
        initialLockVersion={1}
        catalogFeatures={CATALOG}
        canEdit={true}
      />,
    );

    fireEvent.click(screen.getByTestId("btn-ai-suggest"));
    await waitFor(() => {
      expect(document.body.textContent).toContain(
        "Trợ lý chưa bật cho ứng dụng này",
      );
    });
    expect(screen.queryByTestId("ai-suggestion-modal")).toBeNull();
    expect(mockSaveDraftV25Action).not.toHaveBeenCalled();
  });
});
