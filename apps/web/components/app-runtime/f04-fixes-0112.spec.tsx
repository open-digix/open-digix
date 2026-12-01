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
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import {
  MockDataSource,
  getSessionMockDataSource,
  clearSessionMockStoreCache,
} from "@/lib/app-runtime/data-source";
import { formatHistoryResultVi, formatHistoryActionVi } from "@/lib/app-runtime/display";
import RecordDetailView from "./RecordDetailView";
import AppRenderer from "./AppRenderer";
import FormComponent from "./components/FormComponent";
import erpFixture from "@/lib/app-runtime/fixtures/erp-a-app-v2.5.json";
import type { AppRole, NormalizedComponent, PublishedAppV25 } from "@/lib/app-runtime/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/app/11111111-1111-4111-8111-111111111111/purchase",
}));

const erpApp = erpFixture as unknown as PublishedAppV25;
const buyerRole = erpApp.roles.find((r) => r.id === "buyer") as AppRole;
const approverRole = erpApp.roles.find((r) => r.id === "approver") as AppRole;
const warehouseRole = erpApp.roles.find((r) => r.id === "warehouse") as AppRole;

describe("Kiem tra sua 6 loi F04 (01/12)", () => {
  beforeEach(() => {
    clearSessionMockStoreCache();
    window.sessionStorage.clear();
  });

  describe("1. Kho du lieu mau dung chung trong phien & nut Dat lai du lieu mau", () => {
    it("giu du lieu sau khi chuyen trang va tai lai (sessionStorage), resetData dua ve ban dau", async () => {
      const ds1 = getSessionMockDataSource("tenant-a", "app-erp", {
        currentRole: approverRole,
        currentMembershipId: "membership-approver",
      });

      const res = await ds1.runAction("requests", "approve", { id: "PR-2026-002" });
      expect(res.success).toBe(true);

      // Lay lai instance cung phien
      const ds2 = getSessionMockDataSource("tenant-a", "app-erp", {
        currentRole: approverRole,
        currentMembershipId: "membership-approver",
      });
      const rec = await ds2.get("requests", "PR-2026-002");
      expect(rec?.status).toBe("approved");

      // Mo phong F5: xoa cache RAM, giu nguyen sessionStorage
      clearSessionMockStoreCache();
      const dsAfterF5 = getSessionMockDataSource("tenant-a", "app-erp", {
        currentRole: approverRole,
        currentMembershipId: "membership-approver",
      });
      const recAfterF5 = await dsAfterF5.get("requests", "PR-2026-002");
      expect(recAfterF5?.status).toBe("approved");

      // Dat lai du lieu mau
      dsAfterF5.resetData();
      const recReset = await dsAfterF5.get("requests", "PR-2026-002");
      expect(recReset?.status).toBe("submitted");
    });

    it("hien thi thong diep phien va nut Dat lai du lieu mau co hop xac nhan", async () => {
      const ds = new MockDataSource({ currentRole: buyerRole });
      const resetSpy = vi.spyOn(ds, "resetData");

      render(
        <AppRenderer
          app={erpApp}
          roleId="buyer"
          dataSource={ds}
          currentMembershipId="membership-dung"
        />
      );

      expect(screen.getByText(/Dữ liệu mẫu chỉ giữ trong phiên này/i)).toBeDefined();
      const resetBtn = screen.getByTestId("btn-reset-mock-data");
      fireEvent.click(resetBtn);

      expect(screen.getByTestId("reset-mock-modal")).toBeDefined();
      fireEvent.click(screen.getByTestId("btn-confirm-reset-mock"));

      expect(resetSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("mock-reset-notice")).toBeDefined();
    });
  });

  describe("2. Phan quyen hanh dong theo vai tro (UI + MockDataSource 403)", () => {
    it("Nguoi mua hang khong thay nut Phe duyet / Tu choi va MockDataSource chan 403", async () => {
      const ds = new MockDataSource({
        currentRole: buyerRole,
        currentMembershipId: "membership-dung",
      });

      // MockDataSource tra 403 khi buyer co tinh goi approve/reject/receive
      const approveRes = await ds.runAction("requests", "approve", { id: "PR-2026-002" });
      expect(approveRes.success).toBe(false);
      expect(approveRes.status).toBe(403);

      const rejectRes = await ds.runAction("requests", "reject", {
        id: "PR-2026-002",
        reason: "Test",
      });
      expect(rejectRes.success).toBe(false);
      expect(rejectRes.status).toBe(403);

      const receiveRes = await ds.submit("receipts", "create", { requestId: "PR-2026-003" });
      expect(receiveRes.success).toBe(false);
      expect(receiveRes.status).toBe(403);

      // UI an nut Phe duyet / Tu choi voi buyer tren yeu cau Cho duyet
      render(
        <RecordDetailView
          appId={erpApp.appId}
          pageId="purchase"
          recordId="PR-2026-002"
          resource="requests"
          dataSource={ds}
          currentRole={buyerRole}
          currentMembershipId="membership-dung"
        />
      );

      await waitFor(() => {
        expect(screen.getByTestId("record-detail-view")).toBeDefined();
      });
      expect(screen.queryByTestId("btn-approve-request")).toBeNull();
      expect(screen.queryByTestId("btn-reject-request")).toBeNull();
    });

    it("Nguoi tao khong the tu duyet yeu cau cua minh du co vai tro approver", async () => {
      const ds = new MockDataSource({
        currentRole: approverRole,
        currentMembershipId: "membership-khoa",
      });

      const selfApprove = await ds.runAction("requests", "approve", { id: "PR-2026-002" });
      expect(selfApprove.success).toBe(false);
      expect(selfApprove.status).toBe(403);

      render(
        <RecordDetailView
          appId={erpApp.appId}
          pageId="purchase"
          recordId="PR-2026-002"
          resource="requests"
          dataSource={ds}
          currentRole={approverRole}
          currentMembershipId="membership-khoa"
        />
      );

      await waitFor(() => {
        expect(screen.getByTestId("self-approval-notice")).toBeDefined();
      });
      expect(screen.queryByTestId("btn-approve-request")).toBeNull();
    });

    it("Chi vai tro co quyen nhap kho moi thay nut Nhap kho vat tu o yeu cau Da duyet", async () => {
      const dsWarehouse = new MockDataSource({
        currentRole: warehouseRole,
        currentMembershipId: "membership-warehouse",
      });

      render(
        <RecordDetailView
          appId={erpApp.appId}
          pageId="purchase"
          recordId="PR-2026-003"
          resource="requests"
          dataSource={dsWarehouse}
          currentRole={warehouseRole}
          currentMembershipId="membership-warehouse"
        />
      );

      await waitFor(() => {
        expect(screen.getByTestId("btn-receive-inventory")).toBeDefined();
      });
    });
  });

  describe("3. Hop xac nhan Phe duyet va Hop ly do bat buoc khi Tu choi", () => {
    it("mo hop xac nhan truoc khi Phe duyet va hien thong bao tieng Viet", async () => {
      const ds = new MockDataSource({
        currentRole: approverRole,
        currentMembershipId: "membership-approver",
      });

      render(
        <RecordDetailView
          appId={erpApp.appId}
          pageId="purchase"
          recordId="PR-2026-002"
          resource="requests"
          dataSource={ds}
          currentRole={approverRole}
          currentMembershipId="membership-approver"
        />
      );

      await waitFor(() => {
        expect(screen.getByTestId("btn-approve-request")).toBeDefined();
      });

      fireEvent.click(screen.getByTestId("btn-approve-request"));
      expect(screen.getByTestId("approve-confirm-modal")).toBeDefined();
      expect(screen.getByText(/Phê duyệt yêu cầu/i)).toBeDefined();

      fireEvent.click(screen.getByTestId("btn-confirm-approve"));

      await waitFor(() => {
        expect(screen.getByTestId("detail-success-banner").textContent).toContain(
          "Đã phê duyệt yêu cầu mua thành công."
        );
      });
    });

    it("bao loi tai o khi bo trong ly do tu choi, nhap ly do thi thanh cong", async () => {
      const ds = new MockDataSource({
        currentRole: approverRole,
        currentMembershipId: "membership-approver",
      });

      render(
        <RecordDetailView
          appId={erpApp.appId}
          pageId="purchase"
          recordId="PR-2026-002"
          resource="requests"
          dataSource={ds}
          currentRole={approverRole}
          currentMembershipId="membership-approver"
        />
      );

      await waitFor(() => {
        expect(screen.getByTestId("btn-reject-request")).toBeDefined();
      });

      fireEvent.click(screen.getByTestId("btn-reject-request"));
      expect(screen.getByTestId("reject-request-form")).toBeDefined();

      // Bam xac nhan khi chua nhap ly do
      fireEvent.click(screen.getByTestId("btn-confirm-reject"));
      expect(screen.getByTestId("reject-reason-error").textContent).toContain(
        "Vui lòng nhập lý do từ chối yêu cầu."
      );

      // Nhap ly do va xac nhan
      const textarea = screen.getByLabelText(/Lý do từ chối/i);
      fireEvent.change(textarea, { target: { value: "Chưa đủ chứng từ báo giá" } });
      fireEvent.click(screen.getByTestId("btn-confirm-reject"));

      await waitFor(() => {
        expect(screen.getByTestId("detail-success-banner").textContent).toContain(
          "Đã từ chối yêu cầu mua."
        );
      });
    });
  });

  describe("4. Lich su thao tac hien tieng Viet (khong con 'success')", () => {
    it("chuyen doi ket qua va hanh dong sang tieng Viet", () => {
      expect(formatHistoryResultVi("success")).toEqual({
        label: "Thành công",
        className: "published",
      });
      expect(formatHistoryResultVi("failed")).toEqual({
        label: "Thất bại",
        className: "draft",
      });
      expect(formatHistoryActionVi("approve")).toBe("Phê duyệt yêu cầu");
      expect(formatHistoryActionVi("erp.purchase_requests.requests.submit")).toBe(
        "Gửi duyệt yêu cầu"
      );
      expect(formatHistoryActionVi("Tạo yêu cầu")).toBe("Tạo yêu cầu");
    });

    it("bang lich su trong RecordDetailView hien 'Thành công' thay vi 'success'", async () => {
      const ds = new MockDataSource({
        currentRole: buyerRole,
        currentMembershipId: "membership-dung",
      });

      render(
        <RecordDetailView
          appId={erpApp.appId}
          pageId="purchase"
          recordId="PR-2026-001"
          resource="requests"
          dataSource={ds}
          currentRole={buyerRole}
          currentMembershipId="membership-dung"
        />
      );

      await waitFor(() => {
        expect(screen.getByTestId("request-history-panel")).toBeDefined();
      });

      const historyPanel = screen.getByTestId("request-history-panel");
      expect(historyPanel.textContent).toContain("Thành công");
      expect(historyPanel.textContent).not.toContain("success");
    });
  });

  describe("6. Form Tao yeu cau mua an o 'Ma chung tu lien ket'", () => {
    it("khong render input req-business-id hay nhan Ma chung tu lien ket", async () => {
      const ds = new MockDataSource();
      const comp: NormalizedComponent = {
        id: "purchase_form",
        type: "form",
        componentVersion: 1,
        featureId: "erp.purchase_requests",
        resource: "requests",
        action: "create",
        zone: "main",
        order: 0,
        hidden: false,
      };

      render(<FormComponent component={comp} dataSource={ds} />);

      await waitFor(() => {
        expect(screen.getByText(/Danh mục vật tư đề xuất/i)).toBeDefined();
      });

      expect(screen.queryByText(/Mã chứng từ liên kết/i)).toBeNull();
      expect(document.getElementById("req-business-id")).toBeNull();
    });
  });
});
