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

"use server";

import { apiCall, ApiError, formatApiErrorVi } from "../api/server";
import { resolveEndpoint, isValidUuid } from "./endpoint-mapping";
import type { SourcedMetricResult } from "./types";

export interface ActionResult<T = unknown> {
  ok: boolean;
  status?: number;
  code?: string;
  kind?: string;
  message?: string;
  data?: T;
  issues?: readonly Record<string, unknown>[];
}

export interface RuntimeListActionParams {
  appId: string;
  featureId?: string;
  resource: string;
  query?: {
    limit?: number;
    cursor?: string | null;
    parentId?: string;
    status?: string;
    materialId?: string;
  };
}

export interface RuntimeGetActionParams {
  appId: string;
  featureId?: string;
  resource: string;
  id: string;
  parentId?: string;
}

const METRIC_PATHS: Record<string, string> = {
  requests: "purchase-requests",
  stock: "stock",
  customers: "customers",
  opportunities: "opportunities",
};

export async function runtimeMetricsAction(
  appId: string,
  resource: string
): Promise<ActionResult<SourcedMetricResult>> {
  if (!isValidUuid(appId) || !Object.hasOwn(METRIC_PATHS, resource)) {
    return { ok: false, status: 422, code: "VALIDATION_FAILED", message: "Nguồn chỉ số không hợp lệ." };
  }
  try {
    const data = await apiCall<SourcedMetricResult>(
      `/v1/apps/${encodeURIComponent(appId)}/${METRIC_PATHS[resource]}/metrics`
    );
    return { ok: true, status: 200, data };
  } catch (err) {
    return handleApiError(err);
  }
}

export interface RuntimeSubmitActionParams {
  appId: string;
  featureId?: string;
  resource: string;
  action: string;
  data: Record<string, unknown>;
  parentId?: string;
  idempotencyKey?: string;
}

export interface RuntimeRunActionParams {
  appId: string;
  featureId?: string;
  resource: string;
  action: string;
  id?: string;
  parentId?: string;
  payload?: Record<string, unknown>;
  idempotencyKey?: string;
  expectedStage?: string;
  expectedVersion?: number;
  reason?: string;
}

function handleApiError<T = unknown>(err: unknown): ActionResult<T> {
  if (err instanceof ApiError) {
    let viMessage = formatApiErrorVi({
      code: err.code,
      message: err.message,
      issues: err.issues,
    }).title;
    if (err.status === 409) {
      if (err.code === "VERSION_CONFLICT") {
        viMessage = "Dữ liệu đã thay đổi trên hệ thống (xung đột phiên bản). Vui lòng tải lại dữ liệu mới nhất.";
      } else if (err.code === "STAGE_TERMINAL") {
        viMessage = "Cơ hội này đã đạt giai đoạn hoàn tất (Thắng). Không thể chuyển tiếp.";
      } else if (err.code === "CUSTOMER_CODE_EXISTS") {
        viMessage = "Mã khách hàng này đã tồn tại trong hệ thống.";
      } else if (err.code === "MATERIAL_SKU_TAKEN") {
        viMessage = "Mã SKU đã tồn tại trong ứng dụng này.";
      } else if (err.code === "INVALID_PURCHASE_REQUEST_STATUS") {
        viMessage = "Trạng thái yêu cầu mua không hợp lệ cho thao tác này.";
      } else if (err.code === "PURCHASE_REQUEST_NOT_RECEIVABLE") {
        viMessage = "Yêu cầu mua phải ở trạng thái Đã duyệt và khớp phiên bản hiện tại trước khi nhập kho.";
      } else if (err.code === "RECEIPT_ALREADY_EXISTS") {
        viMessage = "Yêu cầu này đã được nhập kho.";
      }
    } else if (err.status === 404) {
      if (err.code === "PURCHASE_REQUEST_NOT_FOUND") {
        viMessage = "Không tìm thấy yêu cầu mua.";
      } else if (err.code === "MATERIAL_NOT_FOUND") {
        viMessage = "Không tìm thấy vật tư.";
      } else if (err.code === "RECEIPT_NOT_FOUND") {
        viMessage = "Không tìm thấy phiếu nhập kho.";
      } else {
        viMessage = "Không tìm thấy bản ghi hoặc bản ghi đã bị xóa.";
      }
    } else if (err.status === 403) {
      if (err.code === "PURCHASE_REQUEST_SELF_APPROVAL") {
        viMessage = "Người tạo không thể tự duyệt hoặc từ chối yêu cầu của chính mình.";
      } else {
        viMessage = "Bạn không có quyền thực hiện thao tác này.";
      }
    } else if (err.status === 401) {
      viMessage = "Yêu cầu đăng nhập.";
    }
    return {
      ok: false,
      status: err.status,
      code: err.code,
      kind: err.kind,
      message: viMessage,
      issues: (err.issues || []) as unknown as readonly Record<string, unknown>[],
    };
  }
  console.error("[RuntimeAction Server Error]:", err);
  return {
    ok: false,
    status: 500,
    code: "UNEXPECTED_ERROR",
    message: "Đã có lỗi không xác định, vui lòng thử lại.",
  };
}

