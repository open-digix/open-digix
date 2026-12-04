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
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import FormComponent from "./FormComponent";
import TableComponent from "./TableComponent";
import Sidebar from "@/components/workspace/Sidebar";
import { MockDataSource } from "@/lib/app-runtime/data-source";
import { renderMembershipText } from "@/lib/app-runtime/display";
import type { NormalizedComponent } from "@/lib/app-runtime/types";

// Mock next/navigation
vi.mock("next/navigation", () => ({
  usePathname: () => "/app/11111111-1111-4111-8111-111111111111/purchase",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

// Sidebar đọc app đang mở từ API runtime (B11 đã lọc trang theo vai trò).
vi.mock("@/lib/app-config/actions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/app-config/actions")>();
  const { FIXTURE_ERP_A } = await import("@/lib/app-runtime/fixtures");
  return {
    ...actual,
    getRuntimeMetaAction: vi.fn().mockResolvedValue({ app: FIXTURE_ERP_A }),
  };
});

describe("Kiem tra sua giao dien 30/11", () => {
  describe("1. Sidebar theme Toi: chi 1 muc duoc to active khi trong app", () => {
    it("khi o trang /app/[appId]/purchase, chi muc trang con co class active, muc Ung dung co class in-app", async () => {
      render(
        <Sidebar
          roles={["employee", "buyer"]}
          isOpen={true}
          onClose={vi.fn()}
        />
      );

      // Muc trang con "Yeu cau mua" phai co class active va aria-current="page"
      const pageLinks = await screen.findAllByRole("link", { name: /Yêu cầu mua/i });
      expect(pageLinks.length).toBeGreaterThan(0);
      const appNavLink = pageLinks[0];
      expect(appNavLink.className).toContain("active");
      expect(appNavLink.getAttribute("aria-current")).toBe("page");

      // Muc "Ung dung" trong he thong chi co class in-app, khong co active, khong co aria-current="page"
      const appsLink = screen.getByRole("link", { name: /^Ứng dụng$/ });
      expect(appsLink.className).toContain("in-app");
      expect(appsLink.className).not.toContain("active");
      expect(appsLink.getAttribute("aria-current")).toBeNull();
    });
  });

  describe("2. O tim kiem va nut lam moi bang", () => {
    it("render dung class table-header-toolbar va table-search-cluster", () => {
      const dataSource = new MockDataSource();
      const comp: NormalizedComponent = {
        id: "table_test",
        type: "table",
        componentVersion: 1,
        featureId: "erp.purchase_requests",
        resource: "requests",
        zone: "main",
        order: 0,
        hidden: false,
      };

      const { container } = render(
        <TableComponent component={comp} dataSource={dataSource} />
      );

      const toolbar = container.querySelector(".table-header-toolbar");
      expect(toolbar).not.toBeNull();

      const searchCluster = container.querySelector(".table-search-cluster");
      expect(searchCluster).not.toBeNull();

      const input = searchCluster?.querySelector("input.input");
      expect(input).not.toBeNull();

      const reloadBtn = searchCluster?.querySelector("button.reload-btn");
      expect(reloadBtn).not.toBeNull();
    });
  });

  describe("3. Form Tao yeu cau mua: chon vat tu + so luong, them dong, Luu ban nhap", () => {
    it("cho phep them dong vat tu va submit tao ban nhap thanh cong", async () => {
      const dataSource = new MockDataSource();
      const comp: NormalizedComponent = {
        id: "form_purchase",
        type: "form",
        componentVersion: 1,
        featureId: "erp.purchase_requests",
        resource: "requests",
        action: "create",
        zone: "main",
        order: 0,
        hidden: false,
      };

      render(<FormComponent component={comp} dataSource={dataSource} />);

      // Cho nạp xong vat tu
      await waitFor(() => {
        expect(screen.getByRole("button", { name: "Lưu bản nháp" })).toBeDefined();
      });

      // Nut "+ Thêm dòng vật tư"
      const addLineBtn = screen.getByRole("button", { name: "+ Thêm dòng vật tư" });
      fireEvent.click(addLineBtn);

      // Kiem tra co 2 dong vat tu (Vat tu #1 va Vat tu #2)
      expect(screen.getByText("Vật tư #1")).toBeDefined();
      expect(screen.getByText("Vật tư #2")).toBeDefined();

      // Bấm "Lưu bản nháp"
      const submitBtn = screen.getByRole("button", { name: "Lưu bản nháp" });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(screen.getByRole("alert")).toBeDefined();
        expect(screen.getByText(/trạng thái Nháp thành công/i)).toBeDefined();
      });

      // Kiem tra du lieu trong mock data da them 1 ban ghi moi co status = draft
      const list = await dataSource.list("requests");
      expect(list.items.length).toBeGreaterThan(0);
      const newest = list.items[0];
      expect(newest.status).toBe("draft");
      expect(Array.isArray(newest.lines)).toBe(true);
      expect((newest.lines as unknown[]).length).toBe(2);
    });
  });

  describe("4. Cot Nguoi tao hien ten hoac 'Ban', khong con membersh...", () => {
    it("anh xa dung ten nguoi va 'Ban'", () => {
      expect(renderMembershipText("membership-dung")).toBe("Dũng");
      expect(renderMembershipText("membership-khoa")).toBe("Khoa");
      expect(renderMembershipText("membership-tuan")).toBe("Tuấn");
      expect(renderMembershipText("membership-yen")).toBe("Yến");
      expect(renderMembershipText("membership-bao")).toBe("Bảo");
      expect(renderMembershipText("membership-dung", "membership-dung")).toBe("Bạn");
      expect(renderMembershipText("user-123", "user-123")).toBe("Bạn");
      expect(renderMembershipText("membership-01936e7a-1111")).toBe("TV-0193");
      expect(renderMembershipText("Nguyễn Văn Hùng")).toBe("Nguyễn Văn Hùng");
    });

    it("TableComponent khong dung font monospace cho o Nguoi tao", async () => {
      const dataSource = new MockDataSource();
      const comp: NormalizedComponent = {
        id: "table_requests",
        type: "table",
        componentVersion: 1,
        featureId: "erp.purchase_requests",
        resource: "requests",
        zone: "main",
        order: 0,
        hidden: false,
      };

      const { container } = render(
        <TableComponent
          component={comp}
          dataSource={dataSource}
          currentMembershipId="membership-dung"
        />
      );

      await waitFor(() => {
        // Dong 1 do membership-dung tao nen hien "Bạn" (co the co ca o desktop table lan mobile card)
        expect(screen.getAllByText("Bạn").length).toBeGreaterThan(0);
      });

      // Kiem tra khong con the nao co font-family monospace chua "membersh..."
      const monospaceSpans = container.querySelectorAll("span[style*='monospace']");
      expect(monospaceSpans.length).toBe(0);
    });
  });

  describe("5. Bang vat tu o cot ben (zone: side) chi co SKU, Ten, Don vi, khong cuon ngang", () => {
    it("chi render cac cot sku, name, unit (va stock neu co), khong co Nguoi tao, Phien ban, Thao tac", async () => {
      const dataSource = new MockDataSource();
      const comp: NormalizedComponent = {
        id: "materials_list",
        type: "table",
        componentVersion: 1,
        featureId: "erp.materials",
        resource: "materials",
        zone: "side",
        order: 1,
        hidden: false,
      };

      render(
        <TableComponent
          component={comp}
          dataSource={dataSource}
          appId="11111111-1111-4111-8111-111111111111"
          pageId="purchase"
        />
      );

      await waitFor(() => {
        expect(screen.getAllByText("THEP-H150").length).toBeGreaterThan(0);
      });

      // Tieu de cot phai co Mã SKU, Tên, Đơn vị tính
      expect(screen.getByText("Mã SKU")).toBeDefined();
      expect(screen.getByText("Tên")).toBeDefined();
      expect(screen.getByText("Đơn vị tính")).toBeDefined();

      // KHONG duoc co cot Người tạo, Phiên bản, Thao tác
      expect(screen.queryByText("Người tạo")).toBeNull();
      expect(screen.queryByText("Phiên bản")).toBeNull();
      expect(screen.queryByText("Thao tác")).toBeNull();
    });
  });
});
