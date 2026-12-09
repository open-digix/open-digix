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

import { describe, it, expect } from "vitest";
import { resolveEndpoint, inferFeatureId } from "./endpoint-mapping";

describe("Endpoint Mapping for CRM (B08 Contract)", () => {
  const appId = "11111111-1111-4111-8111-111111111111";
  const customerId = "22222222-2222-4222-8222-222222222222";
  const contactId = "33333333-3333-4333-8333-333333333333";
  const opportunityId = "44444444-4444-4444-8444-444444444444";
  const userId = "55555555-5555-4555-8555-555555555555";

  describe("Customers Mapping", () => {
    it("maps customers list without query", () => {
      const res = resolveEndpoint({
        appId,
        featureId: "crm.customers",
        resource: "customers",
        operation: "list",
      });
      expect(res.path).toBe(`/v1/apps/${appId}/customers`);
      expect(res.method).toBe("GET");
    });

    it("maps customers list with query limit and cursor", () => {
      const res = resolveEndpoint({
        appId,
        featureId: "crm.customers",
        resource: "customers",
        operation: "list",
        query: { limit: 10, cursor: "eyJhbGciOi..." },
      });
      expect(res.path).toBe(
        `/v1/apps/${appId}/customers?limit=10&cursor=eyJhbGciOi...`
      );
      expect(res.method).toBe("GET");
    });

    it("maps customer detail (get)", () => {
      const res = resolveEndpoint({
        appId,
        featureId: "crm.customers",
        resource: "customers",
        operation: "get",
        id: customerId,
      });
      expect(res.path).toBe(`/v1/apps/${appId}/customers/${customerId}`);
      expect(res.method).toBe("GET");
    });

    it("throws when customer id is missing for get", () => {
      expect(() =>
        resolveEndpoint({
          appId,
          featureId: "crm.customers",
          resource: "customers",
          operation: "get",
        })
      ).toThrow(/yêu cầu định dạng UUID/i);
    });

    it("maps customer create with Idempotency-Key and trimmed body", () => {
      const res = resolveEndpoint({
        appId,
        featureId: "crm.customers",
        resource: "customers",
        operation: "create",
        actionName: "create",
        payload: {
          code: "  KH-001  ",
          name: "  Công ty ABC  ",
          ignoredField: "should-not-be-in-body",
        },
        idempotencyKey: "idem-key-123",
      });
      expect(res.path).toBe(`/v1/apps/${appId}/customers`);
      expect(res.method).toBe("POST");
      expect(res.headers).toEqual({ "Idempotency-Key": "idem-key-123" });
      expect(res.body).toEqual({
        customerCode: "KH-001",
        name: "Công ty ABC",
      });
    });
  });

  describe("Contacts Mapping", () => {
    it("maps contacts list under customer", () => {
      const res = resolveEndpoint({
        appId,
        featureId: "crm.customers",
        resource: "contacts",
        operation: "list",
        parentId: customerId,
        query: { limit: 20 },
      });
      expect(res.path).toBe(
        `/v1/apps/${appId}/customers/${customerId}/contacts?limit=20`
      );
      expect(res.method).toBe("GET");
    });

    it("maps contact detail under customer", () => {
      const res = resolveEndpoint({
        appId,
        featureId: "crm.customers",
        resource: "contacts",
        operation: "get",
        parentId: customerId,
        id: contactId,
      });
      expect(res.path).toBe(
        `/v1/apps/${appId}/customers/${customerId}/contacts/${contactId}`
      );
      expect(res.method).toBe("GET");
    });

    it("maps contact create with null email and Idempotency-Key", () => {
      const res = resolveEndpoint({
        appId,
        featureId: "crm.customers",
        resource: "contacts",
        operation: "create",
        actionName: "create_contact",
        parentId: customerId,
        payload: {
          name: "  Nguyễn Văn A  ",
        },
        idempotencyKey: "idem-contact-1",
      });
      expect(res.path).toBe(
        `/v1/apps/${appId}/customers/${customerId}/contacts`
      );
      expect(res.method).toBe("POST");
      expect(res.headers).toEqual({ "Idempotency-Key": "idem-contact-1" });
      expect(res.body).toEqual({
        name: "Nguyễn Văn A",
        email: null,
      });
    });

    it("maps contact create with valid email", () => {
      const res = resolveEndpoint({
        appId,
        featureId: "crm.customers",
        resource: "contacts",
        operation: "create",
        parentId: customerId,
        payload: {
          name: "Nguyễn Văn A",
          email: " a@example.com ",
        },
      });
      expect(res.body).toEqual({
        name: "Nguyễn Văn A",
        email: "a@example.com",
      });
    });
  });

  describe("Opportunities Mapping", () => {
    it("maps opportunities list", () => {
      const res = resolveEndpoint({
        appId,
        featureId: "crm.opportunities",
        resource: "opportunities",
        operation: "list",
      });
      expect(res.path).toBe(`/v1/apps/${appId}/opportunities`);
      expect(res.method).toBe("GET");
    });

    it("maps opportunity detail (get)", () => {
      const res = resolveEndpoint({
        appId,
        featureId: "crm.opportunities",
        resource: "opportunities",
        operation: "get",
        id: opportunityId,
      });
      expect(res.path).toBe(`/v1/apps/${appId}/opportunities/${opportunityId}`);
      expect(res.method).toBe("GET");
    });

    it("maps opportunity create with Idempotency-Key and exact body", () => {
      const res = resolveEndpoint({
        appId,
        featureId: "crm.opportunities",
        resource: "opportunities",
        operation: "create",
        payload: {
          customerId: customerId,
          name: "Dự án mới",
          assigneeId: userId,
          extra: "discarded",
        },
        idempotencyKey: "idem-opp-create",
      });
      expect(res.path).toBe(`/v1/apps/${appId}/opportunities`);
      expect(res.method).toBe("POST");
      expect(res.headers).toEqual({ "Idempotency-Key": "idem-opp-create" });
      expect(res.body).toEqual({
        customerId: customerId,
        name: "Dự án mới",
        assigneeId: userId,
      });
    });

    it("maps opportunity advance action with expectedStage and expectedVersion", () => {
      const res = resolveEndpoint({
        appId,
        featureId: "crm.opportunities",
        resource: "opportunities",
        operation: "action",
        actionName: "advance",
        id: opportunityId,
        expectedStage: "new",
        expectedVersion: 1,
        idempotencyKey: "idem-advance-1",
      });
      expect(res.path).toBe(
        `/v1/apps/${appId}/opportunities/${opportunityId}/actions/advance`
      );
      expect(res.method).toBe("POST");
      expect(res.headers).toEqual({ "Idempotency-Key": "idem-advance-1" });
      expect(res.body).toEqual({
        expectedStage: "new",
        expectedVersion: 1,
      });
    });
  });

  describe("Inference and Error Handling", () => {
    it("infers featureId from resource name when omitted", () => {
      expect(inferFeatureId("customers")).toBe("crm.customers");
      expect(inferFeatureId("contacts")).toBe("crm.customers");
      expect(inferFeatureId("opportunities")).toBe("crm.opportunities");
      expect(inferFeatureId("materials")).toBe("erp.materials");
    });

    it("resolves endpoint successfully when featureId is omitted", () => {
      const res = resolveEndpoint({
        appId,
        resource: "customers",
        operation: "list",
      });
      expect(res.path).toBe(`/v1/apps/${appId}/customers`);
    });

    it("throws clear error for unmapped resource/operation", () => {
      expect(() =>
        resolveEndpoint({
          appId,
          resource: "unknown_resource",
          operation: "list",
        })
      ).toThrow("Thao tác hoặc tài nguyên yêu cầu không được hỗ trợ");
    });
  });

  describe("Path Parameter Validation & Security (Anti-traversal / Injection)", () => {
    it.each([
      "../x",
      "a/b",
      "x?y=1",
      "",
      "   ",
      "not-a-uuid",
      "12345",
      "../../etc/passwd",
    ])("rejects invalid id '%s'", (badId) => {
      expect(() =>
        resolveEndpoint({
          appId,
          featureId: "crm.customers",
          resource: "customers",
          operation: "get",
          id: badId,
        })
      ).toThrow(/yêu cầu định dạng UUID/i);
    });

    it.each([
      "../x",
      "a/b",
      "x?y=1",
      "",
      "not-a-uuid",
    ])("rejects invalid appId '%s'", (badAppId) => {
      expect(() =>
        resolveEndpoint({
          appId: badAppId,
          featureId: "crm.customers",
          resource: "customers",
          operation: "list",
        })
      ).toThrow(/yêu cầu định dạng UUID/i);
    });

    it.each([
      "../x",
      "a/b",
      "x?y=1",
      "",
      "not-a-uuid",
    ])("rejects invalid parentId '%s'", (badParentId) => {
      expect(() =>
        resolveEndpoint({
          appId,
          featureId: "crm.customers",
          resource: "contacts",
          operation: "list",
          parentId: badParentId,
        })
      ).toThrow(/yêu cầu định dạng UUID/i);
    });

    it("accepts valid UUIDs and encodes dynamic segments safely", () => {
      const res = resolveEndpoint({
        appId,
        featureId: "crm.customers",
        resource: "customers",
        operation: "get",
        id: customerId,
      });
      expect(res.path).toBe(`/v1/apps/${appId}/customers/${customerId}`);
    });

    it("rejects cursor exceeding maximum length (512 chars)", () => {
      const longCursor = "a".repeat(513);
      expect(() =>
        resolveEndpoint({
          appId,
          featureId: "crm.customers",
          resource: "customers",
          operation: "list",
          query: { cursor: longCursor },
        })
      ).toThrow(/cursor/i);
    });
  });

  describe("ERP Mapping (B07 Contract)", () => {
    const materialId = "66666666-6666-4666-8666-666666666666";
    const requestId = "77777777-7777-4777-8777-777777777777";
    const receiptId = "88888888-8888-4888-8888-888888888888";

    describe("Materials Mapping", () => {
      it("maps materials list", () => {
        const res = resolveEndpoint({
          appId,
          resource: "materials",
          operation: "list",
        });
        expect(res.path).toBe(`/v1/apps/${appId}/materials`);
        expect(res.method).toBe("GET");
      });

      it("maps material get", () => {
        const res = resolveEndpoint({
          appId,
          resource: "materials",
          operation: "get",
          id: materialId,
        });
        expect(res.path).toBe(`/v1/apps/${appId}/materials/${materialId}`);
        expect(res.method).toBe("GET");
      });

      it("maps material create with Idempotency-Key", () => {
        const res = resolveEndpoint({
          appId,
          resource: "materials",
          operation: "create",
          actionName: "create",
          payload: {
            sku: "VT-01",
            name: "Thép phi 10",
            unit: "kg",
            note: "Hàng tiêu chuẩn",
          },
          idempotencyKey: "idem-mat-1",
        });
        expect(res.path).toBe(`/v1/apps/${appId}/materials`);
        expect(res.method).toBe("POST");
        expect(res.headers).toEqual({ "Idempotency-Key": "idem-mat-1" });
        expect(res.body).toEqual({
          sku: "VT-01",
          name: "Thép phi 10",
          unit: "kg",
          note: "Hàng tiêu chuẩn",
        });
      });

      it("maps material update_note action", () => {
        const res = resolveEndpoint({
          appId,
          resource: "materials",
          operation: "action",
          actionName: "update_note",
          id: materialId,
          payload: {
            note: "Ghi chú mới",
            expectedVersion: 2,
          },
          idempotencyKey: "idem-note-1",
        });
        expect(res.path).toBe(`/v1/apps/${appId}/materials/${materialId}/actions/update_note`);
        expect(res.method).toBe("POST");
        expect(res.body).toEqual({
          note: "Ghi chú mới",
          expectedVersion: 2,
        });
      });
    });

    describe("Purchase Requests Mapping", () => {
      it("maps requests list with status query", () => {
        const res = resolveEndpoint({
          appId,
          resource: "requests",
          operation: "list",
          query: { limit: 20, status: "submitted" },
        });
        expect(res.path).toBe(`/v1/apps/${appId}/purchase-requests?limit=20&status=submitted`);
        expect(res.method).toBe("GET");
      });

      it("maps request detail (get)", () => {
        const res = resolveEndpoint({
          appId,
          resource: "requests",
          operation: "get",
          id: requestId,
        });
        expect(res.path).toBe(`/v1/apps/${appId}/purchase-requests/${requestId}`);
        expect(res.method).toBe("GET");
      });

      it("maps request history action", () => {
        const res = resolveEndpoint({
          appId,
          resource: "requests",
          operation: "action",
          actionName: "history",
          id: requestId,
        });
        expect(res.path).toBe(`/v1/apps/${appId}/purchase-requests/${requestId}/history`);
        expect(res.method).toBe("GET");
      });

      it("maps request create with lines", () => {
        const bRecId = "99999999-9999-4999-8999-999999999999";
        const res = resolveEndpoint({
          appId,
          resource: "requests",
          operation: "create",
          actionName: "create",
          payload: {
            businessRecordId: bRecId,
            lines: [{ materialId, quantity: 5 }],
          },
          idempotencyKey: "idem-req-create",
        });
        expect(res.path).toBe(`/v1/apps/${appId}/purchase-requests`);
        expect(res.method).toBe("POST");
        expect(res.headers).toEqual({ "Idempotency-Key": "idem-req-create" });
        expect(res.body).toEqual({
          businessRecordId: bRecId,
          lines: [{ materialId, quantity: 5 }],
        });
      });

      it("maps request create without a technical business record id", () => {
        const res = resolveEndpoint({
          appId,
          resource: "requests",
          operation: "create",
          actionName: "create",
          payload: {
            lines: [{ materialId, quantity: 5 }],
          },
          idempotencyKey: "idem-req-create-generated-record",
        });
        expect(res.path).toBe(`/v1/apps/${appId}/purchase-requests`);
        expect(res.method).toBe("POST");
        expect(res.body).toEqual({
          lines: [{ materialId, quantity: 5 }],
        });
      });

      it("maps request submit action", () => {
        const res = resolveEndpoint({
          appId,
          resource: "requests",
          operation: "action",
          actionName: "submit",
          id: requestId,
          expectedVersion: 1,
        });
        expect(res.path).toBe(`/v1/apps/${appId}/purchase-requests/${requestId}/actions/submit`);
        expect(res.method).toBe("POST");
        expect(res.body).toEqual({ expectedVersion: 1 });
      });

      it("maps request approve action", () => {
        const res = resolveEndpoint({
          appId,
          resource: "requests",
          operation: "action",
          actionName: "approve",
          id: requestId,
          expectedVersion: 2,
        });
        expect(res.path).toBe(`/v1/apps/${appId}/purchase-requests/${requestId}/actions/approve`);
        expect(res.method).toBe("POST");
        expect(res.body).toEqual({ expectedVersion: 2 });
      });

      it("maps request reject action with mandatory reason", () => {
        const res = resolveEndpoint({
          appId,
          resource: "requests",
          operation: "action",
          actionName: "reject",
          id: requestId,
          expectedVersion: 2,
          reason: "Vượt ngân sách quý 4",
        });
        expect(res.path).toBe(`/v1/apps/${appId}/purchase-requests/${requestId}/actions/reject`);
        expect(res.method).toBe("POST");
        expect(res.body).toEqual({
          expectedVersion: 2,
          reason: "Vượt ngân sách quý 4",
        });
      });
    });

    describe("Workflow Tasks Mapping", () => {
      it("maps workflow tasks list", () => {
        const res = resolveEndpoint({
          appId,
          resource: "workflow_tasks",
          operation: "list",
        });
        expect(res.path).toBe(`/v1/apps/${appId}/workflow-tasks`);
        expect(res.method).toBe("GET");
      });
    });

    describe("Receipts & Stock Mapping", () => {
      it("maps receipt create (receive) with requestId and expectedVersion", () => {
        const res = resolveEndpoint({
          appId,
          resource: "receipts",
          operation: "create",
          actionName: "create",
          payload: {
            requestId,
            expectedVersion: 3,
          },
          idempotencyKey: "idem-rc-1",
        });
        expect(res.path).toBe(`/v1/apps/${appId}/receipts`);
        expect(res.method).toBe("POST");
        expect(res.headers).toEqual({ "Idempotency-Key": "idem-rc-1" });
        expect(res.body).toEqual({
          requestId,
          expectedVersion: 3,
        });
      });

      it("maps receipts list", () => {
        const res = resolveEndpoint({
          appId,
          resource: "receipts",
          operation: "list",
        });
        expect(res.path).toBe(`/v1/apps/${appId}/receipts`);
        expect(res.method).toBe("GET");
      });

      it("maps receipt detail get", () => {
        const res = resolveEndpoint({
          appId,
          resource: "receipts",
          operation: "get",
          id: receiptId,
        });
        expect(res.path).toBe(`/v1/apps/${appId}/receipts/${receiptId}`);
        expect(res.method).toBe("GET");
      });

      it("maps stock list with materialId filter", () => {
        const res = resolveEndpoint({
          appId,
          resource: "stock",
          operation: "list",
          query: { limit: 15, materialId },
        });
        expect(res.path).toBe(`/v1/apps/${appId}/stock?limit=15&materialId=${materialId}`);
        expect(res.method).toBe("GET");
      });
    });

    describe("Feature ID Inference for ERP", () => {
      it("infers erp.materials", () => {
        expect(inferFeatureId("materials")).toBe("erp.materials");
      });

      it("infers erp.purchase_requests for requests and tasks", () => {
        expect(inferFeatureId("requests")).toBe("erp.purchase_requests");
        expect(inferFeatureId("workflow_tasks")).toBe("erp.purchase_requests");
        expect(inferFeatureId("workflow-tasks")).toBe("erp.purchase_requests");
      });

      it("infers erp.inventory for receipts and stock", () => {
        expect(inferFeatureId("receipts")).toBe("erp.inventory");
        expect(inferFeatureId("stock")).toBe("erp.inventory");
      });

      it("maps HR employee list, create and update endpoints", () => {
        const appId = "11111111-1111-4111-8111-111111111111";
        const employeeId = "22222222-2222-4222-8222-222222222222";
        expect(
          resolveEndpoint({
            appId,
            featureId: "hr.employees",
            resource: "employees",
            operation: "list",
            query: { status: "active", limit: 10 },
          }),
        ).toMatchObject({
          path: `/v1/apps/${appId}/employees?limit=10&status=active`,
          method: "GET",
        });
        expect(
          resolveEndpoint({
            appId,
            featureId: "hr.employees",
            resource: "employees",
            operation: "create",
            actionName: "create",
            idempotencyKey: "employee-1",
            payload: {
              employeeCode: "EMP-001",
              fullName: "Nguyễn Văn A",
              effectiveFrom: "2026-12-01T00:00:00Z",
            },
          }),
        ).toMatchObject({
          path: `/v1/apps/${appId}/employees`,
          method: "POST",
          headers: { "Idempotency-Key": "employee-1" },
        });
        expect(
          resolveEndpoint({
            appId,
            featureId: "hr.employees",
            resource: "employees",
            operation: "action",
            actionName: "update",
            id: employeeId,
            expectedVersion: 1,
            idempotencyKey: "employee-update-1",
            payload: {
              employeeCode: "EMP-001",
              fullName: "Nguyễn Văn A",
              effectiveFrom: "2026-12-01T00:00:00Z",
            },
          }),
        ).toMatchObject({
          path: `/v1/apps/${appId}/employees/${employeeId}/actions/update`,
          method: "POST",
        });
        expect(
          resolveEndpoint({
            appId,
            featureId: "hr.employees",
            resource: "employees",
            operation: "action",
            actionName: "link-account",
            id: employeeId,
            expectedVersion: 3,
            idempotencyKey: "employee-link-1",
            payload: { membershipId: "55555555-5555-4555-8555-555555555555", extra: "bỏ" },
          }),
        ).toEqual({
          path: `/v1/apps/${appId}/employees/${employeeId}/actions/link-account`,
          method: "POST",
          headers: { "Idempotency-Key": "employee-link-1" },
          body: { membershipId: "55555555-5555-4555-8555-555555555555", expectedVersion: 3 },
        });
        expect(
          resolveEndpoint({
            appId,
            featureId: "hr.employees",
            resource: "employees",
            operation: "action",
            actionName: "provision-account",
            id: employeeId,
            expectedVersion: 3,
            idempotencyKey: "employee-provision-1",
            payload: {
              username: "employee.a",
              roleCode: "employee",
              email: "a@example.com",
            },
          }),
        ).toMatchObject({
          path: `/v1/apps/${appId}/employees/${employeeId}/actions/provision-account`,
          method: "POST",
          headers: { "Idempotency-Key": "employee-provision-1" },
          body: {
            username: "employee.a",
            roleCode: "employee",
            email: "a@example.com",
            expectedVersion: 3,
          },
        });
        expect(resolveEndpoint({
          appId,
          featureId: "hr.employees",
          resource: "employees",
          operation: "action",
          actionName: "soft_delete",
          id: employeeId,
          expectedVersion: 2,
          idempotencyKey: "employee-delete-1",
          payload: { reason: "Đã nghỉ việc" },
        })).toMatchObject({
          path: `/v1/apps/${appId}/employees/${employeeId}/actions/delete`,
          method: "POST",
          headers: { "Idempotency-Key": "employee-delete-1" },
          body: { reason: "Đã nghỉ việc", expectedVersion: 2 },
        });
        expect(inferFeatureId("employees")).toBe("hr.employees");
      });
    });
  });
});