export async function runtimeListAction(
  params: RuntimeListActionParams
): Promise<ActionResult<{ items: Record<string, unknown>[]; nextCursor?: string | null }>> {
  if (!isValidUuid(params.appId)) {
    return {
      ok: false,
      status: 422,
      code: "VALIDATION_FAILED",
      message: "Mã ứng dụng (appId) không hợp lệ, yêu cầu định dạng UUID.",
    };
  }

  if (params.query?.parentId !== undefined && !isValidUuid(params.query.parentId)) {
    return {
      ok: false,
      status: 422,
      code: "VALIDATION_FAILED",
      message: "Mã bản ghi cha (parentId) không hợp lệ, yêu cầu định dạng UUID.",
    };
  }

  if (params.query?.materialId !== undefined && !isValidUuid(params.query.materialId)) {
    return {
      ok: false,
      status: 422,
      code: "VALIDATION_FAILED",
      message: "Mã vật tư (materialId) không hợp lệ, yêu cầu định dạng UUID.",
    };
  }

  if (params.query?.cursor && (typeof params.query.cursor !== "string" || params.query.cursor.length > 512)) {
    return {
      ok: false,
      status: 422,
      code: "VALIDATION_FAILED",
      message: "Con trỏ phân trang (cursor) không hợp lệ hoặc vượt quá độ dài cho phép.",
    };
  }

  try {
    const resolved = resolveEndpoint({
      appId: params.appId,
      featureId: params.featureId,
      resource: params.resource,
      operation: "list",
      parentId: params.query?.parentId,
      query: {
        limit: params.query?.limit,
        cursor: params.query?.cursor,
        status: params.query?.status,
        materialId: params.query?.materialId,
      },
    });

    const data = await apiCall<{
      items: Record<string, unknown>[];
      nextCursor: string | null;
    }>(resolved.path, {
      method: resolved.method,
      headers: resolved.headers,
    });

    return {
      ok: true,
      status: 200,
      data: {
        items: data?.items || [],
        nextCursor: data?.nextCursor || null,
      },
    };
  } catch (err) {
    return handleApiError(err);
  }
}

export async function runtimeGetAction(
  params: RuntimeGetActionParams
): Promise<ActionResult<Record<string, unknown>>> {
  if (!isValidUuid(params.appId)) {
    return {
      ok: false,
      status: 422,
      code: "VALIDATION_FAILED",
      message: "Mã ứng dụng (appId) không hợp lệ, yêu cầu định dạng UUID.",
    };
  }

  if (!isValidUuid(params.id)) {
    return {
      ok: false,
      status: 422,
      code: "VALIDATION_FAILED",
      message: "Mã bản ghi (id) không hợp lệ, yêu cầu định dạng UUID.",
    };
  }

  if (params.parentId !== undefined && !isValidUuid(params.parentId)) {
    return {
      ok: false,
      status: 422,
      code: "VALIDATION_FAILED",
      message: "Mã bản ghi cha (parentId) không hợp lệ, yêu cầu định dạng UUID.",
    };
  }

  try {
    const resolved = resolveEndpoint({
      appId: params.appId,
      featureId: params.featureId,
      resource: params.resource,
      operation: "get",
      id: params.id,
      parentId: params.parentId,
    });

    const data = await apiCall<Record<string, unknown>>(resolved.path, {
      method: resolved.method,
      headers: resolved.headers,
    });

    return {
      ok: true,
      status: 200,
      data,
    };
  } catch (err) {
    return handleApiError(err);
  }
}

