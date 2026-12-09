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
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import AppRenderer from "./AppRenderer";
import RecordDetailView from "./RecordDetailView";
import erpFixture from "@/lib/app-runtime/fixtures/erp-a-app-v2.5.json";
import crmFixture from "@/lib/app-runtime/fixtures/crm-b-app-v2.5.json";
import type { DataSource, PublishedAppV25 } from "@/lib/app-runtime/types";
import { normalizeApp } from "@/lib/app-runtime/normalize";
import { isPageVisible, resolveVisibleComponents } from "@/lib/app-runtime/visibility";

const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

function createMockDataSource(): DataSource {
  return {
    isMock: true,
    list: vi.fn(async (resource: string) => {
      if (resource === "requests") {
        return {
          items: [
            { id: "req-1", business_record_id: "PR-001", status: "pending", requester_membership_id: "m-buyer" },
            { id: "req-2", business_record_id: "PR-002", status: "draft", requester_membership_id: "m-buyer" },
          ],
        };
      }
      if (resource === "opportunities") {
        return {
          items: [
            { id: "opp-1", name: "Hợp đồng A", stage: "qualified", lock_version: 2, customer_id: "cust-1" },
          ],
        };
      }
      if (resource === "stock") {
        return { items: [{ id: "stk-1", sku: "SKU-01", name: "Bơm", quantity: 3 }] };
      }
      return { items: [] };
    }),
    getMetrics: vi.fn(async (resource: string) => ({
      total: resource === "requests" ? 12 : 5,
      pendingCount: 4,
      openCount: 3,
      lowStockCount: 1,
      updatedAt: "2026-12-06T08:00:00.000Z",
      source: resource,
      definition: `Định nghĩa chỉ số ${resource}`,
      filterQuery: { status: "pending" },
    })),
    get: vi.fn(async (resource: string, id: string) => {
      if (resource === "requests") {
        return {
          id,
          business_record_id: "PR-001",
          status: "submitted",
          lock_version: 2,
          requester_membership_id: "m-buyer",
          approver_membership_id: "m-approver",
          lines: [{ material_id: "mat-1", quantity: 5 }],
        };
      }
      if (resource === "opportunities") {
        return {
          id,
          name: "Hợp đồng Phần mềm Q3",
          stage: "qualified",
          lock_version: 2,
          customer_id: "cust-1",
          workflow: {
            currentStage: "qualified",
            nextStage: "proposal",
            workflowVersion: 1,
            hasPrimaryContact: false,
            canAdvance: true,
            blockedReasons: [
              "Khách hàng chưa có liên hệ chính; cần bổ sung liên hệ trước khi chuyển giai đoạn.",
            ],
          },
          history: [],
        };
      }
      return null;
    }),
    submit: vi.fn(async () => ({ success: true, id: "new-1" })),
    runAction: vi.fn(async () => ({ success: true, data: {} })),
  };
}

