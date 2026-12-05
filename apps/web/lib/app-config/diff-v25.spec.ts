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

import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { computeDraftDiffV25, evaluatePublishChecklist } from "./diff-v25";
import { CATALOG_FIXTURE_FEATURES } from "./__fixtures__/catalog";
import type { AppDraftDefinitionV25 } from "./types";
import type { PublishedAppV25 } from "../app-runtime/types";

function makeValidDraft(overrides?: Partial<AppDraftDefinitionV25>): AppDraftDefinitionV25 {
  return {
    schemaVersion: "2.5",
    startingPoint: "erp",
    tenantId: "tenant-test",
    appId: "app-test-1",
    version: 1,
    name: "Ứng dụng thử",
    features: [
      { id: "erp.materials", version: 1 },
      { id: "erp.purchase_requests", version: 1 },
    ],
    roles: [
      {
        id: "buyer",
        permissions: [
          "erp.materials.materials.read",
          "erp.purchase_requests.requests.read",
        ],
      },
    ],
    pages: [
      {
        id: "home",
        label: "Trang chủ",
        path: "trang_chu",
        layout: "single",
        menuOrder: 0,
        components: [
          {
            id: "tbl_materials",
            type: "table",
            featureId: "erp.materials",
            resource: "materials",
            zone: "main",
            label: "Danh sách vật tư",
            order: 0,
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe("computeDraftDiffV25", () => {
  it("trả về isFirstPublish=true khi chưa từng xuất bản", () => {
    const draft = makeValidDraft();
    const diff = computeDraftDiffV25(draft, null, CATALOG_FIXTURE_FEATURES);
    expect(diff.isFirstPublish).toBe(true);
    expect(diff.totalChanges).toBe(0);
    expect(diff.groups).toEqual([]);
  });

  it("phát hiện đầy đủ thay đổi chức năng, trang, thành phần và vai trò/quyền", () => {
    const published = makeValidDraft({ version: 1 }) as PublishedAppV25;
    const draft = makeValidDraft({
      version: 2,
      features: [
        { id: "erp.materials", version: 1 },
        { id: "erp.inventory", version: 1 },
      ],
      roles: [
        {
          id: "buyer",
          permissions: [
            "erp.materials.materials.read",
            "erp.inventory.stock.read",
          ],
        },
        {
          id: "warehouse",
          permissions: ["erp.inventory.stock.read"],
        },
      ],
      pages: [
        {
          id: "home",
          label: "Tổng quan vật tư",
          path: "trang_chu",
          layout: "two_columns",
          menuOrder: 0,
          components: [
            {
              id: "tbl_materials",
              type: "table",
              featureId: "erp.inventory",
              resource: "stock",
              zone: "side",
              label: "Tồn kho",
              order: 0,
            },
          ],
        },
        {
          id: "receipts",
          label: "Nhập kho",
          path: "nhap_kho",
          layout: "single",
          menuOrder: 1,
          components: [
            {
              id: "tbl_receipts",
              type: "table",
              featureId: "erp.inventory",
              resource: "receipts",
              zone: "main",
              label: "Phiếu nhập",
              order: 0,
            },
          ],
        },
      ],
    });

    const diff = computeDraftDiffV25(draft, published, CATALOG_FIXTURE_FEATURES);
    expect(diff.isFirstPublish).toBe(false);
    expect(diff.baseVersion).toBe(1);
    expect(diff.totalChanges).toBeGreaterThan(0);

    const featGroup = diff.groups.find((g) => g.id === "features");
    expect(featGroup?.entries.some((e) => e.kind === "added" && e.label.includes("Quản lý kho"))).toBe(true);
    expect(featGroup?.entries.some((e) => e.kind === "removed" && e.label.includes("Yêu cầu mua hàng"))).toBe(true);

    const pageGroup = diff.groups.find((g) => g.id === "pages");
    expect(pageGroup?.entries.some((e) => e.kind === "modified" && e.label.includes("Tổng quan vật tư"))).toBe(true);
    expect(pageGroup?.entries.some((e) => e.kind === "added" && e.label.includes("Nhập kho"))).toBe(true);

    const compGroup = diff.groups.find((g) => g.id === "components");
    expect(compGroup?.entries.some((e) => e.kind === "modified" && e.detail?.includes("Gắn dữ liệu"))).toBe(true);
    expect(compGroup?.entries.some((e) => e.kind === "added" && e.label.includes("Phiếu nhập"))).toBe(true);

    const roleGroup = diff.groups.find((g) => g.id === "roles");
    expect(
      roleGroup?.entries.some(
        (e) => e.kind === "added" && e.label.includes("Thêm vai trò"),
      ),
    ).toBe(true);
    expect(roleGroup?.entries.some((e) => e.kind === "removed" && e.label.includes("Gỡ quyền"))).toBe(true);
  });

  it("trả về totalChanges=0 khi bản nháp giống hệt phiên bản đã xuất bản", () => {
    const published = makeValidDraft({ version: 1 }) as PublishedAppV25;
    const draft = makeValidDraft({ version: 2 });
    const diff = computeDraftDiffV25(draft, published, CATALOG_FIXTURE_FEATURES);
    expect(diff.isFirstPublish).toBe(false);
    expect(diff.totalChanges).toBe(0);
    expect(diff.groups).toHaveLength(0);
  });
});

describe("evaluatePublishChecklist", () => {
  it("chặn xuất bản khi thiếu chức năng, vai trò, trang, thành phần, có lỗi hoặc chưa lưu", () => {
    const emptyDraft = makeValidDraft({
      features: [],
      roles: [],
      pages: [],
    });
    const res = evaluatePublishChecklist({
      draft: emptyDraft,
      isDirty: true,
      issues: [{ code: "EMPTY_FEATURES", path: "/features", message: "Thiếu" }],
      validationValid: false,
    });
    expect(res.ready).toBe(false);
    expect(res.blockingReasons.length).toBe(5);
  });

  it("chặn xuất bản khi có trang chưa chứa thành phần nào", () => {
    const draftWithEmptyPage = makeValidDraft({
      pages: [
        {
          id: "empty_p",
          label: "Trang trống",
          path: "trang_trong",
          layout: "single",
          components: [],
        },
      ],
    });
    const res = evaluatePublishChecklist({
      draft: draftWithEmptyPage,
      isDirty: false,
      issues: [],
      validationValid: true,
    });
    expect(res.ready).toBe(false);
    expect(res.blockingReasons.some((r) => r.includes("Trang trống"))).toBe(true);
  });

  it("muc trang trong tro dung toi khu thanh phan cua trang do (jumpPath)", () => {
    const base = makeValidDraft({});
    const draft = makeValidDraft({
      pages: [
        ...base.pages,
        { id: "empty_p", label: "Trang 2", path: "trang_2", layout: "single", components: [] },
      ],
    });
    const res = evaluatePublishChecklist({ draft, isDirty: false, issues: [], validationValid: true });
    const item = res.items.find((i) => i.id === "pages");
    expect(item?.jumpPath).toBe(`/pages/${base.pages.length}/components`);
  });

  it("cho phép xuất bản khi đủ điều kiện và đã lưu", () => {
    const res = evaluatePublishChecklist({
      draft: makeValidDraft(),
      isDirty: false,
      issues: [],
      validationValid: true,
    });
    expect(res.ready).toBe(true);
    expect(res.blockingReasons).toEqual([]);
  });
});
