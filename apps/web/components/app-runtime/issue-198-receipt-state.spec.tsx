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
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import RecordDetailView from "./RecordDetailView";
import type { AppRole, DataSource } from "@/lib/app-runtime/types";
import { formatApiErrorVi } from "@/lib/api/errors";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("./components/ContextAssistantCard", () => ({
  default: () => null,
}));

const warehouseRole: AppRole = {
  id: "warehouse",
  permissions: [
    "erp.purchase_requests.requests.read",
    "erp.inventory.receipts.read",
    "erp.inventory.receipts.receive",
  ],
};

function makeApprovedRequest() {
  return {
    id: "req-198",
    status: "approved",
    title: "Yêu cầu mua vật tư MẪU THỬ",
    lockVersion: 2,
    createdByMembershipId: "mem-buyer",
    approvedByMembershipId: "mem-approver",
    createdAt: "2026-12-06T08:00:00.000Z",
    lines: [],
  };
}

describe("Issue #198: Purchase request received state", () => {
  it("maps RECEIPT_ALREADY_EXISTS to Vietnamese in formatApiErrorVi", () => {
    expect(
      formatApiErrorVi({ code: "RECEIPT_ALREADY_EXISTS", message: "raw" }).title,
    ).toBe("Yêu cầu này đã được nhập kho.");
  });

  it("hides receive button and shows Đã nhập kho with receipt link when receipt exists", async () => {
    const dataSource: DataSource = {
      isMock: false,
      list: vi.fn(async (resource: string) => {
        if (resource === "receipts") {
          return {
            items: [
              {
                id: "rcpt-001",
                requestId: "req-198",
                receivedByMembershipId: "mem-warehouse",
                createdAt: "2026-12-06T10:30:00.000Z",
              },
            ],
            total: 1,
          };
        }
        return { items: [], total: 0 };
      }),
      get: vi.fn(async () => makeApprovedRequest()),
      submit: vi.fn(async () => ({ success: true })),
      runAction: vi.fn(async () => ({ success: true, data: { items: [] } })),
    };

    render(
      <RecordDetailView
        appId="app-erp-1"
        pageId="yeu-cau-mua"
        recordId="req-198"
        resource="requests"
        featureId="erp.purchase_requests"
        dataSource={dataSource}
        currentRole={warehouseRole}
        currentMembershipId="mem-warehouse"
        receiptsPagePath="phieu-nhap-kho"
      />,
    );

    const statusBox = await screen.findByTestId("purchase-request-received-status");
    expect(statusBox.textContent).toContain("Đã nhập kho");
    expect(statusBox.textContent).toContain("Bạn");
    expect(screen.queryByTestId("btn-receive-inventory")).toBeNull();

    const link = screen.getByTestId("link-view-receipt") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe(
      "/app/app-erp-1/phieu-nhap-kho/rcpt-001?resource=receipts",
    );
  });

  it("hides receive button immediately after receiving succeeds", async () => {
    let created = false;
    const dataSource: DataSource = {
      isMock: false,
      list: vi.fn(async (resource: string) => {
        if (resource === "receipts" && created) {
          return {
            items: [
              {
                id: "rcpt-new",
                requestId: "req-198",
                receivedByMembershipId: "mem-warehouse",
                createdAt: "2026-12-07T09:00:00.000Z",
              },
            ],
            total: 1,
          };
        }
        return { items: [], total: 0 };
      }),
      get: vi.fn(async () => makeApprovedRequest()),
      submit: vi.fn(async () => {
        created = true;
        return {
          success: true,
          data: {
            id: "rcpt-new",
            requestId: "req-198",
            receivedByMembershipId: "mem-warehouse",
            createdAt: "2026-12-07T09:00:00.000Z",
          },
        };
      }),
      runAction: vi.fn(async () => ({ success: true, data: { items: [] } })),
    };

    render(
      <RecordDetailView
        appId="app-erp-1"
        pageId="yeu-cau-mua"
        recordId="req-198"
        resource="requests"
        featureId="erp.purchase_requests"
        dataSource={dataSource}
        currentRole={warehouseRole}
        currentMembershipId="mem-warehouse"
        receiptsPagePath="phieu-nhap-kho"
      />,
    );

    const btn = await screen.findByTestId("btn-receive-inventory");
    fireEvent.click(btn);

    await waitFor(() => {
      expect(screen.queryByTestId("btn-receive-inventory")).toBeNull();
      expect(screen.getByTestId("purchase-request-received-status")).toBeTruthy();
    });
  });

  it("shows Vietnamese message when backend returns 409 RECEIPT_ALREADY_EXISTS", async () => {
    const dataSource: DataSource = {
      isMock: false,
      list: vi.fn(async () => ({ items: [], total: 0 })),
      get: vi.fn(async () => makeApprovedRequest()),
      submit: vi.fn(async () => ({
        success: false,
        status: 409,
        code: "RECEIPT_ALREADY_EXISTS",
        message: "Yêu cầu này đã được nhập kho.",
      })),
      runAction: vi.fn(async () => ({ success: true, data: { items: [] } })),
    };

    render(
      <RecordDetailView
        appId="app-erp-1"
        pageId="yeu-cau-mua"
        recordId="req-198"
        resource="requests"
        featureId="erp.purchase_requests"
        dataSource={dataSource}
        currentRole={warehouseRole}
        currentMembershipId="mem-warehouse"
      />,
    );

    const btn = await screen.findByTestId("btn-receive-inventory");
    fireEvent.click(btn);

    await waitFor(() => {
      expect(screen.getByText("Yêu cầu này đã được nhập kho.")).toBeTruthy();
    });
  });
});
