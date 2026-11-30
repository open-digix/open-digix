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
});