export async function runtimeSubmitAction(
  params: RuntimeSubmitActionParams
): Promise<ActionResult<Record<string, unknown>>> {
  if (!isValidUuid(params.appId)) {
    return {
      ok: false,
      status: 422,
      code: "VALIDATION_FAILED",
      message: "Mã ứng dụng (appId) không hợp lệ, yêu cầu định dạng UUID.",
    };
  }

  if (params.parentId !== undefined && !isValidUuid(params.parentId)) {
    return {
      ok: false,
      status: 422,
      code: "VALIDATION_FAILED",
      message: "Mã bản ghi cha (parentId) không hợp lệ, yêu cầu định dạng UUID.",
    };
  }

  try {
    const resolved = resolveEndpoint({
      appId: params.appId,
      featureId: params.featureId,
      resource: params.resource,
      operation: "create",
      actionName: params.action,
      parentId: params.parentId,
      payload: params.data,
      idempotencyKey: params.idempotencyKey,
    });

    const data = await apiCall<Record<string, unknown>>(resolved.path, {
      method: resolved.method,
      headers: resolved.headers,
      body: resolved.body,
    });

    return {
      ok: true,
      status: 201,
      data,
      message: "Đã tạo bản ghi thành công.",
    };
  } catch (err) {
    return handleApiError(err);
  }
}

export async function runtimeRunAction(
  params: RuntimeRunActionParams
): Promise<ActionResult<Record<string, unknown>>> {
  if (!isValidUuid(params.appId)) {
    return {
      ok: false,
      status: 422,
      code: "VALIDATION_FAILED",
      message: "Mã ứng dụng (appId) không hợp lệ, yêu cầu định dạng UUID.",
    };
  }

  if (params.id !== undefined && !isValidUuid(params.id)) {
    return {
      ok: false,
      status: 422,
      code: "VALIDATION_FAILED",
      message: "Mã bản ghi (id) không hợp lệ, yêu cầu định dạng UUID.",
    };
  }

  if (params.parentId !== undefined && !isValidUuid(params.parentId)) {
    return {
      ok: false,
      status: 422,
      code: "VALIDATION_FAILED",
      message: "Mã bản ghi cha (parentId) không hợp lệ, yêu cầu định dạng UUID.",
    };
  }

  if (params.action === "reject") {
    const reason = params.reason || (params.payload?.reason as string | undefined);
    if (!reason || !reason.trim()) {
      return {
        ok: false,
        status: 422,
        code: "VALIDATION_FAILED",
        message: "Vui lòng nhập lý do từ chối yêu cầu.",
      };
    }
  }

  try {
    const resolved = resolveEndpoint({
      appId: params.appId,
      featureId: params.featureId,
      resource: params.resource,
      operation: "action",
      actionName: params.action,
      id: params.id,
      parentId: params.parentId,
      payload: params.payload,
      idempotencyKey: params.idempotencyKey,
      expectedStage: params.expectedStage,
      expectedVersion: params.expectedVersion,
      reason: params.reason,
    });

    const data = await apiCall<Record<string, unknown>>(resolved.path, {
      method: resolved.method,
      headers: resolved.headers,
      body: resolved.body,
    });

    return {
      ok: true,
      status: 200,
      data,
      message: "Đã thực hiện hành động thành công.",
    };
  } catch (err) {
    return handleApiError(err);
  }
}
