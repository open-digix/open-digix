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
  const appId = "app-12345678-1234-4234-8234-123456789abc";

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
        id: "cust-uuid-1",
      });
      expect(res.path).toBe(`/v1/apps/${appId}/customers/cust-uuid-1`);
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
      ).toThrow("Customer id is required");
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
        parentId: "cust-uuid-1",
        query: { limit: 20 },
      });
      expect(res.path).toBe(
        `/v1/apps/${appId}/customers/cust-uuid-1/contacts?limit=20`
      );
      expect(res.method).toBe("GET");
    });

    it("maps contact detail under customer", () => {
      const res = resolveEndpoint({
        appId,
        featureId: "crm.customers",
        resource: "contacts",
        operation: "get",
        parentId: "cust-uuid-1",
        id: "contact-uuid-2",
      });
      expect(res.path).toBe(
        `/v1/apps/${appId}/customers/cust-uuid-1/contacts/contact-uuid-2`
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
        parentId: "cust-uuid-1",
        payload: {
          name: "  Nguyễn Văn A  ",
        },
        idempotencyKey: "idem-contact-1",
      });
      expect(res.path).toBe(
        `/v1/apps/${appId}/customers/cust-uuid-1/contacts`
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
        parentId: "cust-uuid-1",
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
        id: "opp-uuid-99",
      });
      expect(res.path).toBe(`/v1/apps/${appId}/opportunities/opp-uuid-99`);
      expect(res.method).toBe("GET");
    });

    it("maps opportunity create with Idempotency-Key and exact body", () => {
      const res = resolveEndpoint({
        appId,
        featureId: "crm.opportunities",
        resource: "opportunities",
        operation: "create",
        payload: {
          customerId: "cust-uuid-1",
          name: "Dự án mới",
          assigneeId: "user-uuid-2",
          extra: "discarded",
        },
        idempotencyKey: "idem-opp-create",
      });
      expect(res.path).toBe(`/v1/apps/${appId}/opportunities`);
      expect(res.method).toBe("POST");
      expect(res.headers).toEqual({ "Idempotency-Key": "idem-opp-create" });
      expect(res.body).toEqual({
        customerId: "cust-uuid-1",
        name: "Dự án mới",
        assigneeId: "user-uuid-2",
      });
    });

    it("maps opportunity advance action with expectedStage and expectedVersion", () => {
      const res = resolveEndpoint({
        appId,
        featureId: "crm.opportunities",
        resource: "opportunities",
        operation: "action",
        actionName: "advance",
        id: "opp-uuid-99",
        expectedStage: "new",
        expectedVersion: 1,
        idempotencyKey: "idem-advance-1",
      });
      expect(res.path).toBe(
        `/v1/apps/${appId}/opportunities/opp-uuid-99/actions/advance`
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
      ).toThrow("Không tìm thấy ánh xạ API");
    });
  });
});