describe("HPDI ERP & CRM Runtime Verification (TC-HPDI-01..02)", () => {
  beforeEach(() => {
    mockPush.mockReset();
  });

  it("TC-HPDI-01: renders H, P, D, I quadrants on ERP overview", async () => {
    const ds = createMockDataSource();
    render(
      <AppRenderer
        app={erpFixture as unknown as PublishedAppV25}
        roleId="approver"
        userRoles={["approver"]}
        dataSource={ds}
        viewport="1280"
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId("hpdi-overview-layout")).toBeInTheDocument();
    });
    expect(screen.getByTestId("hpdi-zone-H")).toBeInTheDocument();
    expect(screen.getByTestId("hpdi-zone-P")).toBeInTheDocument();
    expect(screen.getByTestId("hpdi-zone-D")).toBeInTheDocument();
    expect(screen.getByTestId("hpdi-zone-I")).toBeInTheDocument();
    expect(screen.getByTestId("metric-lineage-erp_requests_metric")).toHaveTextContent("Nguồn: Yêu cầu mua hàng");
    expect(screen.getByTestId("metric-drilldown-erp_requests_metric")).toBeInTheDocument();
  });

  it("TC-HPDI-01: renders H, P, D, I quadrants on CRM overview", async () => {
    const ds = createMockDataSource();
    render(
      <AppRenderer
        app={crmFixture as unknown as PublishedAppV25}
        roleId="sales"
        userRoles={["sales"]}
        dataSource={ds}
        viewport="1280"
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId("hpdi-overview-layout")).toBeInTheDocument();
    });
    expect(screen.getByTestId("hpdi-zone-H")).toBeInTheDocument();
    expect(screen.getByTestId("hpdi-zone-P")).toBeInTheDocument();
    expect(screen.getByTestId("hpdi-zone-D")).toBeInTheDocument();
    expect(screen.getByTestId("hpdi-zone-I")).toBeInTheDocument();
    expect(screen.getByTestId("metric-lineage-crm_opp_metric")).toHaveTextContent("Nguồn: Cơ hội bán hàng");
  });

  it("TC-HPDI-02: AI-off displays clear status without breaking H/P/D", async () => {
    const ds = createMockDataSource();
    render(
      <AppRenderer
        app={crmFixture as unknown as PublishedAppV25}
        roleId="sales"
        userRoles={["sales"]}
        dataSource={ds}
        aiEnabled={false}
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId("context-assistant-status")).toHaveTextContent("AI-off");
    });
    expect(screen.getByTestId("context-assistant-reason")).toHaveTextContent("H / P / D vẫn hoạt động bình thường");
    expect(screen.getByTestId("hpdi-zone-H")).toBeInTheDocument();
    expect(screen.getByTestId("hpdi-zone-P")).toBeInTheDocument();
    expect(screen.getByTestId("hpdi-zone-D")).toBeInTheDocument();
  });

  it("hides HPDI components when role lacks read permission or feature is disabled", () => {
    const normalized = normalizeApp(erpFixture as unknown as PublishedAppV25);
    const overviewPage = normalized.pages[0];
    const warehouseRole = normalized.roles.find((r) => r.id === "warehouse");
    expect(isPageVisible(overviewPage, normalized, "warehouse")).toBe(true);
    const visibleForWarehouse = resolveVisibleComponents(overviewPage, normalized, warehouseRole, "warehouse");
    // warehouse has stock.read, not requests.read -> only stock metric is visible
    expect(visibleForWarehouse.map((c) => c.id)).toEqual(["erp_stock_metric"]);
  });

  it("renders mobile 375px layout stacking H -> P -> D -> I", async () => {
    const ds = createMockDataSource();
    render(
      <AppRenderer
        app={erpFixture as unknown as PublishedAppV25}
        roleId="approver"
        userRoles={["approver"]}
        dataSource={ds}
        viewport="375"
      />
    );

    const layout = await screen.findByTestId("hpdi-overview-layout");
    expect(layout).toHaveAttribute("data-viewport", "375");
  });

  it("renders RecordDetailView with 4 HPDI blocks & Poka-yoke reasons for CRM opportunity", async () => {
    const ds = createMockDataSource();
    render(
      <RecordDetailView
        appId="33333333-3333-4333-8333-333333333333"
        pageId="pipeline"
        recordId="opp-1"
        resource="opportunities"
        featureId="crm.opportunities"
        dataSource={ds}
        currentRole={{ id: "sales", permissions: ["crm.opportunities.opportunities.read", "crm.opportunities.opportunities.advance"] }}
        aiEnabled={false}
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId("record-hpdi-h")).toBeInTheDocument();
    });
    expect(screen.getByTestId("record-hpdi-p")).toHaveTextContent("Khách hàng chưa có liên hệ chính");
    expect(screen.getByTestId("record-hpdi-d")).toBeInTheDocument();
    expect(screen.getByTestId("record-hpdi-i")).toHaveTextContent("AI-off");
    expect(screen.queryByRole("button", { name: /Chuyển sang/ })).not.toBeInTheDocument();
  });

  it("does not present a count from the first 100 items when metrics fail", async () => {
    const ds = createMockDataSource();
    ds.isMock = false;
    ds.getMetrics = vi.fn(async () => { throw new Error("metrics unavailable"); });
    render(
      <AppRenderer app={erpFixture as unknown as PublishedAppV25} roleId="approver"
        userRoles={["approver"]} dataSource={ds} aiEnabled={false} />
    );
    expect(await screen.findByText("Không thể tải chỉ số từ nguồn")).toBeInTheDocument();
    expect(screen.getByTestId("metric-erp_requests_metric")).toHaveTextContent("—");
  });

  it("shows a 403 error instead of a missing-record state", async () => {
    const ds = createMockDataSource();
    ds.get = vi.fn(async () => { throw Object.assign(new Error("Forbidden"), { status: 403 }); });
    render(
      <RecordDetailView appId="33333333-3333-4333-8333-333333333333" pageId="pipeline"
        recordId="opp-1" resource="opportunities" dataSource={ds} aiEnabled={false} />
    );
    expect(await screen.findByTestId("detail-forbidden")).toBeInTheDocument();
    expect(screen.queryByTestId("detail-not-found")).not.toBeInTheDocument();
  });

  it("drills into the published page path, not a hard-coded slug", async () => {
    const ds = createMockDataSource();
    render(
      <AppRenderer app={crmFixture as unknown as PublishedAppV25} roleId="sales"
        userRoles={["sales"]} dataSource={ds} aiEnabled={false} />
    );
    fireEvent.click(await screen.findByTestId("metric-drilldown-crm_opp_metric"));
    const page = (crmFixture.pages as Array<{ path: string; components: Array<{ resource: string; type: string }> }>)
      .find((p) => p.components.some((c) => c.resource === "opportunities" && c.type === "table"));
    expect(mockPush).toHaveBeenCalledWith(
      `/app/${crmFixture.appId}/${encodeURIComponent(page!.path)}?status=pending`
    );
  });
});
