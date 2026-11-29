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

export type RuntimeOperation = "list" | "get" | "create" | "action";

export interface EndpointResolveParams {
  appId: string;
  featureId?: string;
  resource: string;
  operation: RuntimeOperation;
  actionName?: string;
  id?: string;
  parentId?: string;
  query?: {
    limit?: number;
    cursor?: string | null;
  };
  payload?: Record<string, unknown>;
  idempotencyKey?: string;
  expectedStage?: string;
  expectedVersion?: number;
}

export interface ResolvedEndpoint {
  path: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  headers?: Record<string, string>;
  body?: unknown;
}

export interface EndpointDefinition {
  featureId: string;
  resource: string;
  operation: RuntimeOperation;
  actionName?: string;
  build: (params: EndpointResolveParams) => ResolvedEndpoint;
}

/**
 * Bảng ánh xạ featureId + resource + operation / action sang API endpoint.
 * Thiết kế dùng chung cho cả CRM và ERP (PR 2 chỉ cần thêm các mục ERP vào bảng này).
 */
export const ENDPOINT_DEFINITIONS: EndpointDefinition[] = [
  // 1. CRM Customers - List
  {
    featureId: "crm.customers",
    resource: "customers",
    operation: "list",
    build: ({ appId, query }) => {
      const q = new URLSearchParams();
      if (query?.limit !== undefined) q.set("limit", String(query.limit));
      if (query?.cursor) q.set("cursor", query.cursor);
      const qs = q.toString();
      return {
        path: `/v1/apps/${appId}/customers${qs ? `?${qs}` : ""}`,
        method: "GET",
      };
    },
  },
  // 2. CRM Customers - Detail (Get)
  {
    featureId: "crm.customers",
    resource: "customers",
    operation: "get",
    build: ({ appId, id }) => {
      if (!id) throw new Error("Customer id is required for get operation.");
      return {
        path: `/v1/apps/${appId}/customers/${id}`,
        method: "GET",
      };
    },
  },
  // 3. CRM Customers - Create
  {
    featureId: "crm.customers",
    resource: "customers",
    operation: "create",
    actionName: "create",
    build: ({ appId, payload, idempotencyKey }) => {
      const raw = payload || {};
      const customerCode = String(raw.customerCode || raw.code || "").trim();
      const name = String(raw.name || "").trim();
      const body = { customerCode, name };

      const headers: Record<string, string> = {};
      if (idempotencyKey) {
        headers["Idempotency-Key"] = idempotencyKey;
      }

      return {
        path: `/v1/apps/${appId}/customers`,
        method: "POST",
        headers,
        body,
      };
    },
  },

  // 4. CRM Contacts - List (under customer)
  {
    featureId: "crm.customers",
    resource: "contacts",
    operation: "list",
    build: ({ appId, parentId, query }) => {
      if (!parentId) throw new Error("CustomerId (parentId) is required for contacts list.");
      const q = new URLSearchParams();
      if (query?.limit !== undefined) q.set("limit", String(query.limit));
      if (query?.cursor) q.set("cursor", query.cursor);
      const qs = q.toString();
      return {
        path: `/v1/apps/${appId}/customers/${parentId}/contacts${qs ? `?${qs}` : ""}`,
        method: "GET",
      };
    },
  },
  // 5. CRM Contacts - Detail (Get)
  {
    featureId: "crm.customers",
    resource: "contacts",
    operation: "get",
    build: ({ appId, parentId, id }) => {
      if (!parentId || !id) throw new Error("CustomerId (parentId) and contactId (id) are required for contact get.");
      return {
        path: `/v1/apps/${appId}/customers/${parentId}/contacts/${id}`,
        method: "GET",
      };
    },
  },
  // 6. CRM Contacts - Create
  {
    featureId: "crm.customers",
    resource: "contacts",
    operation: "create",
    actionName: "create",
    build: ({ appId, parentId, payload, idempotencyKey }) => {
      if (!parentId) throw new Error("CustomerId (parentId) is required for create contact.");
      const raw = payload || {};
      const name = String(raw.name || "").trim();
      const emailRaw = raw.email !== undefined && raw.email !== null ? String(raw.email).trim() : null;
      const email = emailRaw ? emailRaw : null;
      const body = { name, email };

      const headers: Record<string, string> = {};
      if (idempotencyKey) {
        headers["Idempotency-Key"] = idempotencyKey;
      }

      return {
        path: `/v1/apps/${appId}/customers/${parentId}/contacts`,
        method: "POST",
        headers,
        body,
      };
    },
  },

  // 7. CRM Opportunities - List
  {
    featureId: "crm.opportunities",
    resource: "opportunities",
    operation: "list",
    build: ({ appId, query }) => {
      const q = new URLSearchParams();
      if (query?.limit !== undefined) q.set("limit", String(query.limit));
      if (query?.cursor) q.set("cursor", query.cursor);
      const qs = q.toString();
      return {
        path: `/v1/apps/${appId}/opportunities${qs ? `?${qs}` : ""}`,
        method: "GET",
      };
    },
  },
  // 8. CRM Opportunities - Detail (Get)
  {
    featureId: "crm.opportunities",
    resource: "opportunities",
    operation: "get",
    build: ({ appId, id }) => {
      if (!id) throw new Error("Opportunity id is required for get operation.");
      return {
        path: `/v1/apps/${appId}/opportunities/${id}`,
        method: "GET",
      };
    },
  },
  // 9. CRM Opportunities - Create
  {
    featureId: "crm.opportunities",
    resource: "opportunities",
    operation: "create",
    actionName: "create",
    build: ({ appId, payload, idempotencyKey }) => {
      const raw = payload || {};
      const customerId = String(raw.customerId || raw.customer_id || "").trim();
      const name = String(raw.name || raw.title || "").trim();
      const assigneeRaw = raw.assigneeId || raw.assignee_membership_id || null;
      const assigneeId = assigneeRaw ? String(assigneeRaw).trim() : null;
      const body = { customerId, name, assigneeId };

      const headers: Record<string, string> = {};
      if (idempotencyKey) {
        headers["Idempotency-Key"] = idempotencyKey;
      }

      return {
        path: `/v1/apps/${appId}/opportunities`,
        method: "POST",
        headers,
        body,
      };
    },
  },
  // 10. CRM Opportunities - Action Advance
  {
    featureId: "crm.opportunities",
    resource: "opportunities",
    operation: "action",
    actionName: "advance",
    build: ({ appId, id, payload, idempotencyKey, expectedStage, expectedVersion }) => {
      if (!id) throw new Error("Opportunity id is required for advance action.");
      const raw = payload || {};
      const stage = (expectedStage || raw.expectedStage || raw.stage) as string;
      const version = Number(expectedVersion ?? raw.expectedVersion ?? raw.lock_version ?? raw.lockVersion);

      const body = {
        expectedStage: stage,
        expectedVersion: version,
      };

      const headers: Record<string, string> = {};
      if (idempotencyKey) {
        headers["Idempotency-Key"] = idempotencyKey;
      }

      return {
        path: `/v1/apps/${appId}/opportunities/${id}/actions/advance`,
        method: "POST",
        headers,
        body,
      };
    },
  },
];

