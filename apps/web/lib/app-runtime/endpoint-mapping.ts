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

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

export function validateAndEncodePathId(value: unknown, fieldName: string): string {
  if (typeof value !== "string" || !UUID_PATTERN.test(value.trim())) {
    throw new Error(`Mã ${fieldName} không hợp lệ, yêu cầu định dạng UUID.`);
  }
  return encodeURIComponent(value.trim());
}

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
    status?: string;
    materialId?: string;
  };
  payload?: Record<string, unknown>;
  idempotencyKey?: string;
  expectedStage?: string;
  expectedVersion?: number;
  reason?: string;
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
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const q = new URLSearchParams();
      if (query?.limit !== undefined) q.set("limit", String(query.limit));
      if (query?.cursor) {
        if (typeof query.cursor === "string" && query.cursor.length <= 512) {
          q.set("cursor", query.cursor);
        } else {
          throw new Error("Con trỏ phân trang (cursor) không hợp lệ.");
        }
      }
      const qs = q.toString();
      return {
        path: `/v1/apps/${cleanAppId}/customers${qs ? `?${qs}` : ""}`,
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
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const cleanId = validateAndEncodePathId(id, "khách hàng (id)");
      return {
        path: `/v1/apps/${cleanAppId}/customers/${cleanId}`,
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
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const raw = payload || {};
      const customerCode = String(raw.customerCode || raw.code || "").trim();
      const name = String(raw.name || "").trim();
      const body = { customerCode, name };

      const headers: Record<string, string> = {};
      if (idempotencyKey) {
        headers["Idempotency-Key"] = idempotencyKey;
      }

      return {
        path: `/v1/apps/${cleanAppId}/customers`,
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
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const cleanParentId = validateAndEncodePathId(parentId, "khách hàng cha (parentId)");
      const q = new URLSearchParams();
      if (query?.limit !== undefined) q.set("limit", String(query.limit));
      if (query?.cursor) {
        if (typeof query.cursor === "string" && query.cursor.length <= 512) {
          q.set("cursor", query.cursor);
        } else {
          throw new Error("Con trỏ phân trang (cursor) không hợp lệ.");
        }
      }
      const qs = q.toString();
      return {
        path: `/v1/apps/${cleanAppId}/customers/${cleanParentId}/contacts${qs ? `?${qs}` : ""}`,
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
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const cleanParentId = validateAndEncodePathId(parentId, "khách hàng cha (parentId)");
      const cleanId = validateAndEncodePathId(id, "người liên hệ (id)");
      return {
        path: `/v1/apps/${cleanAppId}/customers/${cleanParentId}/contacts/${cleanId}`,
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
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const cleanParentId = validateAndEncodePathId(parentId, "khách hàng cha (parentId)");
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
        path: `/v1/apps/${cleanAppId}/customers/${cleanParentId}/contacts`,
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
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const q = new URLSearchParams();
      if (query?.limit !== undefined) q.set("limit", String(query.limit));
      if (query?.cursor) {
        if (typeof query.cursor === "string" && query.cursor.length <= 512) {
          q.set("cursor", query.cursor);
        } else {
          throw new Error("Con trỏ phân trang (cursor) không hợp lệ.");
        }
      }
      const qs = q.toString();
      return {
        path: `/v1/apps/${cleanAppId}/opportunities${qs ? `?${qs}` : ""}`,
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
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const cleanId = validateAndEncodePathId(id, "cơ hội (id)");
      return {
        path: `/v1/apps/${cleanAppId}/opportunities/${cleanId}`,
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
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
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
        path: `/v1/apps/${cleanAppId}/opportunities`,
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
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const cleanId = validateAndEncodePathId(id, "cơ hội (id)");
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
        path: `/v1/apps/${cleanAppId}/opportunities/${cleanId}/actions/advance`,
        method: "POST",
        headers,
        body,
      };
    },
  },

  // 11. ERP Materials - List
  {
    featureId: "erp.materials",
    resource: "materials",
    operation: "list",
    build: ({ appId, query }) => {
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const q = new URLSearchParams();
      if (query?.limit !== undefined) q.set("limit", String(query.limit));
      if (query?.cursor) {
        if (typeof query.cursor === "string" && query.cursor.length <= 512) {
          q.set("cursor", query.cursor);
        } else {
          throw new Error("Con trỏ phân trang (cursor) không hợp lệ.");
        }
      }
      const qs = q.toString();
      return {
        path: `/v1/apps/${cleanAppId}/materials${qs ? `?${qs}` : ""}`,
        method: "GET",
      };
    },
  },
  // 12. ERP Materials - Detail (Get)
  {
    featureId: "erp.materials",
    resource: "materials",
    operation: "get",
    build: ({ appId, id }) => {
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const cleanId = validateAndEncodePathId(id, "vật tư (materialId)");
      return {
        path: `/v1/apps/${cleanAppId}/materials/${cleanId}`,
        method: "GET",
      };
    },
  },
  // 13. ERP Materials - Create
  {
    featureId: "erp.materials",
    resource: "materials",
    operation: "create",
    actionName: "create",
    build: ({ appId, payload, idempotencyKey }) => {
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const raw = payload || {};
      const sku = String(raw.sku || raw.code || "").trim();
      const name = String(raw.name || "").trim();
      const unit = String(raw.unit || "").trim();
      const noteRaw = raw.note !== undefined && raw.note !== null ? String(raw.note).trim() : undefined;

      const body: Record<string, unknown> = { sku, name, unit };
      if (noteRaw) {
        body.note = noteRaw;
      }

      const headers: Record<string, string> = {};
      if (idempotencyKey) {
        headers["Idempotency-Key"] = idempotencyKey;
      }

      return {
        path: `/v1/apps/${cleanAppId}/materials`,
        method: "POST",
        headers,
        body,
      };
    },
  },
  // 14. ERP Materials - Action Update Note
  {
    featureId: "erp.materials",
    resource: "materials",
    operation: "action",
    actionName: "update_note",
    build: ({ appId, id, payload, idempotencyKey, expectedVersion }) => {
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const cleanId = validateAndEncodePathId(id, "vật tư (materialId)");
      const raw = payload || {};
      const note = String(raw.note !== undefined ? raw.note : "").trim();
      const version = Number(expectedVersion ?? raw.expectedVersion ?? raw.lock_version ?? raw.lockVersion);

      const body = {
        note,
        expectedVersion: version,
      };

      const headers: Record<string, string> = {};
      if (idempotencyKey) {
        headers["Idempotency-Key"] = idempotencyKey;
      }

      return {
        path: `/v1/apps/${cleanAppId}/materials/${cleanId}/actions/update_note`,
        method: "POST",
        headers,
        body,
      };
    },
  },

  // 15. ERP Purchase Requests - List
  {
    featureId: "erp.purchase_requests",
    resource: "requests",
    operation: "list",
    build: ({ appId, query }) => {
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const q = new URLSearchParams();
      if (query?.limit !== undefined) q.set("limit", String(query.limit));
      if (query?.status) q.set("status", String(query.status));
      if (query?.cursor) {
        if (typeof query.cursor === "string" && query.cursor.length <= 512) {
          q.set("cursor", query.cursor);
        } else {
          throw new Error("Con trỏ phân trang (cursor) không hợp lệ.");
        }
      }
      const qs = q.toString();
      return {
        path: `/v1/apps/${cleanAppId}/purchase-requests${qs ? `?${qs}` : ""}`,
        method: "GET",
      };
    },
  },
  // 16. ERP Purchase Requests - Detail (Get)
  {
    featureId: "erp.purchase_requests",
    resource: "requests",
    operation: "get",
    build: ({ appId, id }) => {
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const cleanId = validateAndEncodePathId(id, "yêu cầu mua (purchaseRequestId)");
      return {
        path: `/v1/apps/${cleanAppId}/purchase-requests/${cleanId}`,
        method: "GET",
      };
    },
  },
  // 17. ERP Purchase Requests - History
  {
    featureId: "erp.purchase_requests",
    resource: "requests",
    operation: "action",
    actionName: "history",
    build: ({ appId, id }) => {
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const cleanId = validateAndEncodePathId(id, "yêu cầu mua (purchaseRequestId)");
      return {
        path: `/v1/apps/${cleanAppId}/purchase-requests/${cleanId}/history`,
        method: "GET",
      };
    },
  },
  // 18. ERP Purchase Requests - Create
  {
    featureId: "erp.purchase_requests",
    resource: "requests",
    operation: "create",
    actionName: "create",
    build: ({ appId, payload, idempotencyKey }) => {
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const raw = payload || {};
      const businessRecordId =
        raw.businessRecordId === undefined ||
        raw.businessRecordId === null ||
        String(raw.businessRecordId).trim() === ""
          ? undefined
          : validateAndEncodePathId(
              raw.businessRecordId,
              "mã giao dịch (businessRecordId)"
            );

      const rawLines = Array.isArray(raw.lines) ? raw.lines : [];
      const lines = rawLines.map((line: Record<string, unknown>) => ({
        materialId: validateAndEncodePathId(line.materialId, "vật tư (materialId)"),
        quantity: Math.max(1, Math.floor(Number(line.quantity) || 1)),
      }));

      const body: Record<string, unknown> = { lines };
      if (businessRecordId) {
        body.businessRecordId = businessRecordId;
      }

      const headers: Record<string, string> = {};
      if (idempotencyKey) {
        headers["Idempotency-Key"] = idempotencyKey;
      }

      return {
        path: `/v1/apps/${cleanAppId}/purchase-requests`,
        method: "POST",
        headers,
        body,
      };
    },
  },
  // 19. ERP Purchase Requests - Action Submit
  {
    featureId: "erp.purchase_requests",
    resource: "requests",
    operation: "action",
    actionName: "submit",
    build: ({ appId, id, payload, idempotencyKey, expectedVersion }) => {
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const cleanId = validateAndEncodePathId(id, "yêu cầu mua (purchaseRequestId)");
      const raw = payload || {};
      const version = Number(expectedVersion ?? raw.expectedVersion ?? raw.lock_version ?? raw.lockVersion);

      const body = {
        expectedVersion: version,
      };

      const headers: Record<string, string> = {};
      if (idempotencyKey) {
        headers["Idempotency-Key"] = idempotencyKey;
      }

      return {
        path: `/v1/apps/${cleanAppId}/purchase-requests/${cleanId}/actions/submit`,
        method: "POST",
        headers,
        body,
      };
    },
  },
  // 20. ERP Purchase Requests - Action Approve
  {
    featureId: "erp.purchase_requests",
    resource: "requests",
    operation: "action",
    actionName: "approve",
    build: ({ appId, id, payload, idempotencyKey, expectedVersion }) => {
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const cleanId = validateAndEncodePathId(id, "yêu cầu mua (purchaseRequestId)");
      const raw = payload || {};
      const version = Number(expectedVersion ?? raw.expectedVersion ?? raw.lock_version ?? raw.lockVersion);

      const body = {
        expectedVersion: version,
      };

      const headers: Record<string, string> = {};
      if (idempotencyKey) {
        headers["Idempotency-Key"] = idempotencyKey;
      }

      return {
        path: `/v1/apps/${cleanAppId}/purchase-requests/${cleanId}/actions/approve`,
        method: "POST",
        headers,
        body,
      };
    },
  },
  // 21. ERP Purchase Requests - Action Reject
  {
    featureId: "erp.purchase_requests",
    resource: "requests",
    operation: "action",
    actionName: "reject",
    build: ({ appId, id, payload, idempotencyKey, expectedVersion, reason }) => {
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const cleanId = validateAndEncodePathId(id, "yêu cầu mua (purchaseRequestId)");
      const raw = payload || {};
      const version = Number(expectedVersion ?? raw.expectedVersion ?? raw.lock_version ?? raw.lockVersion);
      const rejectReason = String(reason || raw.reason || "").trim();

      const body = {
        expectedVersion: version,
        reason: rejectReason,
      };

      const headers: Record<string, string> = {};
      if (idempotencyKey) {
        headers["Idempotency-Key"] = idempotencyKey;
      }

      return {
        path: `/v1/apps/${cleanAppId}/purchase-requests/${cleanId}/actions/reject`,
        method: "POST",
        headers,
        body,
      };
    },
  },

  // 22. ERP Workflow Tasks - List
  {
    featureId: "erp.purchase_requests",
    resource: "workflow_tasks",
    operation: "list",
    build: ({ appId }) => {
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      return {
        path: `/v1/apps/${cleanAppId}/workflow-tasks`,
        method: "GET",
      };
    },
  },
  {
    featureId: "erp.purchase_requests",
    resource: "workflow-tasks",
    operation: "list",
    build: ({ appId }) => {
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      return {
        path: `/v1/apps/${cleanAppId}/workflow-tasks`,
        method: "GET",
      };
    },
  },
  {
    featureId: "erp.purchase_requests",
    resource: "tasks",
    operation: "list",
    build: ({ appId }) => {
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      return {
        path: `/v1/apps/${cleanAppId}/workflow-tasks`,
        method: "GET",
      };
    },
  },

  // 23. ERP Inventory Receipts - Create & Receive
  {
    featureId: "erp.inventory",
    resource: "receipts",
    operation: "create",
    actionName: "create",
    build: ({ appId, payload, idempotencyKey, expectedVersion }) => {
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const raw = payload || {};
      const requestId = validateAndEncodePathId(
        raw.requestId || raw.purchaseRequestId || raw.id,
        "yêu cầu mua (requestId)"
      );
      const version = Number(expectedVersion ?? raw.expectedVersion ?? raw.lock_version ?? raw.lockVersion);

      const body = {
        requestId,
        expectedVersion: version,
      };

      const headers: Record<string, string> = {};
      if (idempotencyKey) {
        headers["Idempotency-Key"] = idempotencyKey;
      }

      return {
        path: `/v1/apps/${cleanAppId}/receipts`,
        method: "POST",
        headers,
        body,
      };
    },
  },
  {
    featureId: "erp.inventory",
    resource: "receipts",
    operation: "action",
    actionName: "receive",
    build: ({ appId, payload, idempotencyKey, expectedVersion }) => {
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const raw = payload || {};
      const requestId = validateAndEncodePathId(
        raw.requestId || raw.purchaseRequestId || raw.id,
        "yêu cầu mua (requestId)"
      );
      const version = Number(expectedVersion ?? raw.expectedVersion ?? raw.lock_version ?? raw.lockVersion);

      const body = {
        requestId,
        expectedVersion: version,
      };

      const headers: Record<string, string> = {};
      if (idempotencyKey) {
        headers["Idempotency-Key"] = idempotencyKey;
      }

      return {
        path: `/v1/apps/${cleanAppId}/receipts`,
        method: "POST",
        headers,
        body,
      };
    },
  },
  // 24. ERP Inventory Receipts - List
  {
    featureId: "erp.inventory",
    resource: "receipts",
    operation: "list",
    build: ({ appId, query }) => {
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const q = new URLSearchParams();
      if (query?.limit !== undefined) q.set("limit", String(query.limit));
      if (query?.cursor) {
        if (typeof query.cursor === "string" && query.cursor.length <= 512) {
          q.set("cursor", query.cursor);
        } else {
          throw new Error("Con trỏ phân trang (cursor) không hợp lệ.");
        }
      }
      const qs = q.toString();
      return {
        path: `/v1/apps/${cleanAppId}/receipts${qs ? `?${qs}` : ""}`,
        method: "GET",
      };
    },
  },
  // 25. ERP Inventory Receipts - Detail (Get)
  {
    featureId: "erp.inventory",
    resource: "receipts",
    operation: "get",
    build: ({ appId, id }) => {
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const cleanId = validateAndEncodePathId(id, "phiếu nhập (receiptId)");
      return {
        path: `/v1/apps/${cleanAppId}/receipts/${cleanId}`,
        method: "GET",
      };
    },
  },

  // 26. ERP Inventory Stock - List
  {
    featureId: "erp.inventory",
    resource: "stock",
    operation: "list",
    build: ({ appId, query }) => {
      const cleanAppId = validateAndEncodePathId(appId, "ứng dụng (appId)");
      const q = new URLSearchParams();
      if (query?.limit !== undefined) q.set("limit", String(query.limit));
      if (query?.materialId) {
        q.set(
          "materialId",
          validateAndEncodePathId(query.materialId, "vật tư (materialId)")
        );
      }
      if (query?.cursor) {
        if (typeof query.cursor === "string" && query.cursor.length <= 512) {
          q.set("cursor", query.cursor);
        } else {
          throw new Error("Con trỏ phân trang (cursor) không hợp lệ.");
        }
      }
      const qs = q.toString();
      return {
        path: `/v1/apps/${cleanAppId}/stock${qs ? `?${qs}` : ""}`,
        method: "GET",
      };
    },
  },
  // Tiền lương (hr.payroll): runtime chỉ có bảng xem, thao tác ghi ở /app/<id>/tien-luong.
  ...(
    [
      ["periods", "periods"],
      ["rules", "rule-sets"],
      ["payslips", "payslips/me"],
    ] as const
  ).map(
    ([resource, path]): EndpointDefinition => ({
      featureId: "hr.payroll",
      resource,
      operation: "list",
      build: ({ appId }) => ({
        path: `/v1/apps/${validateAndEncodePathId(appId, "ứng dụng (appId)")}/payroll/${path}`,
        method: "GET",
      }),
    }),
  ),

  // 27. HR Employees - List
  {
    featureId: "hr.employees",
    resource: "employees",
    operation: "list",
    build: ({ appId, query }) => {
      const cleanAppId = validateAndEncodePathId(appId, "appId");
      const q = new URLSearchParams();
      if (query?.limit !== undefined) q.set("limit", String(query.limit));
      if (query?.status) q.set("status", query.status);
      if (query?.cursor) {
        if (typeof query.cursor === "string" && query.cursor.length <= 512) {
          q.set("cursor", query.cursor);
        } else {
          throw new Error("Invalid pagination cursor.");
        }
      }
      const qs = q.toString();
      return {
        path: `/v1/apps/${cleanAppId}/employees${qs ? `?${qs}` : ""}`,
        method: "GET",
      };
    },
  },
  // 28. HR Employees - Detail
  {
    featureId: "hr.employees",
    resource: "employees",
    operation: "get",
    build: ({ appId, id }) => {
      const cleanAppId = validateAndEncodePathId(appId, "appId");
      const cleanId = validateAndEncodePathId(id, "employeeId");
      return {
        path: `/v1/apps/${cleanAppId}/employees/${cleanId}`,
        method: "GET",
      };
    },
  },
  // 29. HR Employees - History
  {
    featureId: "hr.employees",
    resource: "employees",
    operation: "action",
    actionName: "history",
    build: ({ appId, id }) => {
      const cleanAppId = validateAndEncodePathId(appId, "appId");
      const cleanId = validateAndEncodePathId(id, "employeeId");
      return {
        path: `/v1/apps/${cleanAppId}/employees/${cleanId}/history`,
        method: "GET",
      };
    },
  },
  // 30. HR Employees - Create
  {
    featureId: "hr.employees",
    resource: "employees",
    operation: "create",
    actionName: "create",
    build: ({ appId, payload, idempotencyKey }) => {
      const cleanAppId = validateAndEncodePathId(appId, "appId");
      const raw = payload || {};
      const body = {
        employeeCode: String(raw.employeeCode || "").trim(),
        fullName: String(raw.fullName || "").trim(),
        workEmail: raw.workEmail == null ? null : String(raw.workEmail).trim(),
        workPhone: raw.workPhone == null ? null : String(raw.workPhone).trim(),
        departmentRef: raw.departmentRef == null ? null : String(raw.departmentRef).trim(),
        positionRef: raw.positionRef == null ? null : String(raw.positionRef).trim(),
        approverMembershipId: raw.approverMembershipId == null ? null : String(raw.approverMembershipId),
        employmentStatus: raw.employmentStatus || "active",
        effectiveFrom: String(raw.effectiveFrom || new Date().toISOString()),
        effectiveTo: raw.effectiveTo == null ? null : String(raw.effectiveTo),
      };
      const headers: Record<string, string> = {};
      if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
      return {
        path: `/v1/apps/${cleanAppId}/employees`,
        method: "POST",
        headers,
        body,
      };
    },
  },
  // 31. HR Employees - Update
  {
    featureId: "hr.employees",
    resource: "employees",
    operation: "action",
    actionName: "update",
    build: ({ appId, id, payload, idempotencyKey, expectedVersion }) => {
      const cleanAppId = validateAndEncodePathId(appId, "appId");
      const cleanId = validateAndEncodePathId(id, "employeeId");
      const raw = payload || {};
      const body = {
        employeeCode: String(raw.employeeCode || "").trim(),
        fullName: String(raw.fullName || "").trim(),
        workEmail: raw.workEmail == null ? null : String(raw.workEmail).trim(),
        workPhone: raw.workPhone == null ? null : String(raw.workPhone).trim(),
        departmentRef: raw.departmentRef == null ? null : String(raw.departmentRef).trim(),
        positionRef: raw.positionRef == null ? null : String(raw.positionRef).trim(),
        approverMembershipId: raw.approverMembershipId == null ? null : String(raw.approverMembershipId),
        employmentStatus: raw.employmentStatus || "active",
        effectiveFrom: String(raw.effectiveFrom || new Date().toISOString()),
        effectiveTo: raw.effectiveTo == null ? null : String(raw.effectiveTo),
        expectedVersion: Number(expectedVersion ?? raw.expectedVersion ?? raw.lockVersion),
      };
      const headers: Record<string, string> = {};
      if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
      return {
        path: `/v1/apps/${cleanAppId}/employees/${cleanId}/actions/update`,
        method: "POST",
        headers,
        body,
      };
    },
  },
  // 32. HR Employees - Soft delete
  {
    featureId: "hr.employees",
    resource: "employees",
    operation: "action",
    actionName: "soft_delete",
    build: ({ appId, id, payload, idempotencyKey, expectedVersion }) => {
      const cleanAppId = validateAndEncodePathId(appId, "appId");
      const cleanId = validateAndEncodePathId(id, "employeeId");
      const raw = payload || {};
      const body = {
        reason: String(raw.reason || "").trim(),
        expectedVersion: Number(expectedVersion ?? raw.expectedVersion ?? raw.lockVersion),
      };
      const headers: Record<string, string> = {};
      if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
      return {
        path: `/v1/apps/${cleanAppId}/employees/${cleanId}/actions/delete`,
        method: "POST",
        headers,
        body,
      };
    },
  },
  // 32b. HR Employees - Gắn tài khoản (thành viên) có sẵn trong doanh nghiệp vào hồ sơ
  {
    featureId: "hr.employees",
    resource: "employees",
    operation: "action",
    actionName: "link-account",
    build: ({ appId, id, payload, idempotencyKey, expectedVersion }) => {
      const cleanAppId = validateAndEncodePathId(appId, "appId");
      const cleanId = validateAndEncodePathId(id, "employeeId");
      const raw = payload || {};
      const body = {
        membershipId: String(raw.membershipId || "").trim(),
        expectedVersion: Number(expectedVersion ?? raw.expectedVersion ?? raw.lockVersion),
      };
      const headers: Record<string, string> = {};
      if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
      return {
        path: `/v1/apps/${cleanAppId}/employees/${cleanId}/actions/link-account`,
        method: "POST",
        headers,
        body,
      };
    },
  },
  // 33. HR Employees - Provision account and link
  {
    featureId: "hr.employees",
    resource: "employees",
    operation: "action",
    actionName: "provision-account",
    build: ({ appId, id, payload, idempotencyKey, expectedVersion }) => {
      const cleanAppId = validateAndEncodePathId(appId, "appId");
      const cleanId = validateAndEncodePathId(id, "employeeId");
      const raw = payload || {};
      const body = {
        username: String(raw.username || "").trim(),
        roleCode: String(raw.roleCode || "").trim(),
        expectedVersion: Number(expectedVersion ?? raw.expectedVersion ?? raw.lockVersion),
        ...(raw.email == null ? {} : { email: String(raw.email).trim() }),
        ...(raw.firstName == null ? {} : { firstName: String(raw.firstName).trim() }),
        ...(raw.lastName == null ? {} : { lastName: String(raw.lastName).trim() }),
      };
      const headers: Record<string, string> = {};
      if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
      return {
        path: `/v1/apps/${cleanAppId}/employees/${cleanId}/actions/provision-account`,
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
  if (
    resource === "requests" ||
    resource === "workflow_tasks" ||
    resource === "workflow-tasks" ||
    resource === "tasks"
  ) {
    return "erp.purchase_requests";
  }
  if (resource === "receipts" || resource === "stock") {
    return "erp.inventory";
  }
  if (resource === "periods" || resource === "rules" || resource === "payslips") {
    return "hr.payroll";
  }
  if (resource === "employees") {
    return "hr.employees";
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
    throw new Error("Thao tác hoặc tài nguyên yêu cầu không được hỗ trợ.");
  }

  return matched.build(params);
}