/**
 * Tự động suy luận featureId từ tên resource nếu component không truyền featureId.
 */
export function inferFeatureId(resource: string): string {
  if (resource === "customers" || resource === "contacts") {
    return "crm.customers";
  }
  if (resource === "opportunities" || resource === "deals") {
    return "crm.opportunities";
  }
  if (resource === "materials") {
    return "erp.materials";
  }
  if (resource === "requests") {
    return "erp.purchase_requests";
  }
  if (resource === "receipts" || resource === "stock") {
    return "erp.inventory";
  }
  return resource;
}

/**
 * Tìm endpoint phù hợp theo featureId, resource, operation và actionName.
 */
export function resolveEndpoint(params: EndpointResolveParams): ResolvedEndpoint {
  const normalizedFeature = params.featureId || inferFeatureId(params.resource);
  const normalizedAction = params.actionName || (params.operation === "create" ? "create" : undefined);

  const matched = ENDPOINT_DEFINITIONS.find((def) => {
    if (def.resource !== params.resource) return false;
    if (def.operation !== params.operation) return false;
    if (def.featureId !== normalizedFeature) return false;
    if (normalizedAction && def.actionName && def.actionName !== normalizedAction) {
      // Cho phép khớp "create_contact" với "create"
      if (normalizedAction === "create_contact" && def.actionName === "create") {
        return true;
      }
      return false;
    }
    return true;
  });

  if (!matched) {
    throw new Error(
      `Không tìm thấy ánh xạ API cho feature "${normalizedFeature}", resource "${params.resource}", operation "${params.operation}", action "${params.actionName || "none"}".`
    );
  }

  return matched.build(params);
}
